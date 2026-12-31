import os

DATABASE_URL = os.getenv("DATABASE_URL", "")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)
if not DATABASE_URL:
    DATABASE_URL = (
        "sqlite:////tmp/forever_drawer.db" if os.getenv("VERCEL") else "sqlite:///./forever_drawer.db"
    )

SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-secret-change-me")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")

S3_BUCKET = os.getenv("S3_BUCKET", "")
S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL", "")
S3_ACCESS_KEY_ID = os.getenv("S3_ACCESS_KEY_ID", "")
S3_SECRET_ACCESS_KEY = os.getenv("S3_SECRET_ACCESS_KEY", "")
S3_PUBLIC_BASE_URL = os.getenv("S3_PUBLIC_BASE_URL", "").rstrip("/")
S3_REGION = os.getenv("S3_REGION", "auto")  # R2: "auto". Backblaze B2: e.g. "us-west-004"
USE_S3 = bool(S3_BUCKET and S3_ACCESS_KEY_ID)

# A drawer stays openable for this many days. Set the same number in your bucket lifecycle rule.
EXPIRY_DAYS = 60

# Total uploads allowed per user within the expiry window (protects your free storage)
USER_UPLOAD_CAP_MB = 200

# Limits (keeps storage affordable)
MAX_ITEMS = 20
MAX_MB = {"image": 8, "video": 30, "audio": 8}
CONTENT_TYPES = {
    "image": {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"},
    "video": {"video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov"},
    "audio": {
        "audio/webm": "webm",
        "audio/mpeg": "mp3",
        "audio/mp4": "m4a",
        "audio/ogg": "ogg",
        "audio/wav": "wav",
        "audio/x-m4a": "m4a",
        "audio/aac": "aac",
    },
}