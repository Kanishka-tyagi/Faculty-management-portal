from datetime import datetime, date, timezone
from sqlalchemy import (String, Integer, Boolean, Date, DateTime, ForeignKey,
                        Text, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)

# Role / status values are plain strings to keep SQLite and Postgres happy.
STUDENT, FACULTY, HOD, SUPER_ADMIN = "STUDENT", "FACULTY", "HOD", "SUPER_ADMIN"
LEAVE_STATUSES = ("PENDING", "APPROVED", "REJECTED", "CANCELLED")
SUB_STATUSES = ("UNASSIGNED", "PROPOSED", "CONFIRMED", "CANCELLED")
QUERY_STATUSES = ("SUBMITTED", "IN_PROGRESS", "RESPONDED", "CLOSED", "WITHDRAWN")
QUERY_CATEGORIES = ("Academic", "Attendance", "Exam / Marks", "Assignment", "Timetable", "Other")


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(150), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(15))
    department: Mapped[str | None] = mapped_column(String(50), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Subject(Base):
    __tablename__ = "subjects"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    department: Mapped[str | None] = mapped_column(String(50), nullable=True)


class TimetableSlot(Base):
    __tablename__ = "timetable_slots"
    __table_args__ = (UniqueConstraint("faculty_id", "day_of_week", "period"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    faculty_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"))
    day_of_week: Mapped[int] = mapped_column(Integer)  # 1=Mon .. 7=Sun
    period: Mapped[int] = mapped_column(Integer)
    room: Mapped[str | None] = mapped_column(String(30), nullable=True)
    class_name: Mapped[str] = mapped_column(String(30))

    faculty = relationship("User")
    subject = relationship("Subject")


class Leave(Base):
    __tablename__ = "leaves"
    id: Mapped[int] = mapped_column(primary_key=True)
    faculty_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(15), default="PENDING")
    decided_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    faculty = relationship("User", foreign_keys=[faculty_id])


class Substitution(Base):
    __tablename__ = "substitutions"
    __table_args__ = (UniqueConstraint("slot_id", "date"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    leave_id: Mapped[int] = mapped_column(ForeignKey("leaves.id"))
    slot_id: Mapped[int] = mapped_column(ForeignKey("timetable_slots.id"))
    date: Mapped[date] = mapped_column(Date)
    period: Mapped[int] = mapped_column(Integer)
    absent_faculty_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    substitute_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(15), default="UNASSIGNED")
    proposed_by_system: Mapped[bool] = mapped_column(Boolean, default=True)
    confirmed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    previous_substitute_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow,
                                                 onupdate=utcnow)


class SubstitutionBalance(Base):
    """Payback ledger, one lecture = 1. count > 0: owed_by still owes owed_to."""
    __tablename__ = "substitution_balances"
    __table_args__ = (UniqueConstraint("owed_by_id", "owed_to_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    owed_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    owed_to_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    count: Mapped[int] = mapped_column(Integer, default=0)


class Query(Base):
    __tablename__ = "queries"
    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    faculty_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    subject_id: Mapped[int | None] = mapped_column(ForeignKey("subjects.id"), nullable=True)
    category: Mapped[str] = mapped_column(String(50))
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(15), default="SUBMITTED")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow,
                                                 onupdate=utcnow)


class QueryResponse(Base):
    __tablename__ = "query_responses"
    id: Mapped[int] = mapped_column(primary_key=True)
    query_id: Mapped[int] = mapped_column(ForeignKey("queries.id"))
    responder_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    type: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(Text)
    ref_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


# ---------- extended faculty, attendance & academic calendar models ----------
EVENT_TYPES = ("HOLIDAY", "EXAM", "EVENT", "DEADLINE")
ATTENDANCE_STATUSES = ("PRESENT", "ABSENT", "ON_LEAVE")


class FacultyProfile(Base):
    """Extended profile details kept separate so existing users table needs no migration."""
    __tablename__ = "faculty_profiles"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    designation: Mapped[str | None] = mapped_column(String(80), nullable=True)
    qualification: Mapped[str | None] = mapped_column(String(120), nullable=True)
    specialization: Mapped[str | None] = mapped_column(String(120), nullable=True)
    office_room: Mapped[str | None] = mapped_column(String(40), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"
    __table_args__ = (UniqueConstraint("faculty_id", "date"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    faculty_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(15), default="PRESENT")
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AcademicEvent(Base):
    __tablename__ = "academic_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    event_type: Mapped[str] = mapped_column(String(20), default="EVENT")
    start_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date] = mapped_column(Date)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
