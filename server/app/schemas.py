from datetime import date, datetime
import re
from typing import Literal
from pydantic import BaseModel, Field, model_validator, field_validator
from .models import QUERY_CATEGORIES


class LeaveCreate(BaseModel):
    start_date: date
    end_date: date
    reason: str = Field(min_length=5, max_length=500)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("End date cannot be before start date")
        if self.start_date < date.today():
            raise ValueError("Start date cannot be in the past")
        return self


class LeaveOut(BaseModel):
    id: int
    faculty_id: int
    faculty_name: str
    start_date: date
    end_date: date
    reason: str
    status: str
    decision_note: str | None = None
    decided_at: datetime | None = None
    created_at: datetime
    affected_lectures: int | None = None  # only set when a leave is approved


class LeaveDecision(BaseModel):
    action: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=300)


class SubstitutionOut(BaseModel):
    id: int
    leave_id: int
    date: date
    period: int
    class_name: str
    subject_name: str
    absent_faculty_id: int
    absent_faculty_name: str
    substitute_id: int | None = None
    substitute_name: str | None = None
    status: str
    proposed_by_system: bool
    confirmed_at: datetime | None = None


class SubstitutionAction(BaseModel):
    action: Literal["confirm", "change", "reject"]
    substitute_id: int | None = None


class CandidateOut(BaseModel):
    id: int
    name: str
    department: str | None = None
    owes_absent: int
    same_subject: bool
    same_department: bool
    week_load: int


class BalanceOut(BaseModel):
    owed_by_id: int
    owed_by_name: str
    owed_to_id: int
    owed_to_name: str
    count: int


class SubjectIn(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=100)
    department: str | None = Field(default=None, max_length=50)


class SubjectOut(BaseModel):
    id: int
    code: str
    name: str
    department: str | None = None


class TimetableIn(BaseModel):
    faculty_id: int
    subject_id: int
    day_of_week: int = Field(ge=1, le=7)     # 1 = Monday ... 7 = Sunday
    period: int = Field(ge=1, le=10)
    class_name: str = Field(min_length=1, max_length=30)
    room: str | None = Field(default=None, max_length=30)


class TimetablePatch(BaseModel):
    faculty_id: int | None = None
    subject_id: int | None = None
    day_of_week: int | None = Field(default=None, ge=1, le=7)
    period: int | None = Field(default=None, ge=1, le=10)
    class_name: str | None = Field(default=None, min_length=1, max_length=30)
    room: str | None = Field(default=None, max_length=30)


class TimetableOut(BaseModel):
    id: int
    faculty_id: int
    faculty_name: str
    subject_id: int
    subject_code: str
    subject_name: str
    department: str | None = None
    day_of_week: int
    period: int
    class_name: str
    room: str | None = None
    substitutions_created: int | None = None  # set when the new slot fell inside an approved leave


# ---------- student queries ----------
class QueryCreate(BaseModel):
    category: str
    description: str = Field(min_length=10, max_length=1000)
    subject_id: int | None = None
    faculty_id: int | None = None   # optional: address a specific faculty member

    @field_validator("category")
    @classmethod
    def valid_category(cls, v):
        if v not in QUERY_CATEGORIES:
            raise ValueError("Choose a valid category")
        return v

    @field_validator("description", mode="before")
    @classmethod
    def strip_description(cls, v):
        return v.strip() if isinstance(v, str) else v


class ResponseCreate(BaseModel):
    message: str = Field(min_length=2, max_length=1000)

    @field_validator("message", mode="before")
    @classmethod
    def strip_message(cls, v):
        return v.strip() if isinstance(v, str) else v


class QueryAction(BaseModel):
    action: Literal["withdraw", "close", "start", "assign"]
    faculty_id: int | None = None


class ResponseOut(BaseModel):
    id: int
    responder_id: int
    responder_name: str
    responder_role: str
    message: str
    created_at: datetime


class QueryOut(BaseModel):
    id: int
    student_id: int
    student_name: str
    faculty_id: int | None = None
    faculty_name: str | None = None
    subject_id: int | None = None
    subject_name: str | None = None
    category: str
    description: str
    status: str
    created_at: datetime
    updated_at: datetime
    response_count: int


class QueryDetail(QueryOut):
    responses: list[ResponseOut]


class NotificationOut(BaseModel):
    id: int
    type: str
    message: str
    ref_id: int | None = None
    is_read: bool
    created_at: datetime


# ---------- user management and passwords
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _check_new_password(v: str) -> str:
    if not (any(c.isalpha() for c in v) and any(c.isdigit() for c in v)):
        raise ValueError("Password must contain at least one letter and one number")
    return v


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    role: Literal["STUDENT", "FACULTY", "HOD", "SUPER_ADMIN"]
    department: str | None = Field(default=None, max_length=50)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name", "department", mode="before")
    @classmethod
    def strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, v):
        return v.strip().lower() if isinstance(v, str) else v

    @field_validator("email")
    @classmethod
    def valid_email(cls, v):
        if not _EMAIL_RE.match(v):
            raise ValueError("Enter a valid email address")
        return v

    @field_validator("password")
    @classmethod
    def strong_password(cls, v):
        return _check_new_password(v)


class PasswordReset(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v):
        return _check_new_password(v)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v):
        return _check_new_password(v)


# ---------- extended features: calendar, attendance & faculty profile ----------
class AcademicEventIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    event_type: Literal["HOLIDAY", "EXAM", "EVENT", "DEADLINE"] = "EVENT"
    start_date: date
    end_date: date
    description: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("End date cannot be before start date")
        return self


class AcademicEventOut(BaseModel):
    id: int
    title: str
    event_type: str
    start_date: date
    end_date: date
    description: str | None = None
    is_demo: bool = False
    created_at: datetime


class AttendanceIn(BaseModel):
    faculty_id: int
    date: date
    status: Literal["PRESENT", "ABSENT", "ON_LEAVE"]
    note: str | None = Field(default=None, max_length=200)


class AttendanceOut(BaseModel):
    id: int
    faculty_id: int
    faculty_name: str
    department: str | None = None
    date: date
    status: str
    note: str | None = None
    is_demo: bool = False
