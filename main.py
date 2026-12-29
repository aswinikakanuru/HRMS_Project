import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

import models  # Ensures all SQLModel tables are registered in metadata
from sqlmodel import Session
from config import BACKEND_HOST, BACKEND_PORT, UPLOAD_DIR
from database import check_db_connection, create_db_tables, engine
from services.attendance_service import sync_all_active_employees_today

# Routers
from routers.auth import router as auth_router
from routers.department import router as department_router
from routers.designation import router as designation_router
from routers.employee import router as employee_router
from routers.attendance import router as attendance_router
from routers.shift import router as shift_router
from routers.leave import router as leave_router
from routers.wfh import router as wfh_router
from routers.notification import router as notification_router
from routers.dashboard import router as dashboard_router
from routers.holiday import router as holiday_router
from routers.helpdesk import router as helpdesk_router
from routers.engage import router as engage_router
from routers.performance import router as performance_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_db_connection()
    create_db_tables()
    with Session(engine) as session:
        sync_all_active_employees_today(session)
    yield


app = FastAPI(
    title="HRMS - Human Resource Management System",
    description="Enterprise HRMS Backend API built with FastAPI, SQLModel & PostgreSQL",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register All API Routers
app.include_router(auth_router)
app.include_router(department_router)
app.include_router(designation_router)
app.include_router(employee_router)
app.include_router(attendance_router)
app.include_router(shift_router)
app.include_router(leave_router)
app.include_router(wfh_router)
app.include_router(notification_router)
app.include_router(dashboard_router)
app.include_router(holiday_router)
app.include_router(helpdesk_router)
app.include_router(engage_router)
app.include_router(performance_router)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
FRONTEND_DIST_DIR = os.path.join(FRONTEND_DIR, "dist")
FRONTEND_ASSETS_DIR = os.path.join(FRONTEND_DIST_DIR, "assets")

os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/static/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

if os.path.exists(FRONTEND_ASSETS_DIR):
    app.mount("/assets", StaticFiles(directory=FRONTEND_ASSETS_DIR), name="assets")

if os.path.exists(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


@app.get("/", include_in_schema=False)
@app.get("/app", include_in_schema=False)
@app.get("/app/", include_in_schema=False)
def serve_frontend_app():
    dist_index = os.path.join(FRONTEND_DIST_DIR, "index.html")
    if os.path.exists(dist_index):
        return FileResponse(dist_index)
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


@app.get("/api/status")
def api_status():
    return {
        "message": "Welcome to HRMS Portal API",
        "status": "online",
        "docs": "/docs"
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=BACKEND_HOST, port=BACKEND_PORT, reload=True, app_dir=BASE_DIR)
