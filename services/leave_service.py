import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from fastapi import HTTPException, status
from sqlmodel import Session, select

from models.department import Department
from models.designation import Designation
from models.employee import Employee
from models.leave_approval import LeaveApproval
from models.leave_request import LeaveRequest
from models.leave_type import LeaveType
from models.notification import Notification
from models.user import User
from schemas.leave import LeaveApplyRequest, LeaveResponse, LeaveReviewRequest, LeaveTypeCreate
from services.approval_service import (
    _get_assigned_hr_users,
    filter_hr_awaiting_manager,
    filter_pending_for_reviewer,
    get_employee_user,
    get_initial_approval_state,
    get_team_teammates,
    get_visible_employee_ids,
    is_ceo_user,
    notify_initial_approvers,
    process_tier_review,
)
from services.notification_service import send_notification


def create_leave_type(session: Session, data: LeaveTypeCreate) -> LeaveType:
    existing = session.exec(select(LeaveType).where(LeaveType.name == data.name)).first()
    if existing:
        existing.annual_quota = data.annual_quota
        existing.description = data.description
        existing.is_active = True
        session.add(existing)
        session.commit()
        session.refresh(existing)
        return existing
    leave_type = LeaveType(**data.model_dump())
    session.add(leave_type)
    session.commit()
    session.refresh(leave_type)
    return leave_type


def get_active_leave_types(session: Session) -> list[LeaveType]:
    types = session.exec(select(LeaveType).where(LeaveType.is_active == True)).all()
    seen = set()
    unique_types = []
    for t in types:
        key = (t.name or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            unique_types.append(t)
    return unique_types


ANNUAL_POOL_QUOTA = 15.0
MANAGER_POOL_QUOTA = 18.0
EMPLOYEE_POOL_QUOTA = 15.0
INTERN_POOL_QUOTA = 10.0
NOTICE_PERIOD_QUOTA = 5.0
NOTICE_PERIOD_MONTHS = 3
SEPARATE_LEAVE_KEYS = {
    "unpaid leave",
    "maternity leave",
}
ACCRUAL_LEAVE_KEYS = {
    "annual leave",
}
PRIMARY_LEAVE_KEYS = {
    "annual leave",
    "unpaid leave",
}
OTHER_DISPLAY_KEYS = {
    "maternity leave",
}
BALANCE_SORT_ORDER = {
    "annual leave": 0,
    "unpaid leave": 1,
    "maternity leave": 2,
}
IST = timezone(timedelta(hours=5, minutes=30))


def _resolve_annual_policy(session: Session, emp: Optional[Employee]) -> dict:
    """
    Determine yearly Annual Leave quota based on Notice Period, Intern designation, Manager/Leadership role, or Employee role:
    - Notice Period: 5 days across 3 months
    - Intern: 10 days/year
    - Manager / Leadership: 18 days/year
    - Employee / HR / Admin: 15 days/year
    """
    if not emp:
        return {
            "quota": EMPLOYEE_POOL_QUOTA,
            "is_notice_period": False,
            "notice_start_date": None,
            "policy_label": "Employee (15 Days/Year)",
        }

    emp_status = (getattr(emp, "employee_status", None) or "active").strip().lower()
    if getattr(emp, "is_notice_period", False) or emp_status in {"notice", "notice_period", "on notice"}:
        return {
            "quota": NOTICE_PERIOD_QUOTA,
            "is_notice_period": True,
            "notice_start_date": getattr(emp, "notice_start_date", None),
            "policy_label": f"Notice Period ({NOTICE_PERIOD_MONTHS} Months · 5 Days)",
        }

    desig = session.get(Designation, emp.designation_id) if emp.designation_id else None
    desig_title = (desig.title or "").strip().lower() if desig else ""
    if "intern" in desig_title or emp_status == "intern":
        return {
            "quota": INTERN_POOL_QUOTA,
            "is_notice_period": False,
            "notice_start_date": None,
            "policy_label": "Intern (10 Days/Year)",
        }

    user = get_employee_user(session, emp)
    role = user.role if user else "Employee"
    if role in {"Manager", "Leadership"}:
        return {
            "quota": MANAGER_POOL_QUOTA,
            "is_notice_period": False,
            "notice_start_date": None,
            "policy_label": f"{role} (18 Days/Year)",
        }

    return {
        "quota": EMPLOYEE_POOL_QUOTA,
        "is_notice_period": False,
        "notice_start_date": None,
        "policy_label": f"{role} (15 Days/Year)",
    }


def _year_quota_for_employee(annual_quota: float, joining_date: Optional[date], year: int) -> float:
    if annual_quota <= 0:
        return 0.0
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    if joining_date and joining_date > year_end:
        return 0.0
    days_in_year = 366 if calendar.isleap(year) else 365
    if joining_date and joining_date > year_start:
        remaining_days_in_year = max(0, (year_end - joining_date).days + 1)
        return min(float(annual_quota), round((remaining_days_in_year / days_in_year) * float(annual_quota), 2))
    return float(annual_quota)


def _compute_annual_pool_stats(
    policy: dict,
    joining_date: Optional[date],
    today: date,
    approved_leaves: Optional[list[LeaveRequest]] = None,
) -> dict:
    """
    Calculate annual pool stats with month-to-month accrual carry-forward within
    the current calendar year only (no carry-forward to next year).
    Notice Period employees get a fixed 5-day allowance across their 3-month notice period.
    """
    approved_leaves = approved_leaves or []
    base_quota = float(policy["quota"])

    if policy.get("is_notice_period"):
        notice_start = policy.get("notice_start_date")
        notice_consumed = sum(
            (l.end_date - l.start_date).days + 1
            for l in approved_leaves
            if (l.start_date >= notice_start if notice_start else l.start_date.year >= today.year)
        )
        avail = round(max(0.0, base_quota - notice_consumed), 2)
        return {
            "accrued_so_far": None,
            "annual_quota": base_quota,
            "yearly_quota": base_quota,
            "consumed_days": notice_consumed,
            "available_days": avail,
            "remaining_days": avail,
            "is_accrual": False,
            "policy_label": policy["policy_label"],
        }

    if base_quota <= 0:
        return {
            "accrued_so_far": 0.0,
            "annual_quota": 0.0,
            "yearly_quota": 0.0,
            "consumed_days": 0,
            "available_days": 0.0,
            "remaining_days": 0.0,
            "is_accrual": True,
            "policy_label": policy["policy_label"],
        }

    curr_quota = _year_quota_for_employee(base_quota, joining_date, today.year)
    year_start = date(today.year, 1, 1)
    effective_start = max(year_start, joining_date) if joining_date else year_start
    days_in_year = 366 if calendar.isleap(today.year) else 365

    if effective_start > today:
        curr_accrued = 0.0
    else:
        elapsed_days = (today - effective_start).days + 1
        curr_accrued = min(curr_quota, max(0.0, round((elapsed_days / days_in_year) * float(base_quota), 2)))

    curr_consumed = sum(
        (l.end_date - l.start_date).days + 1
        for l in approved_leaves
        if l.start_date.year >= today.year
    )
    available_days = round(max(0.0, curr_accrued - curr_consumed), 2)
    remaining_days = round(max(0.0, curr_quota - curr_consumed), 2)

    return {
        "accrued_so_far": curr_accrued,
        "annual_quota": curr_quota,
        "yearly_quota": base_quota,
        "consumed_days": curr_consumed,
        "available_days": available_days,
        "remaining_days": remaining_days,
        "is_accrual": True,
        "policy_label": policy["policy_label"],
    }


def get_leave_balances(session: Session, employee_id: int) -> list[dict]:
    leave_types = get_active_leave_types(session)
    emp = session.get(Employee, employee_id)
    today_ist = datetime.now(IST).date()
    joining_date = emp.joining_date if emp else None

    pool_types = [
        lt for lt in leave_types
        if (lt.name or "").strip().lower() not in SEPARATE_LEAVE_KEYS
    ]
    pool_type_ids = [lt.id for lt in pool_types if lt.id is not None]
    combined_type_names = [
        lt.name for lt in pool_types if (lt.name or "").strip().lower() != "annual leave"
    ]

    pool_approved = session.exec(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.leave_type_id.in_(pool_type_ids) if pool_type_ids else False,
            LeaveRequest.status == "approved",
        )
    ).all() if pool_type_ids else []
    pool_pending = session.exec(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.leave_type_id.in_(pool_type_ids) if pool_type_ids else False,
            LeaveRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]),
        )
    ).all() if pool_type_ids else []
    pool_pending_days = sum((l.end_date - l.start_date).days + 1 for l in pool_pending)

    balances = []
    seen = set()

    for lt in leave_types:
        key = (lt.name or "").strip().lower()
        if key in seen:
            continue
        seen.add(key)

        is_primary = key in PRIMARY_LEAVE_KEYS
        is_other_display = key in OTHER_DISPLAY_KEYS
        if not (is_primary or is_other_display):
            # Combined types (Casual Leave, Sick Leave, Earned Leave, etc.) roll into Annual Leave
            continue

        if key == "annual leave":
            policy = _resolve_annual_policy(session, emp)
            stats = _compute_annual_pool_stats(policy, joining_date, today_ist, pool_approved)
            balances.append({
                "leave_type_id": lt.id,
                "leave_type": lt.name,
                "leave_type_name": lt.name,
                "description": lt.description,
                "policy_label": stats["policy_label"],
                "annual_quota": stats["annual_quota"],
                "yearly_quota": stats["yearly_quota"],
                "used_days": stats["consumed_days"],
                "consumed_days": stats["consumed_days"],
                "pending_days": pool_pending_days,
                "remaining_days": stats["remaining_days"],
                "accrued_so_far": stats["accrued_so_far"],
                "available_days": stats["available_days"],
                "is_accrual": stats["is_accrual"],
                "is_primary": True,
                "combined_leave_types": combined_type_names,
            })
        else:
            approved_leaves = session.exec(
                select(LeaveRequest).where(
                    LeaveRequest.employee_id == employee_id,
                    LeaveRequest.leave_type_id == lt.id,
                    LeaveRequest.status == "approved",
                )
            ).all()
            pending_leaves = session.exec(
                select(LeaveRequest).where(
                    LeaveRequest.employee_id == employee_id,
                    LeaveRequest.leave_type_id == lt.id,
                    LeaveRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]),
                )
            ).all()

            used_days = sum((l.end_date - l.start_date).days + 1 for l in approved_leaves)
            pending_days = sum((l.end_date - l.start_date).days + 1 for l in pending_leaves)
            remaining_days = max(0, lt.annual_quota - used_days)
            balances.append({
                "leave_type_id": lt.id,
                "leave_type": lt.name,
                "leave_type_name": lt.name,
                "description": lt.description,
                "annual_quota": lt.annual_quota,
                "yearly_quota": float(lt.annual_quota),
                "used_days": used_days,
                "consumed_days": used_days,
                "pending_days": pending_days,
                "remaining_days": remaining_days,
                "accrued_so_far": None,
                "available_days": float(remaining_days),
                "is_accrual": False,
                "is_primary": is_primary,
                "combined_leave_types": [],
            })

    balances.sort(key=lambda b: (BALANCE_SORT_ORDER.get((b["leave_type_name"] or "").strip().lower(), 99), b["leave_type_name"]))
    return balances


def _format_leave(session: Session, l: LeaveRequest) -> LeaveResponse:
    emp = session.get(Employee, l.employee_id)
    user = get_employee_user(session, emp)
    dept = session.get(Department, emp.department_id) if emp and emp.department_id else None
    mgr = session.get(Employee, emp.manager_id) if emp and emp.manager_id else None
    hr_emp = session.get(Employee, emp.hr_id) if emp and emp.hr_id else None
    lt = session.get(LeaveType, l.leave_type_id) if l.leave_type_id else None
    return LeaveResponse(
        id=l.id,
        employee_id=l.employee_id,
        employee_name=f"{emp.firstname} {emp.lastname}".strip() if emp else f"Emp {l.employee_id}",
        employee_code=emp.employee_code if emp else None,
        employee_role=user.role if user else "Employee",
        department_name=dept.name if dept else None,
        manager_name=f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
        manager_email=mgr.email if mgr else None,
        hr_name=f"{hr_emp.firstname} {hr_emp.lastname}".strip() if hr_emp else None,
        hr_email=hr_emp.email if hr_emp else None,
        leave_type_id=l.leave_type_id,
        leave_type_name=lt.name if lt else None,
        start_date=l.start_date,
        end_date=l.end_date,
        reason=l.reason,
        status=l.status,
        manager_status=l.manager_status or "pending",
        manager_comments=l.manager_comments,
        hr_status=l.hr_status or "pending",
        hr_comments=l.hr_comments,
        leadership_status=l.leadership_status or "skipped",
        leadership_comments=l.leadership_comments,
        applied_at=l.applied_at,
    )


def _notify_team_on_leave_approved(
    session: Session,
    emp: Optional[Employee],
    leave_req: LeaveRequest,
    leave_type_name: Optional[str] = None,
) -> None:
    """Notify only the employee's team members when their leave is approved."""
    if not emp:
        return
    teammates = get_team_teammates(session, emp)
    if not teammates:
        return

    teammate_user_ids = [t.user_id for t in teammates if t.user_id and t.user_id != emp.user_id]
    if not teammate_user_ids:
        return

    active_users = session.exec(
        select(User).where(User.id.in_(teammate_user_ids), User.is_active == True)
    ).all()
    if not active_users:
        return

    full_name = f"{emp.firstname} {emp.lastname}".strip()
    lt_label = f" ({leave_type_name})" if leave_type_name else ""
    if leave_req.start_date == leave_req.end_date:
        date_text = f"on {leave_req.start_date}"
    else:
        date_text = f"from {leave_req.start_date} to {leave_req.end_date}"

    title = f"Team Member On Leave: {full_name}"
    message = f"{full_name} is on leave {date_text}{lt_label}."
    now_utc = datetime.now(timezone.utc)

    for u in active_users:
        session.add(
            Notification(
                user_id=u.id,
                title=title,
                message=message,
                is_read=False,
                created_at=now_utc,
            )
        )
    session.commit()


def apply_leave(session: Session, employee_id: int, data: LeaveApplyRequest) -> LeaveResponse:
    if data.end_date < data.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date cannot be earlier than start date")

    leave_type = session.get(LeaveType, data.leave_type_id)
    if not leave_type or not leave_type.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or inactive leave type")

    requested_days = (data.end_date - data.start_date).days + 1
    lt_key = (leave_type.name or "").strip().lower()
    if lt_key not in SEPARATE_LEAVE_KEYS:
        all_types = get_active_leave_types(session)
        pool_type_ids = [
            t.id for t in all_types
            if t.id is not None and (t.name or "").strip().lower() not in SEPARATE_LEAVE_KEYS
        ]
        emp_row = session.get(Employee, employee_id)
        policy = _resolve_annual_policy(session, emp_row)
        pool_quota = float(policy["quota"])
        approved_leaves = session.exec(
            select(LeaveRequest).where(
                LeaveRequest.employee_id == employee_id,
                LeaveRequest.leave_type_id.in_(pool_type_ids) if pool_type_ids else True,
                LeaveRequest.status == "approved",
            )
        ).all()
        today_ist = datetime.now(IST).date()
        if policy.get("is_notice_period") and policy.get("notice_start_date"):
            notice_start = policy["notice_start_date"]
            curr_used = sum((l.end_date - l.start_date).days + 1 for l in approved_leaves if l.start_date >= notice_start)
        else:
            curr_used = sum((l.end_date - l.start_date).days + 1 for l in approved_leaves if l.start_date.year >= today_ist.year)
        remaining_days = max(0.0, round(pool_quota - curr_used, 2))
        if requested_days > remaining_days:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient {policy['policy_label']} balance. You requested {requested_days} day(s), but only have {remaining_days} day(s) remaining.",
            )
    else:
        approved_leaves = session.exec(
            select(LeaveRequest).where(
                LeaveRequest.employee_id == employee_id,
                LeaveRequest.leave_type_id == data.leave_type_id,
                LeaveRequest.status == "approved",
            )
        ).all()
        used_days = sum((l.end_date - l.start_date).days + 1 for l in approved_leaves)
        remaining_days = max(0, leave_type.annual_quota - used_days)

        if requested_days > remaining_days:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient leave balance. You requested {requested_days} day(s), but only have {remaining_days} day(s) remaining for {leave_type.name}.",
            )

    overlap_query = select(LeaveRequest).where(
        LeaveRequest.employee_id == employee_id,
        LeaveRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership", "approved"]),
        LeaveRequest.start_date <= data.end_date,
        LeaveRequest.end_date >= data.start_date,
    )
    if session.exec(overlap_query).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You already have an active or pending leave during these dates")

    emp = session.get(Employee, employee_id)
    req_user = get_employee_user(session, emp)
    init_state = get_initial_approval_state(session, req_user, emp)

    new_leave = LeaveRequest(
        employee_id=employee_id,
        leave_type_id=data.leave_type_id,
        start_date=data.start_date,
        end_date=data.end_date,
        reason=data.reason,
        status=init_state["status"],
        manager_status=init_state["manager_status"],
        hr_status=init_state["hr_status"],
        leadership_status=init_state["leadership_status"],
    )
    session.add(new_leave)
    session.commit()
    session.refresh(new_leave)

    if init_state["status"] == "approved" and emp:
        _notify_team_on_leave_approved(session, emp, new_leave, leave_type.name)

    if init_state["status"] != "approved" and emp:
        notif_title = "New Leave Application"
        notif_msg = f"{emp.firstname} {emp.lastname} applied for leave ({data.start_date} to {data.end_date}). Reason: {data.reason}"
        notify_initial_approvers(
            session,
            req_user,
            emp,
            init_state["status"],
            notif_title,
            notif_msg,
        )
        # Ensure both Reporting Manager and HR receive leave request notifications for approval or rejection
        if init_state["status"] == "pending_manager":
            mgr_emp = session.get(Employee, emp.manager_id) if emp.manager_id else None
            mgr_uid = mgr_emp.user_id if mgr_emp else None
            for hr_u in _get_assigned_hr_users(session, emp):
                if hr_u.id != mgr_uid and (not req_user or hr_u.id != req_user.id):
                    send_notification(
                        session,
                        hr_u.id,
                        notif_title,
                        notif_msg,
                    )

    return _format_leave(session, new_leave)


def get_employee_leaves(session: Session, employee_id: int) -> list[LeaveResponse]:
    rows = session.exec(
        select(LeaveRequest)
        .where(LeaveRequest.employee_id == employee_id)
        .order_by(LeaveRequest.applied_at.desc())
    ).all()
    return [_format_leave(session, l) for l in rows]


def get_pending_leaves(
    session: Session,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> list[LeaveResponse]:
    rows = session.exec(
        select(LeaveRequest).where(
            LeaveRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"])
        )
    ).all()
    filtered = filter_pending_for_reviewer(session, rows, reviewer_user, reviewer_emp)
    return [_format_leave(session, l) for l in filtered]


def get_hr_awaiting_manager_leaves(
    session: Session,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> list[LeaveResponse]:
    rows = session.exec(
        select(LeaveRequest).where(LeaveRequest.status == "pending_manager")
    ).all()
    filtered = filter_hr_awaiting_manager(session, rows, reviewer_user, reviewer_emp)
    return [_format_leave(session, l) for l in filtered]


def review_leave(
    session: Session,
    leave_id: int,
    review_data: LeaveReviewRequest,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> LeaveApproval:
    leave_req = session.get(LeaveRequest, leave_id)
    if not leave_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leave request not found")

    req_emp = session.get(Employee, leave_req.employee_id)
    new_status, level = process_tier_review(
        session=session,
        req_obj=leave_req,
        requester_emp=req_emp,
        reviewer_user=reviewer_user,
        reviewer_emp=reviewer_emp,
        raw_action=review_data.action,
        comments=review_data.comments,
        request_label="Leave",
    )

    decision = "rejected" if new_status == "rejected" else "approved"
    approval = LeaveApproval(
        leave_request_id=leave_req.id,
        approver_user_id=reviewer_user.id,
        approval_level=level,
        decision=decision,
        comments=review_data.comments or f"{decision.capitalize()} by {level}",
        acted_at=datetime.now(timezone.utc),
    )
    session.add(leave_req)
    session.add(approval)
    session.commit()
    session.refresh(approval)

    if new_status == "approved" and req_emp:
        lt_obj = session.get(LeaveType, leave_req.leave_type_id) if leave_req.leave_type_id else None
        _notify_team_on_leave_approved(session, req_emp, leave_req, lt_obj.name if lt_obj else None)

    return approval


def get_team_leaves_overview(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
) -> dict:
    """
    Allow Reporting Managers, HR, and Leadership to view leaves taken and
    remaining balances for employees in their scope:
    - HR / CEO / CGO: All company employees (excluding self)
    - Reporting Manager / Director: Strictly their reporting employees
    """
    all_emps = session.exec(select(Employee).order_by(Employee.firstname, Employee.lastname)).all()
    emp_by_id = {e.id: e for e in all_emps}
    user_map = {u.id: u for u in session.exec(select(User)).all()}
    dept_map = {d.id: d.name for d in session.exec(select(Department)).all()}
    desig_map = {d.id: d.title for d in session.exec(select(Designation)).all()}

    is_cgo = False
    if current_user.role == "Leadership":
        lt = (current_user.leadership_title or "").lower()
        is_cgo = "cgo" in lt or "chief growth" in lt

    if current_user.role == "HR" or is_ceo_user(current_user) or is_cgo:
        scoped_emps = [
            e for e in all_emps
            if (not current_emp or e.id != current_emp.id)
        ]
    else:
        visible_ids = get_visible_employee_ids(session, current_user, current_emp)
        if visible_ids is None:
            scoped_emps = [e for e in all_emps if (not current_emp or e.id != current_emp.id)]
        else:
            vis_set = set(visible_ids) - ({current_emp.id} if current_emp else set())
            scoped_emps = [e for e in all_emps if e.id in vis_set]

    if not scoped_emps:
        return {"employees": [], "leave_records": []}

    scoped_ids = [e.id for e in scoped_emps if e.id is not None]
    leave_types = get_active_leave_types(session)
    lt_map = {lt.id: lt for lt in leave_types if lt.id is not None}
    pool_type_ids = {
        lt.id for lt in leave_types
        if lt.id is not None and (lt.name or "").strip().lower() not in SEPARATE_LEAVE_KEYS
    }
    unpaid_lt = next((lt for lt in leave_types if (lt.name or "").strip().lower() == "unpaid leave"), None)

    all_leaves = session.exec(
        select(LeaveRequest)
        .where(LeaveRequest.employee_id.in_(scoped_ids))
        .order_by(LeaveRequest.applied_at.desc())
    ).all()

    leaves_by_emp: dict[int, list[LeaveRequest]] = {}
    for lr in all_leaves:
        leaves_by_emp.setdefault(lr.employee_id, []).append(lr)

    today_ist = datetime.now(IST).date()
    employee_summaries: list[dict] = []
    leave_records: list[dict] = []

    for emp_obj in scoped_emps:
        u = user_map.get(emp_obj.user_id) if emp_obj.user_id else None
        desig_title = desig_map.get(emp_obj.designation_id) if emp_obj.designation_id else None
        dept_name = dept_map.get(emp_obj.department_id) if emp_obj.department_id else None
        mgr_obj = emp_by_id.get(emp_obj.manager_id) if emp_obj.manager_id else None
        mgr_name = f"{mgr_obj.firstname} {mgr_obj.lastname}".strip() if mgr_obj else None
        emp_name = f"{emp_obj.firstname} {emp_obj.lastname}".strip()

        emp_leaves = leaves_by_emp.get(emp_obj.id, [])
        pool_approved = [
            l for l in emp_leaves
            if l.status == "approved" and (not pool_type_ids or l.leave_type_id in pool_type_ids)
        ]
        pool_pending = [
            l for l in emp_leaves
            if l.status in ("pending_manager", "pending_hr", "pending_leadership")
            and (not pool_type_ids or l.leave_type_id in pool_type_ids)
        ]
        pool_pending_days = sum((l.end_date - l.start_date).days + 1 for l in pool_pending)

        # Inline policy resolution using preloaded maps
        emp_status = (getattr(emp_obj, "employee_status", None) or "active").strip().lower()
        desig_lower = (desig_title or "").strip().lower()
        role_val = u.role if u else "Employee"
        if getattr(emp_obj, "is_notice_period", False) or emp_status in {"notice", "notice_period", "on notice"}:
            policy = {
                "quota": NOTICE_PERIOD_QUOTA,
                "is_notice_period": True,
                "notice_start_date": getattr(emp_obj, "notice_start_date", None),
                "policy_label": f"Notice Period ({NOTICE_PERIOD_MONTHS} Months · 5 Days)",
            }
        elif "intern" in desig_lower or emp_status == "intern":
            policy = {
                "quota": INTERN_POOL_QUOTA,
                "is_notice_period": False,
                "notice_start_date": None,
                "policy_label": "Intern (10 Days/Year)",
            }
        elif role_val in {"Manager", "Leadership"}:
            policy = {
                "quota": MANAGER_POOL_QUOTA,
                "is_notice_period": False,
                "notice_start_date": None,
                "policy_label": f"{role_val} (18 Days/Year)",
            }
        else:
            policy = {
                "quota": EMPLOYEE_POOL_QUOTA,
                "is_notice_period": False,
                "notice_start_date": None,
                "policy_label": f"{role_val} (15 Days/Year)",
            }

        stats = _compute_annual_pool_stats(policy, emp_obj.joining_date, today_ist, pool_approved)

        unpaid_quota = unpaid_lt.annual_quota if unpaid_lt else 10
        unpaid_consumed = sum(
            (l.end_date - l.start_date).days + 1
            for l in emp_leaves
            if unpaid_lt and l.leave_type_id == unpaid_lt.id and l.status == "approved"
        )
        unpaid_available = max(0, unpaid_quota - unpaid_consumed)

        formatted_emp_leaves: list[dict] = []
        for lr in emp_leaves:
            lt_obj = lt_map.get(lr.leave_type_id) or session.get(LeaveType, lr.leave_type_id)
            days_cnt = (lr.end_date - lr.start_date).days + 1
            rec = {
                "id": lr.id,
                "employee_id": emp_obj.id,
                "employee_code": emp_obj.employee_code,
                "employee_name": emp_name,
                "department_name": dept_name,
                "designation_title": desig_title,
                "leave_type_name": lt_obj.name if lt_obj else "Leave",
                "start_date": lr.start_date.isoformat(),
                "end_date": lr.end_date.isoformat(),
                "days": days_cnt,
                "reason": lr.reason,
                "status": lr.status,
                "applied_at": lr.applied_at.isoformat() if lr.applied_at else None,
            }
            formatted_emp_leaves.append(rec)
            leave_records.append(rec)

        employee_summaries.append({
            "employee_id": emp_obj.id,
            "employee_code": emp_obj.employee_code,
            "employee_name": emp_name,
            "role": role_val,
            "department_name": dept_name,
            "designation_title": desig_title,
            "manager_name": mgr_name,
            "is_notice_period": bool(getattr(emp_obj, "is_notice_period", False)),
            "annual_quota": stats["annual_quota"],
            "accrued_so_far": stats["accrued_so_far"],
            "consumed_days": stats["consumed_days"],
            "available_days": stats["available_days"],
            "remaining_days": stats["remaining_days"],
            "pending_days": pool_pending_days,
            "unpaid_consumed": unpaid_consumed,
            "unpaid_available": unpaid_available,
            "is_accrual": stats["is_accrual"],
            "total_requests": len(formatted_emp_leaves),
            "leaves": formatted_emp_leaves,
        })

    leave_records.sort(key=lambda r: r.get("applied_at") or "", reverse=True)
    return {
        "employees": employee_summaries,
        "leave_records": leave_records,
    }
