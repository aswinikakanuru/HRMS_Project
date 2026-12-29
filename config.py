import os
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

DATABASE_URL = os.getenv("DATABASE_URL")
SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM", "HS256")


raw_expiry = os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
ACCESS_TOKEN_EXPIRE_MINUTES = max(int(raw_expiry), 1440)
_raw_upload_dir = os.getenv("UPLOAD_DIR", os.path.join("frontend", "uploads"))
UPLOAD_DIR = _raw_upload_dir if os.path.isabs(_raw_upload_dir) else os.path.join(BASE_DIR, _raw_upload_dir)
BACKEND_HOST = (os.getenv("BACKEND_HOST") or os.getenv("HOST") or "127.0.0.1").strip()
_raw_backend_port = (os.getenv("BACKEND_PORT") or os.getenv("PORT") or "8000").strip()
try:
    BACKEND_PORT = int(_raw_backend_port)
except ValueError as exc:
    raise ValueError(f"BACKEND_PORT must be a valid integer, got: {_raw_backend_port!r}") from exc
if not (1 <= BACKEND_PORT <= 65535):
    raise ValueError(f"BACKEND_PORT must be between 1 and 65535, got: {BACKEND_PORT}")

if not DATABASE_URL:
    raise ValueError("DATABASE_URL is not configured in .env")
if not SECRET_KEY:
    raise ValueError("SECRET_KEY is not configured in .env")
