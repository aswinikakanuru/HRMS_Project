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

if not DATABASE_URL:
    raise ValueError("DATABASE_URL is not configured in .env")
if not SECRET_KEY:
    raise ValueError("SECRET_KEY is not configured in .env")
