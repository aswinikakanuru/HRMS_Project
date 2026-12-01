from fastapi import HTTPException, status
from sqlmodel import Session, select

from models.employee import Employee
from models.shift import Shift
from models.user import User
from schemas.shift import ShiftCreate, ShiftUpdate


def list_shifts(session: Session) -> list[Shift]:
    return session.exec(select(Shift).where(Shift.is_active == True).order_by(Shift.id)).all()


def create_shift(session: Session, data: ShiftCreate) -> Shift:
    existing = session.exec(
        select(Shift).where((Shift.code == data.code.upper()) | (Shift.name == data.name))
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Shift name or code already exists")

    shift = Shift(
        name=data.name,
        code=data.code.upper(),
        start_time=data.start_time,
        end_time=data.end_time,
        grace_period_mins=data.grace_period_mins,
        late_half_day_threshold_mins=data.late_half_day_threshold_mins,
        early_out_half_day_threshold_mins=data.early_out_half_day_threshold_mins,
        half_day_threshold_hours=data.half_day_threshold_hours,
        full_day_hours=data.full_day_hours,
        is_rotational=data.is_rotational,
        rotation_pattern=data.rotation_pattern,
        description=data.description,
    )
    session.add(shift)
    session.commit()
    session.refresh(shift)
    return shift


def update_shift(session: Session, shift_id: int, data: ShiftUpdate) -> Shift:
    shift = session.get(Shift, shift_id)
    if not shift:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shift not found")

    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(shift, k, v)
    session.add(shift)
    session.commit()
    session.refresh(shift)
    return shift


def assign_employee_shift(
    session: Session,
    employee_id: int,
    shift_id: int,
    current_user: User,
    current_emp: Employee,
) -> Employee:
    target = session.get(Employee, employee_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    if current_user.role == "Manager" and target.manager_id != current_emp.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers can only assign shifts to their assigned direct reports.",
        )

    shift = session.get(Shift, shift_id)
    if not shift:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shift not found")

    target.shift_id = shift.id
    session.add(target)
    session.commit()
    session.refresh(target)
    return target
