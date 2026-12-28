from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import assert_same_department, get_current_user, require_roles, resolve_department
from ..models import (Query as QueryRow, QueryResponse, Subject, User, utcnow,
                      STUDENT, FACULTY, HOD, SUPER_ADMIN, QUERY_STATUSES, QUERY_CATEGORIES)
from ..schemas import (QueryCreate, QueryOut, QueryDetail, ResponseCreate, ResponseOut, QueryAction)
from ..services.notifications import notify, notify_role

router = APIRouter(prefix="/api/queries", tags=["queries"])


def _out_fields(db: Session, q: QueryRow) -> dict:
    student = db.get(User, q.student_id)
    faculty = db.get(User, q.faculty_id) if q.faculty_id else None
    subject = db.get(Subject, q.subject_id) if q.subject_id else None
    count = db.scalar(select(func.count()).select_from(QueryResponse).where(QueryResponse.query_id == q.id)) or 0
    return dict(id=q.id, student_id=q.student_id, student_name=student.name,
                faculty_id=q.faculty_id, faculty_name=faculty.name if faculty else None,
                subject_id=q.subject_id, subject_name=subject.name if subject else None,
                category=q.category, description=q.description, status=q.status,
                created_at=q.created_at, updated_at=q.updated_at, response_count=count)


def to_out(db, q) -> QueryOut:
    return QueryOut(**_out_fields(db, q))


def to_detail(db, q) -> QueryDetail:
    rows = db.scalars(select(QueryResponse).where(QueryResponse.query_id == q.id)
                      .order_by(QueryResponse.created_at, QueryResponse.id)).all()
    resp = []
    for r in rows:
        u = db.get(User, r.responder_id)
        resp.append(ResponseOut(id=r.id, responder_id=u.id, responder_name=u.name,
                                responder_role=u.role, message=r.message, created_at=r.created_at))
    return QueryDetail(**_out_fields(db, q), responses=resp)


def load_for(db: Session, user: User, query_id: int) -> QueryRow:
    """Students see only their own queries; faculty see queries addressed to them plus
    unaddressed ones in their department; HOD sees their department's queries; Super Admin sees all."""
    q = db.get(QueryRow, query_id)
    if q is None:
        raise HTTPException(404, "Query not found")
    student = db.get(User, q.student_id)
    same_dept = (
        user.role == SUPER_ADMIN
        or (user.department and student and student.department == user.department)
    )
    allowed = (
        user.role == SUPER_ADMIN
        or (user.role == HOD and same_dept)
        or (user.role == STUDENT and q.student_id == user.id)
        or (user.role == FACULTY and q.faculty_id == user.id)
        or (user.role == FACULTY and q.faculty_id is None and same_dept)
    )
    if not allowed:
        raise HTTPException(404, "Query not found")
    return q


def touch(q: QueryRow, status: str | None = None):
    if status:
        q.status = status
    q.updated_at = utcnow()


@router.get("/categories")
def categories(_=Depends(get_current_user)):
    return list(QUERY_CATEGORIES)


@router.post("", response_model=QueryOut, status_code=201)
def submit_query(body: QueryCreate, db: Session = Depends(get_db),
                 student: User = Depends(require_roles(STUDENT))):
    if body.faculty_id is not None:
        f = db.get(User, body.faculty_id)
        if f is None or f.role != FACULTY:
            raise HTTPException(422, "Faculty member not found")
        assert_same_department(student, f.department, "faculty member")
    if body.subject_id is not None:
        subj = db.get(Subject, body.subject_id)
        if subj is None:
            raise HTTPException(422, "Subject not found")
        if subj.department:
            assert_same_department(student, subj.department, "subject")

    q = QueryRow(student_id=student.id, faculty_id=body.faculty_id, subject_id=body.subject_id,
                 category=body.category, description=body.description, status="SUBMITTED")
    db.add(q)
    db.flush()
    msg = f"{student.name} asked a query ({q.category})"
    if q.faculty_id:
        notify(db, q.faculty_id, "QUERY_NEW", msg, q.id)
    else:
        notify_role(db, HOD, "QUERY_NEW", msg + ", not addressed to anyone yet",
                    q.id, department=student.department)
    db.commit()
    db.refresh(q)
    return to_out(db, q)


@router.get("", response_model=list[QueryOut])
def list_queries(status_: str | None = Query(None, alias="status"), q: str | None = None,
                 department: str | None = None,
                 db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    stmt = (
        select(QueryRow)
        .join(User, User.id == QueryRow.student_id)
        .order_by(QueryRow.updated_at.desc(), QueryRow.id.desc())
    )
    if user.role == STUDENT:
        stmt = stmt.where(QueryRow.student_id == user.id)
    elif user.role == FACULTY:
        stmt = stmt.where(
            or_(
                QueryRow.faculty_id == user.id,
                (QueryRow.faculty_id.is_(None)) & (User.department == user.department),
            )
        )
    else:
        dept = resolve_department(user, department)
        if dept:
            stmt = stmt.where(User.department == dept)
    if status_:
        if status_ not in QUERY_STATUSES:
            raise HTTPException(422, "Invalid status")
        stmt = stmt.where(QueryRow.status == status_)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(QueryRow.description.ilike(like), QueryRow.category.ilike(like),
                              QueryRow.student_id.in_(select(User.id).where(User.name.ilike(like)))))
    return [to_out(db, row) for row in db.scalars(stmt)]


@router.get("/{query_id}", response_model=QueryDetail)
def get_query(query_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return to_detail(db, load_for(db, user, query_id))


@router.post("/{query_id}/responses", response_model=QueryDetail, status_code=201)
def add_response(query_id: int, body: ResponseCreate, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    q = load_for(db, user, query_id)

    if user.role == STUDENT:
        if q.status not in ("RESPONDED", "CLOSED"):
            raise HTTPException(409, "You can add a follow-up after a faculty member has replied")
        touch(q, "IN_PROGRESS")
        msg = f"{user.name} sent a follow-up on a query ({q.category})"
        if q.faculty_id:
            notify(db, q.faculty_id, "QUERY_FOLLOWUP", msg, q.id)
        else:
            notify_role(db, HOD, "QUERY_FOLLOWUP", msg, q.id, department=user.department)
    else:
        if q.status in ("CLOSED", "WITHDRAWN"):
            raise HTTPException(409, f"This query is {q.status.lower()}")
        if q.faculty_id is None and user.role == FACULTY:
            q.faculty_id = user.id
        touch(q, "RESPONDED")
        notify(db, q.student_id, "QUERY_RESPONSE",
               f"{user.name} responded to your query ({q.category})", q.id)

    db.add(QueryResponse(query_id=q.id, responder_id=user.id, message=body.message))
    db.commit()
    db.refresh(q)
    return to_detail(db, q)


@router.patch("/{query_id}", response_model=QueryDetail)
def act(query_id: int, body: QueryAction, db: Session = Depends(get_db),
        user: User = Depends(get_current_user)):
    q = load_for(db, user, query_id)
    staff = user.role in (FACULTY, HOD, SUPER_ADMIN)

    if body.action == "withdraw":
        if user.role != STUDENT:
            raise HTTPException(403, "Only the student can withdraw a query")
        has_reply = db.scalar(select(func.count()).select_from(QueryResponse)
                              .where(QueryResponse.query_id == q.id)) or 0
        if q.status != "SUBMITTED" or has_reply:
            raise HTTPException(409, "A query can only be withdrawn before anyone has responded")
        touch(q, "WITHDRAWN")

    elif body.action == "close":
        if q.status != "RESPONDED":
            raise HTTPException(409, "Only a responded query can be closed")
        touch(q, "CLOSED")
        if staff:
            notify(db, q.student_id, "QUERY_STATUS", f"Your query ({q.category}) was closed", q.id)

    elif body.action == "start":
        if not staff:
            raise HTTPException(403, "Only faculty or HOD can do this")
        if q.status != "SUBMITTED":
            raise HTTPException(409, "Only a newly submitted query can be acknowledged")
        if q.faculty_id is None and user.role == FACULTY:
            q.faculty_id = user.id
        touch(q, "IN_PROGRESS")
        notify(db, q.student_id, "QUERY_STATUS",
               f"{user.name} is looking into your query ({q.category})", q.id)

    else:  # assign
        if user.role not in (HOD, SUPER_ADMIN):
            raise HTTPException(403, "Only the HOD can assign a query")
        if q.status in ("CLOSED", "WITHDRAWN"):
            raise HTTPException(409, f"This query is {q.status.lower()}")
        f = db.get(User, body.faculty_id) if body.faculty_id else None
        if f is None or f.role != FACULTY:
            raise HTTPException(422, "Choose a faculty member to assign")
        assert_same_department(user, f.department, "faculty member")
        q.faculty_id = f.id
        touch(q)
        notify(db, f.id, "QUERY_ASSIGNED",
               f"A query ({q.category}) from {db.get(User, q.student_id).name} was assigned to you", q.id)

    db.commit()
    db.refresh(q)
    return to_detail(db, q)
