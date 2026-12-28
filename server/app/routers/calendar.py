from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import AcademicEvent, EVENT_TYPES, HOD, SUPER_ADMIN, User
from ..schemas import AcademicEventIn, AcademicEventOut

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


@router.get("", response_model=list[AcademicEventOut])
def list_events(
    event_type: str | None = None,
    upcoming: bool = False,
    limit: int = Query(100, ge=1, le=300),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    stmt = select(AcademicEvent).order_by(AcademicEvent.start_date, AcademicEvent.id)
    if event_type:
        if event_type not in EVENT_TYPES:
            raise HTTPException(422, "Invalid event type")
        stmt = stmt.where(AcademicEvent.event_type == event_type)
    if upcoming:
        stmt = stmt.where(AcademicEvent.end_date >= date.today())
    return db.scalars(stmt.limit(limit)).all()


@router.post("", response_model=AcademicEventOut, status_code=201)
def create_event(
    body: AcademicEventIn,
    db: Session = Depends(get_db),
    hod: User = Depends(require_roles(HOD, SUPER_ADMIN)),
):
    ev = AcademicEvent(
        title=body.title.strip(),
        event_type=body.event_type,
        start_date=body.start_date,
        end_date=body.end_date,
        description=(body.description or "").strip() or None,
        created_by_id=hod.id,
        is_demo=False,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


@router.patch("/{event_id}", response_model=AcademicEventOut)
def update_event(
    event_id: int,
    body: AcademicEventIn,
    db: Session = Depends(get_db),
    _=Depends(require_roles(HOD, SUPER_ADMIN)),
):
    ev = db.get(AcademicEvent, event_id)
    if ev is None:
        raise HTTPException(404, "Event not found")
    ev.title = body.title.strip()
    ev.event_type = body.event_type
    ev.start_date = body.start_date
    ev.end_date = body.end_date
    ev.description = (body.description or "").strip() or None
    db.commit()
    db.refresh(ev)
    return ev


@router.delete("/{event_id}", status_code=204)
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    _=Depends(require_roles(HOD, SUPER_ADMIN)),
):
    ev = db.get(AcademicEvent, event_id)
    if ev is None:
        raise HTTPException(404, "Event not found")
    db.delete(ev)
    db.commit()
    return Response(status_code=204)
