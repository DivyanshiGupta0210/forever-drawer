# Forever Drawer

Send a free digital box of little things (note, photo, video, voice note, song link, drawing, special place, promise coupon) as one private link. Log in to send; no account needed to open.

**Stack (same as Books For All):** FastAPI + SQLAlchemy + PostgreSQL, plain HTML/CSS/JS frontend. One Vercel project serves both.
Box contents live in object storage (S3-compatible, e.g. Cloudflare R2), **never in the database**.

## What the database stores (and nothing else)
`users` table: name, email, password hash or Google id, login_count, boxes_created, share_count, terms_accepted_at.
The public `/stats` page shows these totals, so recruiters can see real usage.

## Run locally (no accounts needed)
```bash
pip install -r requirements.txt
uvicorn server.main:app --reload --port 8000
```
With no env vars it uses SQLite and a `./local_store` folder.

- **Easiest:** open http://localhost:8000 (FastAPI serves the pages too).
- **VS Code Live Server:** also works. Keep `uvicorn` running on port 8000, then open `public/index.html` with Live Server.
  The pages detect this and send API calls to port 8000. Use the same host for both (both `127.0.0.1` or both `localhost`).

## Deploy to Vercel
1. **Database:** create a free Neon Postgres (or Vercel Postgres) and copy its connection string into `DATABASE_URL`.
2. **Storage (Cloudflare R2):** create a bucket, enable a public access URL (or custom domain), and create an API token with read/write.
   Set `S3_BUCKET`, `S3_ENDPOINT_URL` (`https://<account>.r2.cloudflarestorage.com`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`.
   Add this CORS rule to the bucket (needed for direct browser uploads and drawing edits):
   ```json
   [{"AllowedOrigins":["https://YOUR-DOMAIN"],"AllowedMethods":["GET","PUT"],"AllowedHeaders":["*"],"MaxAgeSeconds":3600}]
   ```
3. **Secrets:** set `SECRET_KEY` to a long random string.
4. **Google login (optional):** in Google Cloud Console create an OAuth "Web" client, add your Vercel domain under Authorized JavaScript origins, and set `GOOGLE_CLIENT_ID`. The Google button appears automatically.
5. `vercel deploy` (or import the repo). Tables are created on first request.

## Limits (edit in `server/config.py`)
Max 20 goodies per box; photo/drawing 8 MB, voice note 8 MB, video 30 MB. R2's free tier is 10 GB, so these keep "forever" affordable.

## Notes
- Anyone with a box link can open it forever. The terms popup (shown after login, must be ticked) says so.
- The "Sent" list is stored per user in the bucket (`users/<id>/sent.json`), not in the database.
- Drafts autosave in the browser's localStorage only.
- Video/voice recording and camera capture need HTTPS (Vercel provides it) and browser permission.
