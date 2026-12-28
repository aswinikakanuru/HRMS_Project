import calendar
from datetime import date, datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlmodel import Session, func, select

from database import get_session
from dependencies.auth import get_current_employee, get_current_user, require_roles
from models.attendance import Attendance
from models.department import Department
from models.designation import Designation
from models.employee import Employee
from models.leave_request import LeaveRequest
from models.notification import Notification
from models.overtime_request import OvertimeRequest
from models.regularisation_request import RegularisationRequest
from models.shift import Shift
from models.user import User
from models.wfh_request import WFHRequest
from models.leave_type import LeaveType
from services.approval_service import filter_pending_for_reviewer, get_visible_employee_ids
from services.attendance_service import _to_ist, evaluate_shift_rules, sync_employee_attendance_days
from services.employee_service import normalize_work_mode

IST = timezone(timedelta(hours=5, minutes=30))

router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


@router.get("/overview")
def get_admin_dashboard(
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Leadership", "Admin", "HR", "Manager"])),
    current_emp: Employee = Depends(get_current_employee),
):
    today = datetime.now(IST).date()

    total_employees = session.exec(select(func.count(Employee.id))).one()
    total_departments = session.exec(select(func.count(Department.id))).one()
    present_today = session.exec(
        select(func.count(Attendance.id)).where(
            Attendance.attendance_date == today,
            Attendance.check_in.is_not(None),
        )
    ).one()

    leaves = filter_pending_for_reviewer(
        session,
        session.exec(select(LeaveRequest).where(LeaveRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]))).all(),
        current_user,
        current_emp,
    )
    wfhs = filter_pending_for_reviewer(
        session,
        session.exec(select(WFHRequest).where(WFHRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]))).all(),
        current_user,
        current_emp,
        manager_only=True,
    )
    regs = filter_pending_for_reviewer(
        session,
        session.exec(select(RegularisationRequest).where(RegularisationRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]))).all(),
        current_user,
        current_emp,
    )
    ots = filter_pending_for_reviewer(
        session,
        session.exec(select(OvertimeRequest).where(OvertimeRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"]))).all(),
        current_user,
        current_emp,
    )

    return {
        "today_date": str(today),
        "total_employees": total_employees,
        "total_departments": total_departments,
        "today_attendance": {
            "present": present_today,
            "absent": max(0, total_employees - present_today),
        },
        "attendance_today": {
            "present_count": present_today,
            "absent_count": max(0, total_employees - present_today),
        },
        "pending_approvals": {
            "leaves": len(leaves),
            "wfh": len(wfhs),
            "regularisations": len(regs),
            "overtime": len(ots),
            "total": len(leaves) + len(wfhs) + len(regs) + len(ots),
        },
        "pending_actions": {
            "leaves_to_review": len(leaves),
            "wfh_to_review": len(wfhs),
            "regularisations_to_review": len(regs),
            "overtime_to_review": len(ots),
            "total_pending": len(leaves) + len(wfhs) + len(regs) + len(ots),
        },
    }


@router.get("/my-summary")
def get_employee_dashboard(
    session: Session = Depends(get_session),
    employee: Employee = Depends(get_current_employee),
    current_user: User = Depends(get_current_user),
):
    today = datetime.now(IST).date()
    sync_employee_attendance_days(session, employee.id)

    attendance = session.exec(
        select(Attendance).where(
            Attendance.employee_id == employee.id,
            Attendance.attendance_date == today,
        )
    ).first()

    pending_statuses = ["pending_manager", "pending_hr", "pending_leadership"]
    my_pending_leaves = session.exec(
        select(func.count(LeaveRequest.id)).where(
            LeaveRequest.employee_id == employee.id,
            LeaveRequest.status.in_(pending_statuses),
        )
    ).one()

    my_pending_wfh = session.exec(
        select(func.count(WFHRequest.id)).where(
            WFHRequest.employee_id == employee.id,
            WFHRequest.status.in_(pending_statuses),
        )
    ).one()

    my_pending_regs = session.exec(
        select(func.count(RegularisationRequest.id)).where(
            RegularisationRequest.employee_id == employee.id,
            RegularisationRequest.status.in_(pending_statuses),
        )
    ).one()

    my_pending_ot = session.exec(
        select(func.count(OvertimeRequest.id)).where(
            OvertimeRequest.employee_id == employee.id,
            OvertimeRequest.status.in_(pending_statuses),
        )
    ).one()

    unread_notifs = session.exec(
        select(func.count(Notification.id)).where(
            Notification.user_id == current_user.id,
            Notification.is_read == False,
        )
    ).one()

    dept = session.get(Department, employee.department_id) if employee.department_id else None
    desig = session.get(Designation, employee.designation_id) if employee.designation_id else None
    mgr = session.get(Employee, employee.manager_id) if employee.manager_id else None
    hr_emp = session.get(Employee, employee.hr_id) if employee.hr_id else None
    shift = session.get(Shift, employee.shift_id) if employee.shift_id else session.exec(select(Shift).where(Shift.code == "GS")).first()

    att_hours = 0.0
    is_late = False
    late_minutes = 0
    late_seconds = 0
    if attendance:
        att_hours = attendance.work_hours or 0.0
        if attendance.check_in and attendance.check_out and att_hours == 0.0:
            p_in = _to_ist(attendance.check_in)
            p_out = _to_ist(attendance.check_out)
            att_hours = round(max(0.0, (p_out - p_in).total_seconds() / 3600.0), 2)
        if attendance.check_in and shift and not attendance.is_regularised:
            eval_res = evaluate_shift_rules(shift, attendance.check_in, attendance.check_out)
            is_late = eval_res["is_late"]
            late_minutes = eval_res["late_minutes"]
            late_seconds = eval_res["late_seconds"]
        else:
            is_late = bool(attendance.is_late)
            late_minutes = attendance.late_minutes or 0
            late_seconds = getattr(attendance, "late_seconds", 0) or (late_minutes * 60 if is_late else 0)

    return {
        "employee_id": employee.id,
        "employee_code": employee.employee_code,
        "employee_name": f"{employee.firstname} {employee.lastname}".strip(),
        "firstname": employee.firstname,
        "lastname": employee.lastname,
        "employee_email": employee.email,
        "office_email": employee.email,
        "personal_email": employee.personal_email,
        "phone": employee.phone,
        "date_of_birth": str(employee.date_of_birth) if employee.date_of_birth else None,
        "joining_date": str(employee.joining_date) if employee.joining_date else None,
        "graduation": employee.graduation,
        "work_mode": normalize_work_mode(getattr(employee, "work_mode", None)),
        "location": getattr(employee, "location", None),
        "father_name": getattr(employee, "father_name", None),
        "mother_name": getattr(employee, "mother_name", None),
        "gender": getattr(employee, "gender", None),
        "permanent_address": getattr(employee, "permanent_address", None),
        "residential_address": getattr(employee, "residential_address", None),
        "emergency_contact_number": getattr(employee, "emergency_contact_number", None),
        "department": dept.name if dept else "Unassigned",
        "designation": desig.title if desig else "Unassigned",
        "manager_id": employee.manager_id,
        "manager_name": f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
        "manager_email": mgr.email if mgr else None,
        "hr_id": employee.hr_id,
        "hr_name": f"{hr_emp.firstname} {hr_emp.lastname}".strip() if hr_emp else None,
        "hr_email": hr_emp.email if hr_emp else None,
        "role": current_user.role,
        "leadership_title": current_user.leadership_title,
        "shift": {
            "id": shift.id,
            "name": shift.name,
            "code": shift.code,
            "start_time": shift.start_time,
            "end_time": shift.end_time,
            "grace_period_mins": shift.grace_period_mins,
            "full_day_hours": shift.full_day_hours,
        } if shift else {"name": "General Shift", "start_time": "09:30", "end_time": "18:30", "full_day_hours": 9.0},
        "today_attendance": {
            "clocked_in": attendance.check_in is not None if attendance else False,
            "check_in": attendance.check_in if attendance else None,
            "check_out": attendance.check_out if attendance else None,
            "work_hours": att_hours,
            "status": "Present" if (attendance and attendance.check_in) else "Absent",
            "is_late": is_late,
            "late_minutes": late_minutes,
            "late_seconds": late_seconds,
            "is_regularised": attendance.is_regularised if attendance else False,
            "remarks": attendance.remarks if attendance else None,
        },
        "pending_requests": {
            "leaves": my_pending_leaves,
            "wfh": my_pending_wfh,
            "regularisations": my_pending_regs,
            "overtime": my_pending_ot,
        },
        "unread_notifications": unread_notifs,
    }


@router.get("/history")
def get_dashboard_history(
    session: Session = Depends(get_session),
    employee: Employee = Depends(get_current_employee),
    current_user: User = Depends(get_current_user),
):
    """Return strictly the signed-in user's own Leave & WFH history for the Home dashboard."""
    emp_map = {employee.id: employee}
    lt_map = {lt.id: lt.name for lt in session.exec(select(LeaveType)).all()}

    def _emp_label(emp_id: int) -> tuple[str, str]:
        emp = emp_map.get(emp_id)
        if not emp:
            return f"Emp {emp_id}", ""
        return f"{emp.firstname} {emp.lastname}".strip(), emp.employee_code or ""

    leave_rows = session.exec(
        select(LeaveRequest)
        .where(LeaveRequest.employee_id == employee.id)
        .order_by(LeaveRequest.applied_at.desc(), LeaveRequest.id.desc())
    ).all()[:30]
    wfh_rows = session.exec(
        select(WFHRequest)
        .where(WFHRequest.employee_id == employee.id)
        .order_by(WFHRequest.applied_at.desc(), WFHRequest.id.desc())
    ).all()[:30]

    mgr = session.get(Employee, employee.manager_id) if employee.manager_id else None
    hr_emp = session.get(Employee, employee.hr_id) if employee.hr_id else None
    mgr_name = f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None
    hr_name = f"{hr_emp.firstname} {hr_emp.lastname}".strip() if hr_emp else None

    leave_history = []
    for l in leave_rows:
        ename, ecode = _emp_label(l.employee_id)
        leave_history.append({
            "id": l.id,
            "employee_id": l.employee_id,
            "employee_name": ename,
            "employee_code": ecode,
            "leave_type": lt_map.get(l.leave_type_id, "Leave"),
            "start_date": str(l.start_date),
            "end_date": str(l.end_date),
            "reason": l.reason,
            "status": l.status,
            "manager_name": mgr_name,
            "hr_name": hr_name,
            "manager_status": l.manager_status,
            "hr_status": l.hr_status,
            "leadership_status": l.leadership_status,
            "applied_at": l.applied_at,
        })

    wfh_history = []
    for w in wfh_rows:
        ename, ecode = _emp_label(w.employee_id)
        wfh_history.append({
            "id": w.id,
            "employee_id": w.employee_id,
            "employee_name": ename,
            "employee_code": ecode,
            "request_type": getattr(w, "request_type", None) or "Work From Home",
            "start_date": str(w.start_date),
            "end_date": str(w.end_date),
            "reason": w.reason,
            "status": w.status,
            "manager_name": mgr_name,
            "hr_name": hr_name,
            "manager_status": w.manager_status,
            "hr_status": w.hr_status,
            "leadership_status": w.leadership_status,
            "applied_at": w.applied_at,
        })

    return {
        "leave_history": leave_history,
        "wfh_history": wfh_history,
    }


def _safe_anniversary_date(year: int, month: int, day: int) -> date:
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, max_day))


def _next_celebration(src_date: date, today: date) -> tuple[date, int, int]:
    candidate = _safe_anniversary_date(today.year, src_date.month, src_date.day)
    if candidate < today:
        candidate = _safe_anniversary_date(today.year + 1, src_date.month, src_date.day)
    days_until = (candidate - today).days
    years = candidate.year - src_date.year
    return candidate, days_until, years


@router.get("/celebrations")
def get_celebrations(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    """Return active employees' Birthdays (from date_of_birth) and Work Anniversaries (from joining_date)."""
    today = datetime.now(IST).date()
    dept_map = {d.id: d.name for d in session.exec(select(Department)).all()}
    emps = session.exec(select(Employee).order_by(Employee.firstname, Employee.lastname)).all()

    birthdays = []
    work_anniversaries = []

    for e in emps:
        if (e.employee_status or "active").lower() != "active":
            continue
        full_name = f"{e.firstname} {e.lastname}".strip()
        dept_name = dept_map.get(e.department_id) if e.department_id else None

        if e.date_of_birth:
            next_bday, days_until, _ = _next_celebration(e.date_of_birth, today)
            if 0 <= days_until <= 15:
                birthdays.append({
                    "employee_id": e.id,
                    "employee_name": full_name,
                    "employee_code": e.employee_code,
                    "department": dept_name,
                    "profile_pic": e.profile_pic,
                    "date_of_birth": str(e.date_of_birth),
                    "celebration_date": str(next_bday),
                    "days_until": days_until,
                    "is_today": days_until == 0,
                })

        if e.joining_date and e.joining_date <= today:
            next_anniv, days_until, years = _next_celebration(e.joining_date, today)
            if years < 1:
                next_anniv = _safe_anniversary_date(today.year + 1, e.joining_date.month, e.joining_date.day)
                days_until = (next_anniv - today).days
                years = next_anniv.year - e.joining_date.year
            if 0 <= days_until <= 15 and years >= 1:
                work_anniversaries.append({
                    "employee_id": e.id,
                    "employee_name": full_name,
                    "employee_code": e.employee_code,
                    "department": dept_name,
                    "profile_pic": e.profile_pic,
                    "joining_date": str(e.joining_date),
                    "celebration_date": str(next_anniv),
                    "years": years,
                    "days_until": days_until,
                    "is_today": days_until == 0,
                })

    birthdays.sort(key=lambda x: (x["days_until"], x["employee_name"].lower()))
    work_anniversaries.sort(key=lambda x: (x["days_until"], -x["years"], x["employee_name"].lower()))

    return {
        "today_date": str(today),
        "birthdays": birthdays,
        "work_anniversaries": work_anniversaries,
    }
