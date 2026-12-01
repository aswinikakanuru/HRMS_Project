from fastapi import APIRouter, Depends, status
from sqlmodel import Session

from database import get_session
from dependencies.auth import get_current_employee, get_current_user, require_roles
from models.employee import Employee
from models.user import User
from schemas.employee import EmployeeResponse
from schemas.shift import ShiftAssignRequest, ShiftCreate, ShiftResponse, ShiftUpdate
from services.employee_service import format_employee
from services.shift_service import (
    assign_employee_shift,
    create_shift as create_shift_service,
    list_shifts as list_shifts_service,
    update_shift as update_shift_service,
)

router = APIRouter(prefix="/shifts", tags=["Shifts"])


@router.get("/", response_model=list[ShiftResponse])
def get_shifts(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    return list_shifts_service(session)


@router.post("/", response_model=ShiftResponse, status_code=status.HTTP_201_CREATED)
def create_shift(
    data: ShiftCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["Admin", "HR", "Leadership"])),
):
    return create_shift_service(session, data)


@router.put("/{shift_id}", response_model=ShiftResponse)
def update_shift(
    shift_id: int,
    data: ShiftUpdate,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["Admin", "HR", "Leadership"])),
):
    return update_shift_service(session, shift_id, data)


@router.put("/assign/{employee_id}", response_model=EmployeeResponse)
def assign_shift(
    employee_id: int,
    data: ShiftAssignRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Admin", "HR", "Leadership", "Manager"])),
    current_emp: Employee = Depends(get_current_employee),
):
    emp = assign_employee_shift(session, employee_id, data.shift_id, current_user, current_emp)
    return format_employee(session, emp)
