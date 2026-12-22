from fastapi import APIRouter, Depends, status
from sqlmodel import Session
from database import get_session
from models.employee import Employee
from models.user import User
from schemas.leave import (
    LeaveTypeCreate,
    LeaveTypeResponse,
    LeaveApplyRequest,
    LeaveResponse,
    LeaveReviewRequest,
    LeaveApprovalResponse,
)
from dependencies.auth import get_current_user, get_current_employee, require_roles
from services.leave_service import (
    create_leave_type as create_leave_type_service,
    get_active_leave_types,
    get_leave_balances as get_leave_balances_service,
    apply_leave as apply_leave_service,
    get_employee_leaves,
    get_hr_awaiting_manager_leaves,
    get_pending_leaves as get_pending_leaves_service,
    get_team_leaves_overview as get_team_leaves_overview_service,
    review_leave as review_leave_service,
)

router = APIRouter(prefix="/leaves", tags=["Leaves"])


@router.post("/types", response_model=LeaveTypeResponse, status_code=status.HTTP_201_CREATED)
def create_leave_type(
    data: LeaveTypeCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["Admin", "HR", "Leadership"])),
):
    return create_leave_type_service(session, data)


@router.get("/types", response_model=list[LeaveTypeResponse])
def list_leave_types(
    session: Session = Depends(get_session),
    _=Depends(get_current_user),
):
    return get_active_leave_types(session)


@router.get("/balances")
def get_my_leave_balances(
    session: Session = Depends(get_session),
    employee: Employee = Depends(get_current_employee),
):
    return get_leave_balances_service(session, employee.id)


@router.post("/apply", response_model=LeaveResponse, status_code=status.HTTP_201_CREATED)
def apply_leave(
    data: LeaveApplyRequest,
    session: Session = Depends(get_session),
    employee: Employee = Depends(get_current_employee),
):
    return apply_leave_service(session, employee.id, data)


@router.get("/my-leaves", response_model=list[LeaveResponse])
def get_my_leaves(
    session: Session = Depends(get_session),
    employee: Employee = Depends(get_current_employee),
):
    return get_employee_leaves(session, employee.id)


@router.get("/pending", response_model=list[LeaveResponse])
def get_pending_leaves(
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Leadership", "Admin", "HR", "Manager"])),
    current_emp: Employee = Depends(get_current_employee),
):
    return get_pending_leaves_service(session, current_user, current_emp)


@router.get("/hr-tracking", response_model=list[LeaveResponse])
def get_hr_tracking_leaves(
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["HR"])),
    current_emp: Employee = Depends(get_current_employee),
):
    return get_hr_awaiting_manager_leaves(session, current_user, current_emp)


@router.get("/team-overview")
def get_team_leaves_overview(
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["HR", "Manager", "Leadership"])),
    current_emp: Employee = Depends(get_current_employee),
):
    """Leave balances (taken & remaining days) + leave history for employees visible to HR, Reporting Managers, and Leadership."""
    return get_team_leaves_overview_service(session, current_user, current_emp)


@router.post("/{leave_id}/review", response_model=LeaveApprovalResponse)
def review_leave(
    leave_id: int,
    review_data: LeaveReviewRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Leadership", "Admin", "HR", "Manager"])),
    current_emp: Employee = Depends(get_current_employee),
):
    return review_leave_service(session, leave_id, review_data, current_user, current_emp)
