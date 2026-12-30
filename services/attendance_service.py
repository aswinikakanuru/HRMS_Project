import calendar
import csv
import io
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from fastapi import HTTPException, status
from fastapi.responses import Response
from sqlmodel import Session, select

from models.attendance import Attendance
from models.department import Department
from models.designation import Designation
from models.employee import Employee
from models.holiday import Holiday
from models.leave_request import LeaveRequest
from models.leave_type import LeaveType
from models.overtime_request import OvertimeRequest
from models.regularisation_request import RegularisationRequest
from models.shift import Shift
from models.user import User
from models.wfh_request import WFHRequest
from schemas.attendance import (
    AttendanceCalendarDay,
    AttendanceCalendarResponse,
    AttendanceResponse,
    TeamTodayPerson,
    TeamTodaySummaryResponse,
    OvertimeApplyRequest,
    OvertimeResponse,
    OvertimeReviewRequest,
    RegularisationApplyRequest,
    RegularisationResponse,
    RegularisationReviewRequest,
)
from services.approval_service import (
    filter_pending_for_reviewer,
    get_employee_user,
    get_initial_approval_state,
    get_team_teammates,
    get_visible_employee_ids,
    notify_initial_approvers,
    process_tier_review,
)

# Indian Standard Time (IST = UTC+05:30)
IST = timezone(timedelta(hours=5, minutes=30))


def get_now_ist() -> datetime:
    """Returns current datetime in Indian Standard Time (IST)."""
    return datetime.now(IST)


def _to_ist(dt: datetime) -> datetime:
    """Normalize naive or UTC-aware DB datetimes to IST."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=IST)
    return dt.astimezone(IST)


def _parse_hhmm(hhmm: str) -> tuple[int, int]:
    try:
        parts = hhmm.strip().split(":")
        return int(parts[0]), int(parts[1])
    except Exception:
        return 9, 30


def format_duration_hm(hours_float: float) -> str:
    total_mins = max(0, int(round(hours_float * 60)))
    hrs, mins = divmod(total_mins, 60)
    return f"{hrs}h {mins:02d}m"


def format_hms(total_seconds: int) -> str:
    secs = max(0, int(total_seconds))
    hrs, rem = divmod(secs, 3600)
    mins, s = divmod(rem, 60)
    return f"{hrs}h {mins:02d}m {s:02d}s"


def evaluate_shift_rules(
    shift: Optional[Shift],
    check_in: datetime,
    check_out: Optional[datetime] = None,
) -> dict:
    """
    Evaluate Late-In / Early-Out against shift timings (e.g. 09:30 - 18:30),
    calculate elapsed time between Clock-In and Clock-Out, and mark Present.
    """
    grace_mins = shift.grace_period_mins if shift else 0
    full_hours = shift.full_day_hours if shift else 9.0

    start_str = shift.start_time if shift else "09:30"
    end_str = shift.end_time if shift else "18:30"
    sh, sm = _parse_hhmm(start_str)
    eh, em = _parse_hhmm(end_str)

    p_in = _to_ist(check_in)
    shift_start_dt = p_in.replace(hour=sh, minute=sm, second=0, microsecond=0)
    shift_end_dt = p_in.replace(hour=eh, minute=em, second=0, microsecond=0)
    if shift_end_dt <= shift_start_dt:
        shift_end_dt += timedelta(days=1)

    is_late = False
    late_minutes = 0
    late_seconds = 0
    diff_in_secs = int((p_in - shift_start_dt).total_seconds())
    grace_secs = grace_mins * 60
    if diff_in_secs > grace_secs:
        is_late = True
        late_seconds = diff_in_secs
        late_minutes = diff_in_secs // 60

    is_early_out = False
    early_out_minutes = 0
    work_hours = 0.0
    detected_ot_hours = 0.0

    if check_out is not None:
        p_out = _to_ist(check_out)
        work_hours = round(max(0.0, (p_out - p_in).total_seconds() / 3600.0), 2)

        diff_out_mins = int((shift_end_dt - p_out).total_seconds() // 60)
        if diff_out_mins > grace_mins:
            is_early_out = True
            early_out_minutes = diff_out_mins

        if work_hours > full_hours:
            detected_ot_hours = round(work_hours - full_hours, 2)

    return {
        "is_late": is_late,
        "late_minutes": late_minutes,
        "late_seconds": late_seconds,
        "is_early_out": is_early_out,
        "early_out_minutes": early_out_minutes,
        "work_hours": work_hours,
        "detected_ot_hours": detected_ot_hours,
        "status": "Present",
        "deduction_reason": None,
    }


def _get_employee_shift(session: Session, employee_id: int) -> Optional[Shift]:
    emp = session.get(Employee, employee_id)
    if emp and emp.shift_id:
        s = session.get(Shift, emp.shift_id)
        if s:
            return s
    return session.exec(select(Shift).where(Shift.code == "GS")).first()


def _format_attendance(
    session: Session,
    att: Attendance,
    holiday_map: Optional[dict[date, Holiday]] = None,
) -> AttendanceResponse:
    emp = session.get(Employee, att.employee_id)
    dept = session.get(Department, emp.department_id) if emp and emp.department_id else None
    shift = session.get(Shift, att.shift_id) if att.shift_id else _get_employee_shift(session, att.employee_id)
    if holiday_map is None:
        h_row = session.exec(select(Holiday).where(Holiday.holiday_date == att.attendance_date)).first()
    else:
        h_row = holiday_map.get(att.attendance_date)

    is_holiday = h_row is not None
    holiday_name = h_row.name if h_row else None
    is_week_off = att.attendance_date.weekday() in (5, 6)

    if att.check_in:
        display_status = "Present"
    elif is_holiday:
        display_status = "Holiday"
    elif is_week_off:
        display_status = "Week Off"
    elif att.status in ("On Leave", "Leave"):
        display_status = "On Leave"
    elif att.status == "WFH":
        display_status = "WFH"
    else:
        display_status = "Absent"

    calc_hours = att.work_hours or 0.0
    if att.check_in and att.check_out and calc_hours == 0.0:
        p_in = _to_ist(att.check_in)
        p_out = _to_ist(att.check_out)
        calc_hours = round(max(0.0, (p_out - p_in).total_seconds() / 3600.0), 2)

    is_late = bool(att.is_late)
    late_minutes = att.late_minutes or 0
    late_seconds = getattr(att, "late_seconds", 0) or (late_minutes * 60 if is_late else 0)
    if att.check_in and shift and not att.is_regularised:
        eval_res = evaluate_shift_rules(shift, att.check_in, att.check_out)
        is_late = eval_res["is_late"]
        late_minutes = eval_res["late_minutes"]
        late_seconds = eval_res["late_seconds"]

    return AttendanceResponse(
        id=att.id,
        employee_id=att.employee_id,
        employee_name=f"{emp.firstname} {emp.lastname}".strip() if emp else f"Emp {att.employee_id}",
        employee_code=emp.employee_code if emp else None,
        department_name=dept.name if dept else None,
        shift_id=shift.id if shift else None,
        shift_name=shift.name if shift else "General Shift",
        attendance_date=att.attendance_date,
        check_in=att.check_in,
        check_out=att.check_out,
        work_hours=calc_hours,
        status=display_status,
        is_late=is_late,
        late_minutes=late_minutes,
        late_seconds=late_seconds,
        is_early_out=bool(att.is_early_out),
        early_out_minutes=att.early_out_minutes or 0,
        detected_ot_hours=att.detected_ot_hours or 0.0,
        overtime_hours=att.overtime_hours or 0.0,
        ot_approved=bool(att.ot_approved),
        deduction_reason=None,
        is_regularised=bool(att.is_regularised),
        regularisation_remarks=att.regularisation_remarks,
        remarks=att.remarks,
        is_week_off=is_week_off,
        is_holiday=is_holiday,
        holiday_name=holiday_name,
    )


def clock_in(session: Session, employee_id: int) -> dict:
    now_ist = get_now_ist()
    today_ist = now_ist.date()

    attendance = session.exec(
        select(Attendance).where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date == today_ist,
        )
    ).first()

    if attendance and attendance.check_in:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Already clocked in today at {_to_ist(attendance.check_in).strftime('%I:%M:%S %p')} IST",
        )

    shift = _get_employee_shift(session, employee_id)
    rules = evaluate_shift_rules(shift, now_ist, None)
    shift_label = f"{shift.name} ({shift.start_time}-{shift.end_time})" if shift else "09:30-18:30"
    if rules["is_late"]:
        remarks = f"Late login by {format_hms(rules['late_seconds'])} at {now_ist.strftime('%I:%M:%S %p')} IST ({shift_label})"
    else:
        remarks = f"On Time login at {now_ist.strftime('%I:%M:%S %p')} IST ({shift_label})"
    if rules["deduction_reason"]:
        remarks = f"{remarks} | {rules['deduction_reason']}"

    if not attendance:
        attendance = Attendance(
            employee_id=employee_id,
            shift_id=shift.id if shift else None,
            attendance_date=today_ist,
            check_in=now_ist,
            status=rules["status"],
            is_late=rules["is_late"],
            late_minutes=rules["late_minutes"],
            late_seconds=rules["late_seconds"],
            deduction_reason=rules["deduction_reason"],
            remarks=remarks,
        )
        session.add(attendance)
    else:
        attendance.shift_id = shift.id if shift else attendance.shift_id
        attendance.check_in = now_ist
        attendance.status = rules["status"]
        attendance.is_late = rules["is_late"]
        attendance.late_minutes = rules["late_minutes"]
        attendance.late_seconds = rules["late_seconds"]
        attendance.deduction_reason = rules["deduction_reason"]
        attendance.remarks = remarks

    session.commit()
    session.refresh(attendance)
    return {"action": "CLOCK_IN_SUCCESS", "attendance": _format_attendance(session, attendance)}


def clock_out(session: Session, employee_id: int) -> dict:
    now_ist = get_now_ist()
    today_ist = now_ist.date()

    attendance = session.exec(
        select(Attendance).where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date == today_ist,
        )
    ).first()

    if not attendance or not attendance.check_in:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot clock out without clocking in first today.",
        )

    shift = session.get(Shift, attendance.shift_id) if attendance.shift_id else _get_employee_shift(session, employee_id)
    check_in_dt = _to_ist(attendance.check_in)

    rules = evaluate_shift_rules(shift, check_in_dt, now_ist)

    attendance.check_out = now_ist
    attendance.work_hours = rules["work_hours"]
    attendance.is_late = rules["is_late"]
    attendance.late_minutes = rules["late_minutes"]
    attendance.late_seconds = rules["late_seconds"]
    attendance.is_early_out = rules["is_early_out"]
    attendance.early_out_minutes = rules["early_out_minutes"]
    attendance.detected_ot_hours = rules["detected_ot_hours"]
    attendance.status = rules["status"]
    attendance.deduction_reason = rules["deduction_reason"]

    if rules["is_early_out"]:
        logout_info = f"Early logout by {rules['early_out_minutes']}m at {now_ist.strftime('%I:%M %p')} IST"
    else:
        logout_info = f"Shift completed at {now_ist.strftime('%I:%M %p')} IST"

    existing_remarks = attendance.remarks or ""
    attendance.remarks = f"{existing_remarks} | {logout_info} ({rules['work_hours']:.2f}h worked)"
    if rules["deduction_reason"]:
        attendance.remarks += f" | {rules['deduction_reason']}"

    session.add(attendance)
    session.commit()
    session.refresh(attendance)
    return {"action": "CLOCK_OUT_SUCCESS", "attendance": _format_attendance(session, attendance)}


def _collect_employee_leave_wfh_dates(
    session: Session,
    employee_id: int,
    range_start: date,
    range_end: date,
) -> tuple[set[date], set[date]]:
    leave_dates: set[date] = set()
    wfh_dates: set[date] = set()

    approved_leaves = session.exec(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.status == "approved",
            LeaveRequest.end_date >= range_start,
            LeaveRequest.start_date <= range_end,
        )
    ).all()
    for lr in approved_leaves:
        cur = max(lr.start_date, range_start)
        end = min(lr.end_date, range_end)
        while cur <= end:
            leave_dates.add(cur)
            cur += timedelta(days=1)

    approved_wfhs = session.exec(
        select(WFHRequest).where(
            WFHRequest.employee_id == employee_id,
            WFHRequest.status == "approved",
            WFHRequest.end_date >= range_start,
            WFHRequest.start_date <= range_end,
        )
    ).all()
    for wr in approved_wfhs:
        cur = max(wr.start_date, range_start)
        end = min(wr.end_date, range_end)
        while cur <= end:
            wfh_dates.add(cur)
            cur += timedelta(days=1)

    return leave_dates, wfh_dates


def _compute_day_non_clock_status(
    d: date,
    holiday_map: dict[date, Holiday],
    leave_dates: set[date],
    wfh_dates: set[date],
) -> tuple[str, str]:
    if d in holiday_map:
        return "Holiday", f"Holiday: {holiday_map[d].name}"
    if d.weekday() in (5, 6):
        return "Week Off", "Weekly Off"
    if d in leave_dates:
        return "On Leave", "Approved Leave"
    if d in wfh_dates:
        return "WFH", "Approved Work From Home"
    return "Absent", "Not clocked in"


def sync_employee_attendance_days(
    session: Session,
    employee_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> dict[date, Holiday]:
    """
    Automatically ensure every calendar day up to today (IST) has an attendance row
    marking Holiday, Week Off, On Leave, WFH, or Absent if the employee has not clocked in.
    Runs automatically as dates advance without overwriting any existing clock-in record.
    """
    today_ist = get_now_ist().date()
    emp = session.get(Employee, employee_id)
    holiday_map = {h.holiday_date: h for h in session.exec(select(Holiday)).all()}
    if not emp:
        return holiday_map

    default_start = date(today_ist.year, today_ist.month, 1)
    effective_start = start_date or max(emp.joining_date, default_start)
    if effective_start < emp.joining_date:
        effective_start = emp.joining_date
    effective_end = min(end_date or today_ist, today_ist)
    if effective_start > effective_end:
        if end_date is None and start_date is None:
            effective_start = today_ist
            effective_end = today_ist
        else:
            return holiday_map

    shift = _get_employee_shift(session, employee_id)
    leave_dates, wfh_dates = _collect_employee_leave_wfh_dates(session, employee_id, effective_start, effective_end)
    existing_rows = {
        r.attendance_date: r
        for r in session.exec(
            select(Attendance).where(
                Attendance.employee_id == employee_id,
                Attendance.attendance_date >= effective_start,
                Attendance.attendance_date <= effective_end,
            )
        ).all()
    }

    changed = False
    cur = effective_start
    while cur <= effective_end:
        auto_status, auto_remarks = _compute_day_non_clock_status(cur, holiday_map, leave_dates, wfh_dates)
        row = existing_rows.get(cur)
        if not row:
            session.add(
                Attendance(
                    employee_id=employee_id,
                    shift_id=shift.id if shift else None,
                    attendance_date=cur,
                    status=auto_status,
                    remarks=auto_remarks,
                )
            )
            changed = True
        elif row.check_in is None and (row.status != auto_status or row.remarks != auto_remarks):
            row.status = auto_status
            row.remarks = auto_remarks
            session.add(row)
            changed = True
        cur += timedelta(days=1)

    if changed:
        session.commit()
    return holiday_map


def sync_all_active_employees_today(session: Session) -> None:
    """Called on server startup to materialize today's attendance state (Holiday/Week Off/Absent) automatically."""
    today_ist = get_now_ist().date()
    emps = session.exec(select(Employee).where(Employee.employee_status == "active")).all()
    for emp in emps:
        sync_employee_attendance_days(
            session,
            emp.id,
            start_date=max(emp.joining_date, date(today_ist.year, today_ist.month, 1)),
            end_date=today_ist,
        )


def get_today_attendance(session: Session, employee_id: int) -> AttendanceResponse:
    holiday_map = sync_employee_attendance_days(session, employee_id)
    today_ist = get_now_ist().date()
    attendance = session.exec(
        select(Attendance).where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date == today_ist,
        )
    ).first()
    if not attendance:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not clocked in today")
    return _format_attendance(session, attendance, holiday_map=holiday_map)


def get_my_attendance_history(session: Session, employee_id: int) -> list[AttendanceResponse]:
    today_ist = get_now_ist().date()
    holiday_map = sync_employee_attendance_days(session, employee_id)
    records = session.exec(
        select(Attendance)
        .where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date <= today_ist,
        )
        .order_by(Attendance.attendance_date.desc())
    ).all()
    return [_format_attendance(session, r, holiday_map=holiday_map) for r in records]


def get_my_attendance_logs(
    session: Session,
    employee_id: int,
    year: Optional[int] = None,
    month: Optional[int] = None,
    days: Optional[int] = None,
) -> list[AttendanceResponse]:
    today_ist = get_now_ist().date()
    if days is not None and year is None and month is None:
        range_end = today_ist
        range_start = today_ist - timedelta(days=days - 1)
        holiday_map = sync_employee_attendance_days(session, employee_id, start_date=range_start, end_date=range_end)
        records = session.exec(
            select(Attendance)
            .where(
                Attendance.employee_id == employee_id,
                Attendance.attendance_date >= range_start,
                Attendance.attendance_date <= range_end,
            )
            .order_by(Attendance.attendance_date.desc())
        ).all()
        return [_format_attendance(session, r, holiday_map=holiday_map) for r in records]

    target_year = year or today_ist.year
    target_month = month or today_ist.month
    if target_month < 1 or target_month > 12:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Month must be between 1 and 12")

    month_start = date(target_year, target_month, 1)
    month_end = date(target_year, target_month, calendar.monthrange(target_year, target_month)[1])
    range_end = min(month_end, today_ist)
    if month_start > today_ist:
        return []

    holiday_map = sync_employee_attendance_days(session, employee_id, start_date=month_start, end_date=range_end)
    records = session.exec(
        select(Attendance)
        .where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date >= month_start,
            Attendance.attendance_date <= range_end,
        )
        .order_by(Attendance.attendance_date.desc())
    ).all()
    return [_format_attendance(session, r, holiday_map=holiday_map) for r in records]


def get_my_attendance_calendar(
    session: Session,
    employee_id: int,
    year: Optional[int] = None,
    month: Optional[int] = None,
) -> AttendanceCalendarResponse:
    today_ist = get_now_ist().date()
    target_year = year or today_ist.year
    target_month = month or today_ist.month
    if target_month < 1 or target_month > 12:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Month must be between 1 and 12")

    month_start = date(target_year, target_month, 1)
    days_in_month = calendar.monthrange(target_year, target_month)[1]
    month_end = date(target_year, target_month, days_in_month)

    sync_end = min(month_end, today_ist)
    holiday_map = (
        sync_employee_attendance_days(session, employee_id, start_date=month_start, end_date=sync_end)
        if month_start <= sync_end
        else {h.holiday_date: h for h in session.exec(select(Holiday)).all()}
    )

    emp = session.get(Employee, employee_id)
    shift = _get_employee_shift(session, employee_id)
    start_str = shift.start_time if shift else "09:30"
    end_str = shift.end_time if shift else "18:30"
    full_hours = shift.full_day_hours if shift else 9.0
    shift_timing = f"{start_str} - {end_str}"

    leave_dates, wfh_dates = _collect_employee_leave_wfh_dates(session, employee_id, month_start, month_end)
    att_rows = {
        r.attendance_date: r
        for r in session.exec(
            select(Attendance).where(
                Attendance.employee_id == employee_id,
                Attendance.attendance_date >= month_start,
                Attendance.attendance_date <= month_end,
            )
        ).all()
    }

    cal_days: list[AttendanceCalendarDay] = []
    cur = month_start
    while cur <= month_end:
        is_future = cur > today_ist
        is_today = cur == today_ist
        is_week_off = cur.weekday() in (5, 6)
        h_row = holiday_map.get(cur)
        is_holiday = h_row is not None
        holiday_name = h_row.name if h_row else None
        att = att_rows.get(cur)

        if att and att.check_in:
            formatted = _format_attendance(session, att, holiday_map=holiday_map)
            cal_days.append(
                AttendanceCalendarDay(
                    date=cur,
                    day_name=cur.strftime("%a"),
                    is_today=is_today,
                    is_future=is_future,
                    is_week_off=is_week_off,
                    is_holiday=is_holiday,
                    holiday_name=holiday_name,
                    status=formatted.status,
                    shift_timing=shift_timing,
                    check_in=formatted.check_in,
                    check_out=formatted.check_out,
                    work_hours=formatted.work_hours,
                    is_late=formatted.is_late,
                    late_minutes=formatted.late_minutes,
                    late_seconds=formatted.late_seconds,
                    remarks=formatted.remarks,
                )
            )
        else:
            if is_holiday:
                st = "Holiday"
                rem = f"Holiday: {holiday_name}"
            elif is_week_off:
                st = "Week Off"
                rem = "Weekly Off"
            elif cur in leave_dates:
                st = "On Leave"
                rem = "Approved Leave"
            elif cur in wfh_dates:
                st = "WFH"
                rem = "Work From Home"
            elif emp and cur < emp.joining_date:
                st = "Upcoming" if is_future else "Before Joining"
                rem = None
            elif is_future:
                st = "Scheduled"
                rem = None
            else:
                st = "Absent"
                rem = "Not clocked in"

            cal_days.append(
                AttendanceCalendarDay(
                    date=cur,
                    day_name=cur.strftime("%a"),
                    is_today=is_today,
                    is_future=is_future,
                    is_week_off=is_week_off,
                    is_holiday=is_holiday,
                    holiday_name=holiday_name,
                    status=st,
                    shift_timing=shift_timing,
                    remarks=rem,
                )
            )
        cur += timedelta(days=1)

    return AttendanceCalendarResponse(
        year=target_year,
        month=target_month,
        month_label=month_start.strftime("%b %Y"),
        shift_name=shift.name if shift else "General Shift",
        shift_start_time=start_str,
        shift_end_time=end_str,
        full_day_hours=full_hours,
        days=cal_days,
    )


def get_team_attendance(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
    q: Optional[str] = None,
    department_id: Optional[int] = None,
    manager_id: Optional[int] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    days: Optional[int] = None,
) -> list[AttendanceResponse]:
    if current_user.role != "HR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only HR can access team attendance.",
        )

    today_ist = get_now_ist().date()
    if days is not None and year is None and month is None:
        range_end = today_ist
        range_start = today_ist - timedelta(days=days - 1)
    elif year is not None or month is not None:
        target_year = year or today_ist.year
        target_month = month or today_ist.month
        if target_month < 1 or target_month > 12:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Month must be between 1 and 12")
        month_start = date(target_year, target_month, 1)
        month_end = date(target_year, target_month, calendar.monthrange(target_year, target_month)[1])
        if month_start > today_ist:
            return []
        range_start = month_start
        range_end = min(month_end, today_ist)
    else:
        range_end = today_ist
        range_start = today_ist - timedelta(days=29)

    emp_query = select(Employee).where(Employee.employee_status == "active").order_by(Employee.firstname, Employee.lastname)
    if department_id:
        emp_query = emp_query.where(Employee.department_id == department_id)
    if manager_id:
        emp_query = emp_query.where(Employee.manager_id == manager_id)

    emps = session.exec(emp_query).all()
    if q:
        term = q.strip().lower()
        emps = [
            e for e in emps
            if term in f"{e.firstname} {e.lastname}".lower()
            or term in e.employee_code.lower()
            or term in e.email.lower()
        ]
    emp_ids = [e.id for e in emps]
    if not emp_ids:
        return []

    holiday_map = {h.holiday_date: h for h in session.exec(select(Holiday)).all()}
    for e in emps:
        sync_employee_attendance_days(session, e.id, start_date=range_start, end_date=range_end)

    records = session.exec(
        select(Attendance)
        .where(
            Attendance.employee_id.in_(emp_ids),
            Attendance.attendance_date >= range_start,
            Attendance.attendance_date <= range_end,
        )
        .order_by(Attendance.attendance_date.desc(), Attendance.employee_id.asc(), Attendance.id.desc())
    ).all()
    return [_format_attendance(session, r, holiday_map=holiday_map) for r in records[:2000]]


def get_team_attendance_bounds(session: Session) -> dict:
    today_ist = get_now_ist().date()
    active_emps = session.exec(
        select(Employee.joining_date).where(Employee.employee_status == "active")
    ).all()
    valid_dates = [d for d in active_emps if d is not None]
    earliest = min(valid_dates) if valid_dates else today_ist
    if earliest > today_ist:
        earliest = today_ist
    return {
        "earliest_joining_date": str(earliest),
        "today_date": str(today_ist),
    }


def get_team_today_summary(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
) -> TeamTodaySummaryResponse:
    """Return Employees On Time today, Late Arrivals today, and Not in yet today scoped to the viewer's team."""
    today_ist = get_now_ist().date()
    visible_ids = get_visible_employee_ids(session, current_user, current_emp)

    emp_query = select(Employee).where(Employee.employee_status == "active").order_by(Employee.firstname, Employee.lastname)
    if visible_ids is not None:
        if not visible_ids:
            return TeamTodaySummaryResponse(
                today_date=today_ist,
                on_time_count=0,
                late_arrivals_count=0,
                not_in_yet_count=0,
                on_leave_count=0,
                employees_on_time=[],
                late_arrivals=[],
                not_in_yet=[],
                on_leave_today=[],
            )
        emp_query = emp_query.where(Employee.id.in_(visible_ids))

    emps = session.exec(emp_query).all()
    emp_ids = [e.id for e in emps]
    if not emp_ids:
        return TeamTodaySummaryResponse(
            today_date=today_ist,
            on_time_count=0,
            late_arrivals_count=0,
            not_in_yet_count=0,
            on_leave_count=0,
            employees_on_time=[],
            late_arrivals=[],
            not_in_yet=[],
            on_leave_today=[],
        )

    dept_map = {d.id: d.name for d in session.exec(select(Department)).all()}
    desig_map = {d.id: d.title for d in session.exec(select(Designation)).all()}
    shift_map = {s.id: s for s in session.exec(select(Shift)).all()}
    leave_type_map = {lt.id: lt.name for lt in session.exec(select(LeaveType)).all()}
    gs_shift = session.exec(select(Shift).where(Shift.code == "GS")).first()

    att_today_map = {
        r.employee_id: r
        for r in session.exec(
            select(Attendance).where(
                Attendance.employee_id.in_(emp_ids),
                Attendance.attendance_date == today_ist,
            )
        ).all()
    }
    on_leave_map: dict[int, LeaveRequest] = {}
    for lr in session.exec(
        select(LeaveRequest).where(
            LeaveRequest.employee_id.in_(emp_ids),
            LeaveRequest.status == "approved",
            LeaveRequest.start_date <= today_ist,
            LeaveRequest.end_date >= today_ist,
        )
    ).all():
        on_leave_map.setdefault(lr.employee_id, lr)
    on_leave_ids = set(on_leave_map.keys())
    my_team_ids = {t.id for t in get_team_teammates(session, current_emp)} if current_emp else set()

    on_time: list[TeamTodayPerson] = []
    late_arrivals: list[TeamTodayPerson] = []
    not_in_yet: list[TeamTodayPerson] = []
    on_leave_today: list[TeamTodayPerson] = []

    for emp in emps:
        att = att_today_map.get(emp.id)
        full_name = f"{emp.firstname} {emp.lastname}".strip()
        dept_name = dept_map.get(emp.department_id) if emp.department_id else None
        desig_title = desig_map.get(emp.designation_id) if emp.designation_id else None
        is_teammate = (emp.id in my_team_ids) if current_emp else False

        if emp.id in on_leave_ids:
            lr = on_leave_map[emp.id]
            on_leave_today.append(
                TeamTodayPerson(
                    id=emp.id,
                    employee_code=emp.employee_code,
                    name=full_name,
                    email=emp.email,
                    department_name=dept_name,
                    designation_title=desig_title,
                    profile_pic=emp.profile_pic,
                    leave_start_date=lr.start_date,
                    leave_end_date=lr.end_date,
                    leave_type_name=leave_type_map.get(lr.leave_type_id, "Leave"),
                    is_my_team=is_teammate,
                )
            )

        if att and att.check_in is not None:
            shift = shift_map.get(att.shift_id) if att.shift_id else (shift_map.get(emp.shift_id) if emp.shift_id else gs_shift)
            is_late = bool(att.is_late)
            late_minutes = att.late_minutes or 0
            late_seconds = getattr(att, "late_seconds", 0) or (late_minutes * 60 if is_late else 0)
            if shift and not att.is_regularised:
                eval_res = evaluate_shift_rules(shift, att.check_in, att.check_out)
                is_late = eval_res["is_late"]
                late_minutes = eval_res["late_minutes"]
                late_seconds = eval_res["late_seconds"]

            person = TeamTodayPerson(
                id=emp.id,
                employee_code=emp.employee_code,
                name=full_name,
                email=emp.email,
                department_name=dept_name,
                designation_title=desig_title,
                profile_pic=emp.profile_pic,
                check_in=att.check_in,
                is_late=is_late,
                late_minutes=late_minutes,
                late_seconds=late_seconds,
                is_my_team=is_teammate,
            )
            if is_late and (late_seconds > 0 or late_minutes > 0):
                late_arrivals.append(person)
            else:
                on_time.append(person)
        elif emp.id not in on_leave_ids:
            not_in_yet.append(
                TeamTodayPerson(
                    id=emp.id,
                    employee_code=emp.employee_code,
                    name=full_name,
                    email=emp.email,
                    department_name=dept_name,
                    designation_title=desig_title,
                    profile_pic=emp.profile_pic,
                    is_my_team=is_teammate,
                )
            )

    return TeamTodaySummaryResponse(
        today_date=today_ist,
        on_time_count=len(on_time),
        late_arrivals_count=len(late_arrivals),
        not_in_yet_count=len(not_in_yet),
        on_leave_count=len(on_leave_today),
        employees_on_time=on_time,
        late_arrivals=late_arrivals,
        not_in_yet=not_in_yet,
        on_leave_today=on_leave_today,
    )


def export_attendance_csv(session: Session) -> Response:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Record ID", "Employee ID", "Date (IST)", "Check In (IST)", "Check Out (IST)",
        "Work Hours", "Status", "Late (mins)", "Early Out (mins)", "Approved OT", "Regularised", "Remarks"
    ])

    records = session.exec(select(Attendance).order_by(Attendance.attendance_date.desc())).all()
    for r in records:
        writer.writerow([
            r.id,
            r.employee_id,
            r.attendance_date,
            _to_ist(r.check_in).strftime("%Y-%m-%d %I:%M:%S %p") if r.check_in else "",
            _to_ist(r.check_out).strftime("%Y-%m-%d %I:%M:%S %p") if r.check_out else "",
            r.work_hours or 0.0,
            r.status,
            r.late_minutes or 0,
            r.early_out_minutes or 0,
            r.overtime_hours or 0.0,
            "Yes" if r.is_regularised else "No",
            r.remarks or "",
        ])

    output.seek(0)
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=attendance_report.csv"},
    )


# ---------------- REGULARISATION REQUESTS ---------------- #

def _format_regularisation(session: Session, r: RegularisationRequest) -> RegularisationResponse:
    emp = session.get(Employee, r.employee_id)
    user = get_employee_user(session, emp)
    dept = session.get(Department, emp.department_id) if emp and emp.department_id else None
    return RegularisationResponse(
        id=r.id,
        employee_id=r.employee_id,
        employee_name=f"{emp.firstname} {emp.lastname}".strip() if emp else f"Emp {r.employee_id}",
        employee_code=emp.employee_code if emp else None,
        employee_role=user.role if user else "Employee",
        department_name=dept.name if dept else None,
        attendance_date=r.attendance_date,
        requested_check_in=r.requested_check_in,
        requested_check_out=r.requested_check_out,
        reason=r.reason,
        status=r.status,
        manager_status=r.manager_status,
        manager_comments=r.manager_comments,
        hr_status=r.hr_status,
        hr_comments=r.hr_comments,
        leadership_status=r.leadership_status,
        leadership_comments=r.leadership_comments,
        applied_at=r.applied_at,
    )


def apply_regularisation(
    session: Session,
    employee: Employee,
    data: RegularisationApplyRequest,
) -> RegularisationResponse:
    if data.requested_check_in >= data.requested_check_out:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Requested check-in time must be earlier than check-out time.",
        )

    req_user = get_employee_user(session, employee)
    init_state = get_initial_approval_state(session, req_user, employee)

    reg = RegularisationRequest(
        employee_id=employee.id,
        attendance_date=data.attendance_date,
        requested_check_in=data.requested_check_in,
        requested_check_out=data.requested_check_out,
        reason=data.reason,
        status=init_state["status"],
        manager_status=init_state["manager_status"],
        hr_status=init_state["hr_status"],
        leadership_status=init_state["leadership_status"],
    )
    session.add(reg)
    session.commit()
    session.refresh(reg)

    if init_state["status"] == "approved":
        _apply_approved_regularisation(session, reg)
    else:
        notify_initial_approvers(
            session,
            req_user,
            employee,
            init_state["status"],
            "New Attendance Regularisation",
            f"{employee.firstname} {employee.lastname} requested regularisation for {data.attendance_date}. Reason: {data.reason}",
        )

    return _format_regularisation(session, reg)


def _apply_approved_regularisation(session: Session, reg: RegularisationRequest) -> None:
    shift = _get_employee_shift(session, reg.employee_id)
    rules = evaluate_shift_rules(shift, reg.requested_check_in, reg.requested_check_out)
    new_status = "Present"

    att = session.exec(
        select(Attendance).where(
            Attendance.employee_id == reg.employee_id,
            Attendance.attendance_date == reg.attendance_date,
        )
    ).first()
    if not att:
        att = Attendance(
            employee_id=reg.employee_id,
            shift_id=shift.id if shift else None,
            attendance_date=reg.attendance_date,
            check_in=reg.requested_check_in,
            check_out=reg.requested_check_out,
            work_hours=rules["work_hours"],
            status=new_status,
            is_late=False,
            late_minutes=0,
            is_early_out=False,
            early_out_minutes=0,
            detected_ot_hours=rules["detected_ot_hours"],
            deduction_reason=None if new_status != "Half Day" else rules["deduction_reason"],
            is_regularised=True,
            regularisation_remarks=f"Regularised: {reg.reason}",
            remarks=f"Regularised ({rules['work_hours']:.2f}h): {reg.reason}",
        )
        session.add(att)
    else:
        att.shift_id = att.shift_id or (shift.id if shift else None)
        att.check_in = reg.requested_check_in
        att.check_out = reg.requested_check_out
        att.work_hours = rules["work_hours"]
        att.status = new_status
        att.is_late = False
        att.late_minutes = 0
        att.is_early_out = False
        att.early_out_minutes = 0
        att.detected_ot_hours = rules["detected_ot_hours"]
        att.deduction_reason = None if new_status != "Half Day" else rules["deduction_reason"]
        att.is_regularised = True
        att.regularisation_remarks = f"Regularised: {reg.reason}"
        att.remarks = f"Regularised ({rules['work_hours']:.2f}h): {reg.reason}"
        session.add(att)
    session.commit()


def get_my_regularisations(session: Session, employee_id: int) -> list[RegularisationResponse]:
    rows = session.exec(
        select(RegularisationRequest)
        .where(RegularisationRequest.employee_id == employee_id)
        .order_by(RegularisationRequest.applied_at.desc())
    ).all()
    return [_format_regularisation(session, r) for r in rows]


def get_pending_regularisations(
    session: Session,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> list[RegularisationResponse]:
    rows = session.exec(
        select(RegularisationRequest).where(
            RegularisationRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"])
        )
    ).all()
    filtered = filter_pending_for_reviewer(session, rows, reviewer_user, reviewer_emp)
    return [_format_regularisation(session, r) for r in filtered]


def review_regularisation(
    session: Session,
    req_id: int,
    review_data: RegularisationReviewRequest,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> RegularisationResponse:
    reg = session.get(RegularisationRequest, req_id)
    if not reg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regularisation request not found")

    req_emp = session.get(Employee, reg.employee_id)
    new_status, _ = process_tier_review(
        session=session,
        req_obj=reg,
        requester_emp=req_emp,
        reviewer_user=reviewer_user,
        reviewer_emp=reviewer_emp,
        raw_action=review_data.action,
        comments=review_data.comments,
        request_label="Attendance Regularisation",
    )
    session.add(reg)
    session.commit()
    session.refresh(reg)

    if new_status == "approved":
        _apply_approved_regularisation(session, reg)

    return _format_regularisation(session, reg)


# ---------------- OVERTIME (OT) REQUESTS ---------------- #

def _format_overtime(session: Session, r: OvertimeRequest) -> OvertimeResponse:
    emp = session.get(Employee, r.employee_id)
    user = get_employee_user(session, emp)
    dept = session.get(Department, emp.department_id) if emp and emp.department_id else None
    return OvertimeResponse(
        id=r.id,
        employee_id=r.employee_id,
        employee_name=f"{emp.firstname} {emp.lastname}".strip() if emp else f"Emp {r.employee_id}",
        employee_code=emp.employee_code if emp else None,
        employee_role=user.role if user else "Employee",
        department_name=dept.name if dept else None,
        ot_date=r.ot_date,
        ot_hours=r.ot_hours,
        reason=r.reason,
        status=r.status,
        manager_status=r.manager_status,
        manager_comments=r.manager_comments,
        hr_status=r.hr_status,
        hr_comments=r.hr_comments,
        leadership_status=r.leadership_status,
        leadership_comments=r.leadership_comments,
        applied_at=r.applied_at,
    )


def apply_overtime(
    session: Session,
    employee: Employee,
    data: OvertimeApplyRequest,
) -> OvertimeResponse:
    if data.ot_hours <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Overtime hours must be greater than 0.",
        )

    req_user = get_employee_user(session, employee)
    init_state = get_initial_approval_state(session, req_user, employee)

    ot_req = OvertimeRequest(
        employee_id=employee.id,
        ot_date=data.ot_date,
        ot_hours=round(data.ot_hours, 2),
        reason=data.reason,
        status=init_state["status"],
        manager_status=init_state["manager_status"],
        hr_status=init_state["hr_status"],
        leadership_status=init_state["leadership_status"],
    )
    session.add(ot_req)
    session.commit()
    session.refresh(ot_req)

    if init_state["status"] == "approved":
        _apply_approved_overtime(session, ot_req)
    else:
        notify_initial_approvers(
            session,
            req_user,
            employee,
            init_state["status"],
            "New Overtime Claim",
            f"{employee.firstname} {employee.lastname} claimed {data.ot_hours}h OT on {data.ot_date}. Reason: {data.reason}",
        )

    return _format_overtime(session, ot_req)


def _apply_approved_overtime(session: Session, ot_req: OvertimeRequest) -> None:
    shift = _get_employee_shift(session, ot_req.employee_id)
    att = session.exec(
        select(Attendance).where(
            Attendance.employee_id == ot_req.employee_id,
            Attendance.attendance_date == ot_req.ot_date,
        )
    ).first()
    if not att:
        att = Attendance(
            employee_id=ot_req.employee_id,
            shift_id=shift.id if shift else None,
            attendance_date=ot_req.ot_date,
            status="On Time",
            work_hours=0.0,
            overtime_hours=round(ot_req.ot_hours, 2),
            ot_approved=True,
            remarks=f"Approved OT ({ot_req.ot_hours}h): {ot_req.reason}",
        )
        session.add(att)
    else:
        att.overtime_hours = round((att.overtime_hours or 0.0) + ot_req.ot_hours, 2)
        att.ot_approved = True
        session.add(att)
    session.commit()


def get_my_overtime(session: Session, employee_id: int) -> list[OvertimeResponse]:
    rows = session.exec(
        select(OvertimeRequest)
        .where(OvertimeRequest.employee_id == employee_id)
        .order_by(OvertimeRequest.applied_at.desc())
    ).all()
    return [_format_overtime(session, r) for r in rows]


def get_pending_overtime(
    session: Session,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> list[OvertimeResponse]:
    rows = session.exec(
        select(OvertimeRequest).where(
            OvertimeRequest.status.in_(["pending_manager", "pending_hr", "pending_leadership"])
        )
    ).all()
    filtered = filter_pending_for_reviewer(session, rows, reviewer_user, reviewer_emp)
    return [_format_overtime(session, r) for r in filtered]


def review_overtime(
    session: Session,
    req_id: int,
    review_data: OvertimeReviewRequest,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> OvertimeResponse:
    ot_req = session.get(OvertimeRequest, req_id)
    if not ot_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Overtime request not found")

    req_emp = session.get(Employee, ot_req.employee_id)
    new_status, _ = process_tier_review(
        session=session,
        req_obj=ot_req,
        requester_emp=req_emp,
        reviewer_user=reviewer_user,
        reviewer_emp=reviewer_emp,
        raw_action=review_data.action,
        comments=review_data.comments,
        request_label="Overtime Claim",
    )
    session.add(ot_req)
    session.commit()
    session.refresh(ot_req)

    if new_status == "approved":
        _apply_approved_overtime(session, ot_req)

    return _format_overtime(session, ot_req)
