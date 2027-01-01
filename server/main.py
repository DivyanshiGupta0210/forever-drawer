import datetime as dt
import os
import re, secrets
from urllib.parse import parse_qsl, urlencode
from typing import Any
from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from pydantic import BaseModel
from sqlalchemy import func, select

from . import config
from .auth import COOKIE, current_user, hash_password, make_token, verify_password
from .db import SessionLocal, User, init_db, now
from .storage import storage, LocalStorage

app = FastAPI(title="Forever Drawer", docs_url=None, redoc_url=None, openapi_url=None)
init_db()

if os.getenv("VERCEL"):
    # Vercel rewrites every /api/* request to /api/index. vercel.json passes the original path along
    # in the "__path" query parameter, and we restore it here so the normal routes match.
    @app.middleware("http")
    async def restore_original_path(request: Request, call_next):
        scope = request.scope
        params = parse_qsl(scope.get("query_string", b"").decode(), keep_blank_values=True)
        original = next((v for k, v in params if k == "__path"), None)
        if original is not None:
            scope["path"] = "/api/" + original.lstrip("/")
            scope["query_string"] = urlencode([(k, v) for k, v in params if k != "__path"]).encode()
        elif scope["path"] != "/api" and not scope["path"].startswith("/api/"):
            scope["path"] = "/api" + (scope["path"] if scope["path"].startswith("/") else "/" + scope["path"])
        return await call_next(request)


if isinstance(storage, LocalStorage) and not os.getenv("VERCEL"):
    # Local dev only: lets pages opened from VS Code Live Server (e.g. :5500) call this API.
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ITEM_TYPES = {"note", "photo", "video", "voice", "song", "drawing", "place", "coupon"}


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    body = {"detail": exc.detail}
    if exc.status_code == 404 and exc.detail == "Not Found":
        # routing miss: show what path the server received (helps debug hosting/rewrites)
        body["seen_path"] = request.scope.get("path")
        body["seen_raw_path"] = (request.scope.get("raw_path") or b"").decode("latin-1")
        body["seen_method"] = request.method
    return JSONResponse(body, status_code=exc.status_code, headers=getattr(exc, "headers", None))


def s(v: Any, n: int) -> str:
    return str(v or "").strip()[:n]


def url_ok(v: str) -> str:
    v = s(v, 500)
    if not v:
        return ""
    if re.match(r"^https?://", v, re.I):
        return v
    # "youtu.be/abc" or "www.site.com/page" -> add https:// automatically
    if re.match(r"^[\w-]+(\.[\w-]+)+(:\d+)?(/\S*)?$", v):
        return "https://" + v
    raise HTTPException(
        400,
        "One of your links doesn't look right. Paste the full web address "
        "(for example https://youtu.be/...) or leave the map link empty.",
    )


def set_cookie(resp: Response, request: Request, uid: int):
    resp.set_cookie(
        COOKIE,
        make_token(uid),
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 24 * 30,
        secure=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https",
        path="/",
    )


def user_json(u: User):
    return {"id": u.id, "name": u.name, "email": u.email, "terms_accepted": u.terms_accepted_at is not None}


# ---------- config ----------
@app.get("/api/config")
def get_config():
    return {
        "google_client_id": config.GOOGLE_CLIENT_ID,
        "max_items": config.MAX_ITEMS,
        "max_mb": config.MAX_MB,
        "public_base": config.S3_PUBLIC_BASE_URL if config.USE_S3 else "/api/dev-file",
        "expiry_days": config.EXPIRY_DAYS,
    }


# ---------- auth ----------
class SignupIn(BaseModel):
    name: str
    email: str
    password: str


class LoginIn(BaseModel):
    email: str
    password: str


class GoogleIn(BaseModel):
    credential: str


def record_login(db, u: User):
    u.login_count = (u.login_count or 0) + 1
    u.last_login_at = now()
    db.commit()


@app.post("/api/auth/signup")
def signup(body: SignupIn, request: Request, response: Response):
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "Enter a valid email")
    if len(body.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters")
    name = s(body.name, 120) or email.split("@")[0]
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(400, "An account with this email already exists")
        u = User(email=email, name=name, password_hash=hash_password(body.password))
        db.add(u)
        db.commit()
        record_login(db, u)
        set_cookie(response, request, u.id)
        return user_json(u)


@app.post("/api/auth/login")
def login(body: LoginIn, request: Request, response: Response):
    email = body.email.strip().lower()
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == email))
        if not u or not u.password_hash or not verify_password(body.password, u.password_hash):
            raise HTTPException(400, "Wrong email or password")
        record_login(db, u)
        set_cookie(response, request, u.id)
        return user_json(u)


@app.post("/api/auth/google")
def google_login(body: GoogleIn, request: Request, response: Response):
    if not config.GOOGLE_CLIENT_ID:
        raise HTTPException(400, "Google sign-in is not configured")
    from google.oauth2 import id_token
    from google.auth.transport import requests as g_requests

    try:
        info = id_token.verify_oauth2_token(body.credential, g_requests.Request(), config.GOOGLE_CLIENT_ID)
    except Exception:
        raise HTTPException(400, "Google sign-in failed")
    if not info.get("email_verified"):
        raise HTTPException(400, "Google email is not verified")
    email = info["email"].lower()
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.google_sub == info["sub"])) or db.scalar(
            select(User).where(User.email == email)
        )
        if not u:
            u = User(
                email=email, name=s(info.get("name"), 120) or email.split("@")[0], google_sub=info["sub"]
            )
            db.add(u)
            db.commit()
        elif not u.google_sub:
            u.google_sub = info["sub"]
            db.commit()
        record_login(db, u)
        set_cookie(response, request, u.id)
        return user_json(u)


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/me")
def me(request: Request):
    u = current_user(request, required=False)
    return {"user": user_json(u) if u else None}


@app.post("/api/terms/accept")
def accept_terms(request: Request):
    u = current_user(request)
    with SessionLocal() as db:
        row = db.get(User, u.id)
        row.terms_accepted_at = now()
        db.commit()
    return {"ok": True}


def require_terms(u: User):
    if not u.terms_accepted_at:
        raise HTTPException(403, "Please accept the terms of use first")


# ---------- uploads ----------
def check_quota(uid: int, size: int):
    """Rolling per-user upload cap, tracked in storage (not the database)."""
    key = f"users/{uid}/uploads.json"
    cutoff = (now() - dt.timedelta(days=config.EXPIRY_DAYS)).isoformat()
    log = [e for e in (storage.get_json(key) or []) if e["t"] > cutoff]
    if sum(e["b"] for e in log) + size > config.USER_UPLOAD_CAP_MB * 1024 * 1024:
        raise HTTPException(
            400,
            f"You've reached your upload limit ({config.USER_UPLOAD_CAP_MB} MB per {config.EXPIRY_DAYS} days).",
        )
    log.append({"t": now().isoformat(), "b": size})
    storage.put_json(key, log)


class UploadIn(BaseModel):
    kind: str
    content_type: str
    size: int


@app.post("/api/upload-url")
def upload_url(body: UploadIn, request: Request):
    u = current_user(request)
    require_terms(u)
    types = config.CONTENT_TYPES.get(body.kind)
    ct = body.content_type.split(";")[0].strip().lower()
    if not types or ct not in types:
        raise HTTPException(400, "That file type is not supported")
    if body.size <= 0 or body.size > config.MAX_MB[body.kind] * 1024 * 1024:
        raise HTTPException(400, f"File is too large (max {config.MAX_MB[body.kind]} MB)")
    check_quota(u.id, body.size)
    key = f"media/{u.id}/{secrets.token_urlsafe(12)}.{types[ct]}"
    return {"key": key, **storage.presign_put(key, ct, body.size)}


if isinstance(storage, LocalStorage):  # dev-only upload/serve endpoints

    @app.put("/api/dev-upload/{key:path}")
    async def dev_upload(key: str, request: Request):
        u = current_user(request)
        if not key.startswith(f"media/{u.id}/"):
            raise HTTPException(403, "Not your upload")
        storage.put_bytes(key, await request.body())
        return {"ok": True}

    @app.get("/api/dev-file/{key:path}")
    def dev_file(key: str):
        p = storage._p(key)
        if not p.exists():
            raise HTTPException(404)
        return FileResponse(p)


# ---------- boxes ----------
def is_expired(box: dict) -> bool:
    """Boxes older than EXPIRY_DAYS are treated as gone (the bucket lifecycle rule deletes the files)."""
    try:
        created = dt.datetime.fromisoformat(box["created_at"].rstrip("Z"))
    except Exception:
        return False
    return now() > created + dt.timedelta(days=config.EXPIRY_DAYS)


MEDIA_FIELD = {"photo": "image", "video": "video", "voice": "audio", "drawing": "image"}


def clean_item(it: dict, uid: int) -> dict:
    t = it.get("type")
    if t not in ITEM_TYPES:
        raise HTTPException(400, "Unknown goodie type")
    out = {"type": t, "title": s(it.get("title"), 80)}
    if t == "note":
        out["text"] = s(it.get("text"), 2000)
    elif t in MEDIA_FIELD:
        key = s(it.get("key"), 200)
        if not key.startswith(f"media/{uid}/"):
            raise HTTPException(400, "Missing or invalid media file")
        out["key"] = key
        out["caption"] = s(it.get("caption"), 500)
    elif t == "song":
        out["link"] = url_ok(it.get("link"))
        if not out["link"]:
            raise HTTPException(400, "A song needs a link")
        out["caption"] = s(it.get("caption"), 500)
    elif t == "place":
        out["place"] = s(it.get("place"), 200)
        out["address"] = s(it.get("address"), 300)
        out["link"] = url_ok(it.get("link"))
        out["caption"] = s(it.get("caption"), 500)
        if not out["place"]:
            raise HTTPException(400, "A place needs a name")
    elif t == "coupon":
        out["promise"] = s(it.get("promise"), 300)
        out["fine_print"] = s(it.get("fine_print"), 300)
        if not out["promise"]:
            raise HTTPException(400, "A coupon needs a promise")
    return out


def resolve(box: dict) -> dict:
    for it in box["items"]:
        if it.get("key"):
            it["url"] = storage.public_url(it["key"])
    return box


class BoxIn(BaseModel):
    from_name: str
    to_name: str
    title: str
    letter: str = ""
    items: list[dict]


@app.post("/api/boxes")
def create_box(body: BoxIn, request: Request):
    u = current_user(request)
    require_terms(u)
    if not (1 <= len(body.items) <= config.MAX_ITEMS):
        raise HTTPException(400, f"Add between 1 and {config.MAX_ITEMS} goodies")
    created = now()
    box = {
        "id": secrets.token_urlsafe(16),
        "from_name": s(body.from_name, 120),
        "to_name": s(body.to_name, 120),
        "title": s(body.title, 120),
        "letter": s(body.letter, 2000),
        "created_at": created.isoformat() + "Z",
        "expires_at": (created + dt.timedelta(days=config.EXPIRY_DAYS)).isoformat() + "Z",
        "items": [clean_item(i, u.id) for i in body.items],
    }
    if not (box["from_name"] and box["to_name"] and box["title"]):
        raise HTTPException(400, "Fill in who it's from, who it's for, and a title")
    storage.put_json(f"boxes/{box['id']}.json", box)
    idx_key = f"users/{u.id}/sent.json"
    sent = storage.get_json(idx_key) or []
    sent.insert(
        0,
        {
            "id": box["id"],
            "title": box["title"],
            "to_name": box["to_name"],
            "from_name": box["from_name"],
            "created_at": box["created_at"],
            "expires_at": box["expires_at"],
            "item_count": len(box["items"]),
        },
    )
    storage.put_json(idx_key, sent)
    with SessionLocal() as db:
        row = db.get(User, u.id)
        row.boxes_created = (row.boxes_created or 0) + 1
        db.commit()
    return {"id": box["id"]}


@app.get("/api/boxes/{box_id}")
def get_box(box_id: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,40}", box_id):
        raise HTTPException(404, "Box not found")
    box = storage.get_json(f"boxes/{box_id}.json")
    if not box:
        raise HTTPException(404, "Box not found")
    if is_expired(box):
        raise HTTPException(410, "This drawer has expired")
    return resolve(box)


@app.get("/api/sent")
def sent(request: Request):
    u = current_user(request)
    return {"boxes": storage.get_json(f"users/{u.id}/sent.json") or []}


@app.post("/api/boxes/{box_id}/shared")
def shared(box_id: str, request: Request):
    u = current_user(request)
    if not any(b["id"] == box_id for b in (storage.get_json(f"users/{u.id}/sent.json") or [])):
        raise HTTPException(404, "Box not found")
    with SessionLocal() as db:
        row = db.get(User, u.id)
        row.share_count = (row.share_count or 0) + 1
        db.commit()
    return {"ok": True}


# ---------- public usage stats (counts only) ----------
@app.get("/api/stats")
def stats():
    with SessionLocal() as db:
        users, logins, boxes, shares = db.execute(
            select(
                func.count(User.id),
                func.coalesce(func.sum(User.login_count), 0),
                func.coalesce(func.sum(User.boxes_created), 0),
                func.coalesce(func.sum(User.share_count), 0),
            )
        ).one()
    return {"users": users, "logins": int(logins), "boxes_created": int(boxes), "links_shared": int(shares)}


# ---------- local dev: serve the frontend ----------
if isinstance(storage, LocalStorage) and not os.getenv("VERCEL"):
    from fastapi.staticfiles import StaticFiles

    @app.get("/{page}")
    def clean_url(page: str):
        import os

        if re.fullmatch(r"[a-z]+", page) and os.path.exists(f"public/{page}.html"):
            return FileResponse(f"public/{page}.html")
        if re.fullmatch(r"[\w.-]+", page) and os.path.isfile(f"public/{page}"):
            return FileResponse(f"public/{page}")
        raise HTTPException(404)

    app.mount("/", StaticFiles(directory="public", html=True), name="static")