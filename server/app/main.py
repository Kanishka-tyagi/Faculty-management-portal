import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .database import Base, engine
from .routers import (health, auth, users, leaves, substitutions, timetable,
                      queries, notifications, reports, calendar, attendance)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Faculty Leave & Student Query Portal")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("CLIENT_URL", "http://localhost:5173")],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(users.router)
app.include_router(leaves.router)
app.include_router(substitutions.router)
app.include_router(timetable.router)
app.include_router(queries.router)
app.include_router(notifications.router)
app.include_router(reports.router)
app.include_router(calendar.router)
app.include_router(attendance.router)
