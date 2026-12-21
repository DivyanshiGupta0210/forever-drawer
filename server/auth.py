import hashlib, hmac, os, time
import jwt
from fastapi import Request, HTTPException
from . import config
from .db import SessionLocal, User

COOKIE = "fd_session"


def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1)
    return salt.hex() + "$" + h.hex()


def verify_password(pw: str, stored: str) -> bool:
    try:
        salt, h = stored.split("$")
        calc = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
        return hmac.compare_digest(calc.hex(), h)
    except Exception:
        return False


def make_token(uid: int) -> str:
    return jwt.encode(
        {"uid": uid, "exp": int(time.time()) + 60 * 60 * 24 * 30}, config.SECRET_KEY, algorithm="HS256"
    )


def current_user(request: Request, required=True):
    tok = request.cookies.get(COOKIE)
    user = None
    if tok:
        try:
            uid = jwt.decode(tok, config.SECRET_KEY, algorithms=["HS256"])["uid"]
            with SessionLocal() as db:
                user = db.get(User, uid)
        except Exception:
            user = None
    if required and not user:
        raise HTTPException(401, "Please log in first")
    return user
