import os
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from fastapi import HTTPException, status
from sqlmodel import Session, select

from config import UPLOAD_DIR
from models.attendance import Attendance
from models.department import Department
from models.designation import Designation
from models.document import EmployeeDocument
from models.employee import Employee
from models.notification import Notification
from models.shift import Shift
from models.user import User
from schemas.employee import (
    EmployeeCreate,
    EmployeeDirectoryItem,
    EmployeeDocumentResponse,
    EmployeeHRAssignment,
    EmployeePersonalDetailsUpdate,
    EmployeeResponse,
    EmployeeUpdate,
    OrganizationDirectoryItem,
    OrganizationTreeNode,
    OrganizationTreeResponse,
)
from services.approval_service import get_visible_employee_ids

AVATAR_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "avatars")
DOCUMENT_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "documents")
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}
ALLOWED_DOCUMENT_TYPES = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}
MAX_AVATAR_BYTES = 5 * 1024 * 1024
MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
WORK_MODE_MAP = {
    "on-site": "On-site",
    "onsite": "On-site",
    "on site": "On-site",
    "wfo": "On-site",
    "office": "On-site",
    "ofc": "On-site",
    "work from office": "On-site",
    "hybrid": "Hybrid",
    "remote": "Remote",
    "wfh": "Remote",
    "work from home": "Remote",
}


IST = timezone(timedelta(hours=5, minutes=30))


def _get_clocked_in_today_ids(session: Session, emp_ids: list[int]) -> set[int]:
    if not emp_ids:
        return set()
    today_ist = datetime.now(IST).date()
    rows = session.exec(
        select(Attendance.employee_id).where(
            Attendance.employee_id.in_(emp_ids),
            Attendance.attendance_date == today_ist,
            Attendance.check_in.is_not(None),
        )
    ).all()
    return set(rows)


def normalize_work_mode(raw: Optional[str]) -> str:
    if not raw or not str(raw).strip():
        return "On-site"
    key = str(raw).strip().lower()
    if key not in WORK_MODE_MAP:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid work mode. Allowed values: On-site, Hybrid, Remote.",
        )
    return WORK_MODE_MAP[key]


def format_employee(session: Session, emp: Employee, clocked_in_ids: Optional[set[int]] = None) -> EmployeeResponse:
    dept = session.get(Department, emp.department_id) if emp.department_id else None
    desig = session.get(Designation, emp.designation_id) if emp.designation_id else None
    mgr = session.get(Employee, emp.manager_id) if emp.manager_id else None
    hr_emp = session.get(Employee, emp.hr_id) if emp.hr_id else None
    shift = session.get(Shift, emp.shift_id) if emp.shift_id else None
    user = session.get(User, emp.user_id) if emp.user_id else None
    if clocked_in_ids is None:
        clocked_in_ids = _get_clocked_in_today_ids(session, [emp.id])
    is_in_today = emp.id in clocked_in_ids

    return EmployeeResponse(
        id=emp.id,
        employee_code=emp.employee_code,
        user_id=emp.user_id,
        firstname=emp.firstname,
        lastname=emp.lastname,
        email=emp.email,
        personal_email=emp.personal_email,
        phone=emp.phone,
        date_of_birth=emp.date_of_birth,
        graduation=emp.graduation,
        project_name=getattr(emp, "project_name", None),
        work_mode=normalize_work_mode(getattr(emp, "work_mode", None)),
        location=getattr(emp, "location", None),
        father_name=getattr(emp, "father_name", None),
        mother_name=getattr(emp, "mother_name", None),
        gender=getattr(emp, "gender", None),
        permanent_address=getattr(emp, "permanent_address", None),
        residential_address=getattr(emp, "residential_address", None),
        emergency_contact_number=getattr(emp, "emergency_contact_number", None),
        joining_date=emp.joining_date,
        department_id=emp.department_id,
        designation_id=emp.designation_id,
        manager_id=emp.manager_id,
        hr_id=emp.hr_id,
        shift_id=emp.shift_id,
        department_name=dept.name if dept else None,
        designation_title=desig.title if desig else None,
        manager_name=f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
        manager_email=mgr.email if mgr else None,
        hr_name=f"{hr_emp.firstname} {hr_emp.lastname}".strip() if hr_emp else None,
        hr_email=hr_emp.email if hr_emp else None,
        shift_name=shift.name if shift else "General Shift",
        role=user.role if user else "Employee",
        leadership_title=user.leadership_title if user else None,
        must_change_password=bool(user.must_change_password) if user else False,
        profile_pic=emp.profile_pic,
        employee_status=emp.employee_status,
        is_notice_period=bool(getattr(emp, "is_notice_period", False)),
        notice_start_date=getattr(emp, "notice_start_date", None),
        is_clocked_in_today=is_in_today,
        today_status="In" if is_in_today else "Not in yet",
    )


def create_employee(
    session: Session,
    emp_data: EmployeeCreate,
    created_by_user: Optional[User] = None,
) -> EmployeeResponse:
    from services.auth_service import hash_password

    if (
        emp_data.role is not None
        or emp_data.leadership_title is not None
        or emp_data.designation_id is not None
        or emp_data.department_id is not None
        or emp_data.manager_id is not None
        or emp_data.hr_id is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin can only create employees with email and one-time password. Only HR can assign role, designation, reporting manager, and individual HR.",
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
        personal_email=emp_data.personal_email.strip().lower() if emp_data.personal_email else None,
        phone=emp_data.phone.strip() if emp_data.phone else None,
        date_of_birth=emp_data.date_of_birth,
        graduation=emp_data.graduation.strip() if emp_data.graduation else None,
        project_name=emp_data.project_name.strip() if emp_data.project_name else None,
        work_mode=normalize_work_mode(emp_data.work_mode),
        location=emp_data.location.strip() if emp_data.location else None,
        father_name=emp_data.father_name.strip() if emp_data.father_name else None,
        mother_name=emp_data.mother_name.strip() if emp_data.mother_name else None,
        gender=emp_data.gender.strip() if emp_data.gender else None,
        permanent_address=emp_data.permanent_address.strip() if emp_data.permanent_address else None,
        residential_address=emp_data.residential_address.strip() if emp_data.residential_address else None,
        emergency_contact_number=emp_data.emergency_contact_number.strip() if emp_data.emergency_contact_number else None,
        joining_date=emp_data.joining_date,
        department_id=None,
        designation_id=None,
        manager_id=None,
        hr_id=None,
        shift_id=shift_id,
        employee_status=emp_data.employee_status,
    )
    session.add(new_emp)
    session.commit()
    session.refresh(new_emp)

    # Notify active HR users with the new employee's login email & one-time password credentials
    hr_users = session.exec(
        select(User).where(User.role == "HR", User.is_active == True)
    ).all()
    if hr_users:
        full_name = f"{new_emp.firstname} {new_emp.lastname}".strip()
        admin_label = created_by_user.name if created_by_user else "Admin"
        notif_title = f"New Employee Credentials: {full_name}"
        notif_msg = (
            f"Admin ({admin_label}) added a new employee ({clean_code}).\n"
            f"Email: {clean_email}\n"
            f"One-Time Password: {emp_data.password}\n"
            f"Please assign role, department, designation, and reporting manager."
        )
        for hr_u in hr_users:
            if hr_u.id != new_user.id:
                session.add(
                    Notification(
                        user_id=hr_u.id,
                        title=notif_title,
                        message=notif_msg,
                    )
                )
        session.commit()

    return format_employee(session, new_emp)


def get_scoped_employees(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
    q: Optional[str] = None,
    department_id: Optional[int] = None,
    manager_id: Optional[int] = None,
    project: Optional[str] = None,
    scope: str = "auto",
) -> list[EmployeeResponse]:
    """
    List & search employees strictly scoped to hierarchy & department/project:
    - Reporting Manager: Strictly self + direct and indirect reportees under them
    - Employee: Teammates in same Project / Department (+ same manager & self)
    - Director (non-CEO Leadership): Reporting subtree + department/project
    - CEO / HR / Admin: All departments & projects (or 'assigned' for direct reports)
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
    clocked_in_ids = _get_clocked_in_today_ids(session, [e.id for e in emps])
    formatted = [format_employee(session, e, clocked_in_ids=clocked_in_ids) for e in emps]

    if project and project.strip():
        proj_term = project.strip().lower()
        formatted = [
            item for item in formatted
            if (item.project_name or "").strip().lower() == proj_term
        ]

    if q:
        term = q.strip().lower()
        formatted = [
            item for item in formatted
            if term in f"{item.firstname} {item.lastname}".lower()
            or term in (item.employee_code or "").lower()
            or term in (item.email or "").lower()
            or term in (item.department_name or "").lower()
            or term in (item.project_name or "").lower()
            or term in (item.designation_title or "").lower()
            or term in (item.manager_name or "").lower()
            or term in (item.hr_name or "").lower()
            or term in (item.personal_email or "").lower()
            or term in (item.graduation or "").lower()
            or term in (item.role or "").lower()
        ]

    return formatted


def get_all_employees(session: Session) -> list[EmployeeResponse]:
    emps = session.exec(select(Employee)).all()
    clocked_in_ids = _get_clocked_in_today_ids(session, [e.id for e in emps])
    return [format_employee(session, e, clocked_in_ids=clocked_in_ids) for e in emps]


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
HR_ASSIGNMENT_FIELDS = {"role", "leadership_title", "department_id", "designation_id", "manager_id", "hr_id", "is_notice_period", "notice_start_date"}


def assign_employee_by_hr(session: Session, employee_id: int, assign_data: EmployeeHRAssignment) -> EmployeeResponse:
    """HR-only assignment of role, leadership title, department, designation, reporting manager, and individual HR."""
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

    if "hr_id" in fields_set:
        if assign_data.hr_id is not None:
            if assign_data.hr_id == emp.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Employee cannot be their own individual HR",
                )
            hr_emp = session.get(Employee, assign_data.hr_id)
            if not hr_emp:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assigned HR employee not found")
            hr_user = session.get(User, hr_emp.user_id) if hr_emp.user_id else None
            if not hr_user or hr_user.role != "HR":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Selected individual HR must have the HR role",
                )
        emp.hr_id = assign_data.hr_id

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
        if user.role == "HR":
            emp.hr_id = None
        session.add(user)

    if "project_name" in fields_set:
        emp.project_name = assign_data.project_name.strip() if assign_data.project_name else None

    if "is_notice_period" in fields_set and assign_data.is_notice_period is not None:
        emp.is_notice_period = bool(assign_data.is_notice_period)
        if emp.is_notice_period:
            if "notice_start_date" in fields_set and assign_data.notice_start_date is not None:
                emp.notice_start_date = assign_data.notice_start_date
            elif emp.notice_start_date is None:
                emp.notice_start_date = date.today()
        else:
            emp.notice_start_date = None
    elif "notice_start_date" in fields_set:
        emp.notice_start_date = assign_data.notice_start_date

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
            if key in ("email", "personal_email") and value:
                value = value.strip().lower()
            elif key == "work_mode":
                value = normalize_work_mode(value)
            elif key in (
                "phone", "graduation", "project_name", "location", "firstname", "lastname",
                "father_name", "mother_name", "gender", "permanent_address", "residential_address", "emergency_contact_number",
            ) and isinstance(value, str):
                value = value.strip() or None if key not in ("firstname", "lastname") else value.strip()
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


def update_my_personal_details(
    session: Session,
    emp: Employee,
    data: EmployeePersonalDetailsUpdate,
) -> EmployeeResponse:
    """Allow any logged-in employee to update their own personal details shown on the Home page."""
    fields_set = set(data.model_fields_set)
    if "firstname" in fields_set and data.firstname is not None and data.firstname.strip():
        emp.firstname = data.firstname.strip()
    if "lastname" in fields_set and data.lastname is not None:
        emp.lastname = data.lastname.strip()
    if "personal_email" in fields_set:
        emp.personal_email = data.personal_email.strip().lower() if data.personal_email else None
    if "phone" in fields_set:
        emp.phone = data.phone.strip() if data.phone else None
    if "date_of_birth" in fields_set:
        emp.date_of_birth = data.date_of_birth
    if "graduation" in fields_set:
        emp.graduation = data.graduation.strip() if data.graduation else None
    if "work_mode" in fields_set:
        emp.work_mode = normalize_work_mode(data.work_mode)
    if "location" in fields_set:
        emp.location = data.location.strip() if data.location else None
    for optional_str_col in (
        "father_name",
        "mother_name",
        "gender",
        "permanent_address",
        "residential_address",
        "emergency_contact_number",
    ):
        if optional_str_col in fields_set:
            val = getattr(data, optional_str_col)
            setattr(emp, optional_str_col, val.strip() if val else None)

    if emp.user_id and ({"firstname", "lastname"} & fields_set):
        user = session.get(User, emp.user_id)
        if user:
            user.name = f"{emp.firstname} {emp.lastname}".strip()
            session.add(user)

    session.add(emp)
    session.commit()
    session.refresh(emp)
    return format_employee(session, emp)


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


def _delete_local_document(file_url: Optional[str]) -> None:
    if not file_url or not file_url.startswith("/static/uploads/documents/"):
        return
    fname = os.path.basename(file_url)
    fpath = os.path.join(DOCUMENT_UPLOAD_DIR, fname)
    if os.path.isfile(fpath):
        try:
            os.remove(fpath)
        except OSError:
            pass


def _normalize_doc_type(raw_type: Optional[str]) -> str:
    val = (raw_type or "").strip()
    if not val:
        return "Other"
    low = val.lower()
    if low in {"adhaar", "aadhaar", "aadhar", "aadhaar card", "aadhar card"}:
        return "Aadhaar"
    if low in {"pan", "pan card"}:
        return "PAN"
    return val


def list_employee_documents(session: Session, employee_id: int) -> list[EmployeeDocumentResponse]:
    """List optional uploaded documents (Aadhaar, PAN, etc.) for an employee."""
    rows = session.exec(
        select(EmployeeDocument)
        .where(EmployeeDocument.employee_id == employee_id)
        .order_by(EmployeeDocument.uploaded_at.desc(), EmployeeDocument.id.desc())
    ).all()
    return [EmployeeDocumentResponse.model_validate(r) for r in rows]


def upload_my_document(
    session: Session,
    emp: Employee,
    document_type: Optional[str],
    file_bytes: bytes,
    content_type: str,
    filename: Optional[str] = None,
    document_number: Optional[str] = None,
    title: Optional[str] = None,
) -> EmployeeDocumentResponse:
    """Upload an optional document (Aadhaar, PAN, etc.) for the signed-in employee."""
    if not file_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty document file")
    if len(file_bytes) > MAX_DOCUMENT_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Document size must be 10 MB or less")

    ctype = (content_type or "").lower().split(";")[0].strip()
    ext = ALLOWED_DOCUMENT_TYPES.get(ctype)
    if not ext and filename:
        raw_ext = os.path.splitext(filename)[1].lstrip(".").lower()
        if raw_ext in {"pdf", "jpg", "jpeg", "png", "webp"}:
            ext = "jpg" if raw_ext == "jpeg" else raw_ext
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported document format. Please upload PDF, PNG, JPG, or WEBP.",
        )

    os.makedirs(DOCUMENT_UPLOAD_DIR, exist_ok=True)
    new_name = f"doc_{emp.id}_{uuid.uuid4().hex[:8]}.{ext}"
    with open(os.path.join(DOCUMENT_UPLOAD_DIR, new_name), "wb") as f:
        f.write(file_bytes)

    clean_type = _normalize_doc_type(document_type)
    doc = EmployeeDocument(
        employee_id=emp.id,
        document_type=clean_type,
        document_number=document_number.strip() if document_number and document_number.strip() else None,
        title=title.strip() if title and title.strip() else clean_type,
        file_url=f"/static/uploads/documents/{new_name}",
        original_filename=os.path.basename(filename) if filename else new_name,
    )
    session.add(doc)
    session.commit()
    session.refresh(doc)
    return EmployeeDocumentResponse.model_validate(doc)


def delete_my_document(session: Session, emp: Employee, doc_id: int) -> dict:
    """Delete an optional uploaded document owned by the signed-in employee."""
    doc = session.get(EmployeeDocument, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    if doc.employee_id != emp.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own documents.")

    _delete_local_document(doc.file_url)
    session.delete(doc)
    session.commit()
    return {"message": f"Deleted {doc.document_type} document."}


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
        hr_emp = emp_map.get(e.hr_id) if e.hr_id else None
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
                hr_name=f"{hr_emp.firstname} {hr_emp.lastname}".strip() if hr_emp else None,
                hr_email=hr_emp.email if hr_emp else None,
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


def _build_org_context(session: Session):
    emps = session.exec(select(Employee).order_by(Employee.firstname, Employee.lastname)).all()
    active_emps = [e for e in emps if (e.employee_status or "active").lower() == "active"]
    emp_map = {e.id: e for e in active_emps}
    user_map = {u.id: u for u in session.exec(select(User)).all()}
    dept_map = {d.id: d.name for d in session.exec(select(Department)).all()}
    desig_map = {d.id: d.title for d in session.exec(select(Designation)).all()}
    return active_emps, emp_map, user_map, dept_map, desig_map


def get_organization_directory(
    session: Session,
    q: Optional[str] = None,
    department_id: Optional[int] = None,
    work_mode: Optional[str] = None,
) -> list[OrganizationDirectoryItem]:
    """Organization-wide Employee Directory with department and work mode filters."""
    active_emps, emp_map, user_map, dept_map, desig_map = _build_org_context(session)
    target_mode = normalize_work_mode(work_mode) if (work_mode and work_mode.strip()) else None

    items: list[OrganizationDirectoryItem] = []
    for e in active_emps:
        if department_id is not None and e.department_id != department_id:
            continue
        mode_val = normalize_work_mode(getattr(e, "work_mode", None))
        if target_mode is not None and mode_val != target_mode:
            continue

        u = user_map.get(e.user_id) if e.user_id else None
        mgr = emp_map.get(e.manager_id) if e.manager_id else None
        dept_name = dept_map.get(e.department_id) if e.department_id else None
        desig_title = desig_map.get(e.designation_id) if e.designation_id else None

        item = OrganizationDirectoryItem(
            id=e.id,
            employee_code=e.employee_code,
            name=f"{e.firstname} {e.lastname}".strip(),
            email=e.email,
            role=u.role if u else "Employee",
            leadership_title=u.leadership_title if u else None,
            department_id=e.department_id,
            department_name=dept_name,
            designation_title=desig_title,
            project_name=getattr(e, "project_name", None),
            manager_id=e.manager_id,
            manager_name=f"{mgr.firstname} {mgr.lastname}".strip() if mgr else None,
            location=getattr(e, "location", None),
            work_mode=mode_val,
            profile_pic=e.profile_pic,
        )
        items.append(item)

    if q and q.strip():
        term = q.strip().lower()
        items = [
            it for it in items
            if term in it.name.lower()
            or term in it.email.lower()
            or term in (it.employee_code or "").lower()
            or term in (it.department_name or "").lower()
            or term in (it.designation_title or "").lower()
            or term in (it.location or "").lower()
            or term in (it.work_mode or "").lower()
            or term in (it.leadership_title or it.role or "").lower()
        ]
    return items


def get_organization_tree(
    session: Session,
    department_id: Optional[int] = None,
) -> OrganizationTreeResponse:
    """Build company-wide hierarchical Organization Tree based on reporting manager links."""
    active_emps, _, user_map, dept_map, desig_map = _build_org_context(session)
    filtered = [
        e for e in active_emps
        if department_id is None or e.department_id == department_id
    ]
    scoped_ids = {e.id for e in filtered}
    children_map: dict[Optional[int], list[Employee]] = {}

    for e in filtered:
        parent_id = e.manager_id if (e.manager_id in scoped_ids and e.manager_id != e.id) else None
        children_map.setdefault(parent_id, []).append(e)

    def _sort_key(emp_obj: Employee):
        u = user_map.get(emp_obj.user_id) if emp_obj.user_id else None
        role_val = u.role if u else "Employee"
        lead_val = (u.leadership_title or "").lower() if u else ""
        rank = 5
        if role_val == "Leadership" and "ceo" in lead_val:
            rank = 0
        elif role_val == "Leadership":
            rank = 1
        elif role_val == "Admin":
            rank = 2
        elif role_val == "HR":
            rank = 3
        elif role_val == "Manager":
            rank = 4
        return (rank, f"{emp_obj.firstname} {emp_obj.lastname}".lower())

    visited: set[int] = set()

    def _build_node(emp_obj: Employee) -> OrganizationTreeNode:
        visited.add(emp_obj.id)
        u = user_map.get(emp_obj.user_id) if emp_obj.user_id else None
        raw_children = sorted(children_map.get(emp_obj.id, []), key=_sort_key)
        child_nodes = [_build_node(ch) for ch in raw_children if ch.id not in visited]
        return OrganizationTreeNode(
            id=emp_obj.id,
            employee_code=emp_obj.employee_code,
            name=f"{emp_obj.firstname} {emp_obj.lastname}".strip(),
            email=emp_obj.email,
            role=u.role if u else "Employee",
            leadership_title=u.leadership_title if u else None,
            department_id=emp_obj.department_id,
            department_name=dept_map.get(emp_obj.department_id) if emp_obj.department_id else None,
            designation_title=desig_map.get(emp_obj.designation_id) if emp_obj.designation_id else None,
            manager_id=emp_obj.manager_id,
            location=getattr(emp_obj, "location", None),
            work_mode=normalize_work_mode(getattr(emp_obj, "work_mode", None)),
            profile_pic=emp_obj.profile_pic,
            direct_reports_count=len(child_nodes),
            children=child_nodes,
        )

    roots: list[OrganizationTreeNode] = []
    for root_emp in sorted(children_map.get(None, []), key=_sort_key):
        if root_emp.id not in visited:
            roots.append(_build_node(root_emp))
    # Any cycle remnants become top-level fallback roots
    for emp_obj in sorted(filtered, key=_sort_key):
        if emp_obj.id not in visited:
            roots.append(_build_node(emp_obj))

    return OrganizationTreeResponse(total_employees=len(filtered), roots=roots)


def delete_employee(session: Session, employee_id: int, current_user: User) -> dict:
    """Admin-only deletion of an employee and their login account + dependent records."""
    from models.attendance import Attendance
    from models.engage import EngageLike, EngagePollOption, EngagePollVote, EngagePost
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

    # Clear reporting manager & individual HR pointers from any employees referencing this profile
    for sub in session.exec(select(Employee).where(Employee.manager_id == emp.id)).all():
        sub.manager_id = None
        session.add(sub)
    for sub in session.exec(select(Employee).where(Employee.hr_id == emp.id)).all():
        sub.hr_id = None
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

    for doc_row in session.exec(select(EmployeeDocument).where(EmployeeDocument.employee_id == emp.id)).all():
        _delete_local_document(doc_row.file_url)
        session.delete(doc_row)

    for hd in session.exec(select(HelpDeskTicket).where(HelpDeskTicket.assigned_to_employee_id == emp.id)).all():
        hd.assigned_to_employee_id = None
        session.add(hd)

    for lk in session.exec(select(EngageLike).where(EngageLike.employee_id == emp.id)).all():
        session.delete(lk)
    for vt in session.exec(select(EngagePollVote).where(EngagePollVote.employee_id == emp.id)).all():
        session.delete(vt)
    for post in session.exec(
        select(EngagePost).where((EngagePost.author_employee_id == emp.id) | (EngagePost.praise_recipient_id == emp.id))
    ).all():
        for v in session.exec(select(EngagePollVote).where(EngagePollVote.post_id == post.id)).all():
            session.delete(v)
        for o in session.exec(select(EngagePollOption).where(EngagePollOption.post_id == post.id)).all():
            session.delete(o)
        for lk in session.exec(select(EngageLike).where(EngageLike.post_id == post.id)).all():
            session.delete(lk)
        session.delete(post)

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
