import os
import uuid
from typing import Optional
from fastapi import HTTPException, status
from sqlmodel import Session, select

from models.department import Department
from models.designation import Designation
from models.employee import Employee
from models.shift import Shift
from models.user import User
from schemas.employee import (
    EmployeeCreate,
    EmployeeDirectoryItem,
    EmployeeHRAssignment,
    EmployeeResponse,
    EmployeeUpdate,
)
from services.approval_service import get_visible_employee_ids

AVATAR_UPLOAD_DIR = os.path.join("frontend", "uploads", "avatars")
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}
MAX_AVATAR_BYTES = 5 * 1024 * 1024


def format_employee(session: Session, emp: Employee) -> EmployeeResponse:
    dept = session.get(Department, emp.department_id) if emp.department_id else None
    desig = session.get(Designation, emp.designation_id) if emp.designation_id else None
    mgr = session.get(Employee, emp.manager_id) if emp.manager_id else None
    shift = session.get(Shift, emp.shift_id) if emp.shift_id else None
    user = session.get(User, emp.user_id) if emp.user_id else None

    return EmployeeResponse(
        id=emp.id,
        employee_code=emp.employee_code,
        user_id=emp.user_id,
        firstname=emp.firstname,
        lastname=emp.lastname,
        email=emp.email,
        phone=emp.phone,
        date_of_birth=emp.date_of_birth,
        joining_date=emp.joining_date,
        department_id=emp.department_id,
        designation_id=emp.designation_id,
        manager_id=emp.manager_id,
        shift_id=emp.shift_id,
        department_name=dept.name if dept else None,
        designation_title=desig.title if desig else None,
        manager_name=f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
        manager_email=mgr.email if mgr else None,
        shift_name=shift.name if shift else "General Shift",
        role=user.role if user else "Employee",
        leadership_title=user.leadership_title if user else None,
        must_change_password=bool(user.must_change_password) if user else False,
        profile_pic=emp.profile_pic,
        employee_status=emp.employee_status,
    )


def create_employee(session: Session, emp_data: EmployeeCreate) -> EmployeeResponse:
    from services.auth_service import hash_password

    if (
        emp_data.role is not None
        or emp_data.leadership_title is not None
        or emp_data.designation_id is not None
        or emp_data.department_id is not None
        or emp_data.manager_id is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin can only create employees with email and one-time password. Only HR can assign role, designation, and reporting manager.",
        )

    clean_email = emp_data.email.strip().lower()
    clean_code = emp_data.employee_code.strip().upper()
    if session.exec(select(Employee).where(Employee.employee_code == clean_code)).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Employee code already in use")

    if session.exec(select(Employee).where(Employee.email == clean_email)).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Employee email already in use")

    if session.exec(select(User).where(User.email == clean_email)).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A user account with this email already exists")

    new_user = User(
        name=f"{emp_data.firstname.strip()} {emp_data.lastname.strip()}".strip(),
        email=clean_email,
        hashed_password=hash_password(emp_data.password),
        role="Employee",
        leadership_title=None,
        must_change_password=True,
        is_active=True,
    )
    session.add(new_user)
    session.commit()
    session.refresh(new_user)

    shift_id = emp_data.shift_id
    if not shift_id:
        gs = session.exec(select(Shift).where(Shift.code == "GS")).first()
        if gs:
            shift_id = gs.id

    new_emp = Employee(
        employee_code=clean_code,
        user_id=new_user.id,
        firstname=emp_data.firstname.strip(),
        lastname=emp_data.lastname.strip(),
        email=clean_email,
        phone=emp_data.phone,
        date_of_birth=emp_data.date_of_birth,
        joining_date=emp_data.joining_date,
        department_id=None,
        designation_id=None,
        manager_id=None,
        shift_id=shift_id,
        employee_status=emp_data.employee_status,
    )
    session.add(new_emp)
    session.commit()
    session.refresh(new_emp)
    return format_employee(session, new_emp)


def get_scoped_employees(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
    q: Optional[str] = None,
    department_id: Optional[int] = None,
    manager_id: Optional[int] = None,
    scope: str = "auto",
) -> list[EmployeeResponse]:
    """
    List & search employees strictly scoped to assigned hierarchy:
    - Manager: Only assigned direct reports (+ self)
    - Employee: Only teammates under same manager (+ self)
    - Director (non-CEO Leadership): Direct reports + indirect reports + department
    - CEO / HR / Admin: All departments & managers (or 'assigned' for direct reports)
    """
    visible_ids = get_visible_employee_ids(session, current_user, current_emp)

    query = select(Employee)
    if visible_ids is not None:
        if not visible_ids:
            return []
        query = query.where(Employee.id.in_(visible_ids))
    elif scope == "assigned" and current_emp:
        query = query.where((Employee.manager_id == current_emp.id) | (Employee.id == current_emp.id))

    if department_id:
        query = query.where(Employee.department_id == department_id)
    if manager_id:
        query = query.where(Employee.manager_id == manager_id)

    emps = session.exec(query.order_by(Employee.firstname, Employee.lastname)).all()
    formatted = [format_employee(session, e) for e in emps]

    if q:
        term = q.strip().lower()
        formatted = [
            item for item in formatted
            if term in f"{item.firstname} {item.lastname}".lower()
            or term in (item.employee_code or "").lower()
            or term in (item.email or "").lower()
            or term in (item.department_name or "").lower()
            or term in (item.designation_title or "").lower()
            or term in (item.manager_name or "").lower()
            or term in (item.role or "").lower()
        ]

    return formatted


def get_all_employees(session: Session) -> list[EmployeeResponse]:
    emps = session.exec(select(Employee)).all()
    return [format_employee(session, e) for e in emps]


def get_employee_by_id(session: Session, employee_id: int) -> EmployeeResponse:
    emp = session.get(Employee, employee_id)
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")
    return format_employee(session, emp)


def get_employee_by_user_id(session: Session, user_id: int) -> Employee:
    emp = session.exec(select(Employee).where(Employee.user_id == user_id)).first()
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No employee profile linked to this user account")
    return emp


ALLOWED_ROLES = {"Employee", "Manager", "HR", "Admin", "Leadership"}
HR_ASSIGNMENT_FIELDS = {"role", "leadership_title", "department_id", "designation_id", "manager_id"}


def assign_employee_by_hr(session: Session, employee_id: int, assign_data: EmployeeHRAssignment) -> EmployeeResponse:
    """HR-only assignment of role, leadership title, department, designation, and reporting manager."""
    emp = session.get(Employee, employee_id)
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    fields_set = set(assign_data.model_fields_set)

    if "department_id" in fields_set:
        if assign_data.department_id is not None and not session.get(Department, assign_data.department_id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department does not exist")
        emp.department_id = assign_data.department_id

    if "designation_id" in fields_set:
        if assign_data.designation_id is None:
            emp.designation_id = None
        else:
            desig = session.get(Designation, assign_data.designation_id)
            if not desig:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Designation does not exist")
            if "department_id" in fields_set and assign_data.department_id is not None:
                if desig.department_id is not None and desig.department_id != assign_data.department_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Selected designation does not belong to the selected department",
                    )
            elif desig.department_id is not None:
                emp.department_id = desig.department_id
            emp.designation_id = assign_data.designation_id

    if "manager_id" in fields_set:
        if assign_data.manager_id is not None:
            if assign_data.manager_id == emp.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Employee cannot be their own reporting manager",
                )
            if not session.get(Employee, assign_data.manager_id):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reporting manager not found")
        emp.manager_id = assign_data.manager_id

    if "role" in fields_set or "leadership_title" in fields_set:
        user = session.get(User, emp.user_id) if emp.user_id else None
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked user account not found")
        if "role" in fields_set and assign_data.role is not None:
            if assign_data.role not in ALLOWED_ROLES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid role. Allowed: {', '.join(sorted(ALLOWED_ROLES))}",
                )
            user.role = assign_data.role
        if user.role == "Leadership":
            if "leadership_title" in fields_set:
                user.leadership_title = assign_data.leadership_title
            elif not user.leadership_title:
                user.leadership_title = "Director"
        else:
            user.leadership_title = None
        session.add(user)

    session.add(emp)
    session.commit()
    session.refresh(emp)
    return format_employee(session, emp)


def update_employee(
    session: Session,
    employee_id: int,
    emp_data: EmployeeUpdate,
    current_user: User,
) -> EmployeeResponse:
    emp = session.get(Employee, employee_id)
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    fields_set = set(emp_data.model_fields_set)
    hr_touched = fields_set & HR_ASSIGNMENT_FIELDS
    admin_touched = fields_set - HR_ASSIGNMENT_FIELDS

    if current_user.role == "Admin":
        if hr_touched:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only HR can assign or update role, designation, department, or reporting manager.",
            )
        update_dict = emp_data.model_dump(exclude_unset=True)
        for key, value in update_dict.items():
            if key == "email" and value:
                value = value.strip().lower()
            setattr(emp, key, value)
        if emp.user_id and ({"firstname", "lastname", "email"} & fields_set):
            user = session.get(User, emp.user_id)
            if user:
                user.name = f"{emp.firstname} {emp.lastname}".strip()
                user.email = emp.email
                session.add(user)
        session.add(emp)
        session.commit()
        session.refresh(emp)
        return format_employee(session, emp)

    if current_user.role == "HR":
        if admin_touched:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="HR can only assign role, designation, department, and reporting manager.",
            )
        assign_payload = EmployeeHRAssignment(
            **{k: getattr(emp_data, k) for k in hr_touched}
        )
        return assign_employee_by_hr(session, employee_id, assign_payload)

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Operation not permitted.",
    )


def _delete_local_avatar(pic_url: Optional[str]) -> None:
    if not pic_url or not pic_url.startswith("/static/uploads/avatars/"):
        return
    fname = os.path.basename(pic_url)
    fpath = os.path.join(AVATAR_UPLOAD_DIR, fname)
    if os.path.isfile(fpath):
        try:
            os.remove(fpath)
        except OSError:
            pass


def update_my_profile_pic(
    session: Session,
    emp: Employee,
    file_bytes: bytes,
    content_type: str,
    filename: Optional[str] = None,
) -> EmployeeResponse:
    """Upload or update an employee's optional profile picture."""
    if not file_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty image file")
    if len(file_bytes) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image size must be 5 MB or less")

    ctype = (content_type or "").lower().split(";")[0].strip()
    ext = ALLOWED_IMAGE_TYPES.get(ctype)
    if not ext and filename:
        raw_ext = os.path.splitext(filename)[1].lstrip(".").lower()
        if raw_ext in {"jpg", "jpeg", "png", "webp", "gif"}:
            ext = "jpg" if raw_ext == "jpeg" else raw_ext
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload PNG, JPG, WEBP, or GIF.",
        )

    os.makedirs(AVATAR_UPLOAD_DIR, exist_ok=True)
    _delete_local_avatar(emp.profile_pic)

    new_name = f"emp_{emp.id}_{uuid.uuid4().hex[:8]}.{ext}"
    with open(os.path.join(AVATAR_UPLOAD_DIR, new_name), "wb") as f:
        f.write(file_bytes)

    emp.profile_pic = f"/static/uploads/avatars/{new_name}"
    session.add(emp)
    session.commit()
    session.refresh(emp)
    return format_employee(session, emp)


def remove_my_profile_pic(session: Session, emp: Employee) -> EmployeeResponse:
    """Clear an employee's optional profile picture."""
    _delete_local_avatar(emp.profile_pic)
    emp.profile_pic = None
    session.add(emp)
    session.commit()
    session.refresh(emp)
    return format_employee(session, emp)


def search_company_directory(session: Session, q: Optional[str] = None) -> list[EmployeeDirectoryItem]:
    """Company-wide read-only people lookup returning name, email, role, emp ID, and reporting manager details."""
    emps = session.exec(select(Employee).order_by(Employee.firstname, Employee.lastname)).all()
    emp_map = {e.id: e for e in emps}
    user_map = {u.id: u for u in session.exec(select(User)).all()}

    items: list[EmployeeDirectoryItem] = []
    for e in emps:
        if (e.employee_status or "active").lower() != "active":
            continue
        u = user_map.get(e.user_id) if e.user_id else None
        mgr = emp_map.get(e.manager_id) if e.manager_id else None
        role_label = u.leadership_title if (u and u.leadership_title) else (u.role if u else "Employee")
        items.append(
            EmployeeDirectoryItem(
                id=e.id,
                employee_code=e.employee_code,
                name=f"{e.firstname} {e.lastname}".strip(),
                email=e.email,
                role=role_label,
                manager_name=f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
                manager_email=mgr.email if mgr else None,
                profile_pic=e.profile_pic,
            )
        )

    if q:
        term = q.strip().lower()
        items = [
            it for it in items
            if term in it.name.lower()
        ]
    return items


def delete_employee(session: Session, employee_id: int, current_user: User) -> dict:
    """Admin-only deletion of an employee and their login account + dependent records."""
    from models.attendance import Attendance
    from models.helpdesk import HelpDeskTicket
    from models.leave_approval import LeaveApproval
    from models.leave_request import LeaveRequest
    from models.notification import Notification
    from models.overtime_request import OvertimeRequest
    from models.regularisation_request import RegularisationRequest
    from models.wfh_request import WFHRequest

    emp = session.get(Employee, employee_id)
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    if emp.user_id and emp.user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own active Admin account.",
        )

    # Clear reporting manager pointers from any direct reports
    for sub in session.exec(select(Employee).where(Employee.manager_id == emp.id)).all():
        sub.manager_id = None
        session.add(sub)
    session.commit()

    # Delete leave approvals referencing this employee's leave requests or user
    emp_leave_ids = [
        lr.id for lr in session.exec(select(LeaveRequest).where(LeaveRequest.employee_id == emp.id)).all()
    ]
    if emp_leave_ids:
        for la in session.exec(select(LeaveApproval).where(LeaveApproval.leave_request_id.in_(emp_leave_ids))).all():
            session.delete(la)
    if emp.user_id:
        for la in session.exec(select(LeaveApproval).where(LeaveApproval.approver_user_id == emp.user_id)).all():
            session.delete(la)

    for model in (Attendance, LeaveRequest, WFHRequest, RegularisationRequest, OvertimeRequest, HelpDeskTicket):
        for row in session.exec(select(model).where(model.employee_id == emp.id)).all():
            session.delete(row)

    linked_user_id = emp.user_id
    if linked_user_id:
        for n in session.exec(select(Notification).where(Notification.user_id == linked_user_id)).all():
            session.delete(n)

    deleted_name = f"{emp.firstname} {emp.lastname}".strip()
    _delete_local_avatar(emp.profile_pic)
    session.delete(emp)
    session.commit()

    if linked_user_id:
        u = session.get(User, linked_user_id)
        if u:
            session.delete(u)
            session.commit()

    return {"message": f"Deleted employee {deleted_name} and login access."}
