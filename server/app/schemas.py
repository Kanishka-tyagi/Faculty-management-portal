from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field, model_validator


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
