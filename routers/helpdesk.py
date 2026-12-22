import os
import uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlmodel import Session, select

from config import UPLOAD_DIR
from database import get_session
from dependencies.auth import get_current_employee, get_current_user
from models.department import Department
from models.designation import Designation
from models.employee import Employee
from models.helpdesk import HelpDeskTicket
from models.user import User
from schemas.helpdesk import HelpDeskCreate, HelpDeskResponse, HelpDeskUpdate
from services.notification_service import send_notification

router = APIRouter(prefix="/helpdesk", tags=["Help Desk"])

VALID_STATUSES = {"open", "in_progress", "resolved", "closed"}
VALID_PRIORITIES = {"Low", "Medium", "High", "Urgent"}
HELPDESK_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "helpdesk")
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
ALLOWED_ATTACHMENT_EXTS = {
    "pdf", "png", "jpg", "jpeg", "webp", "txt", "log", "csv", "doc", "docx", "xlsx",
}

HELPDESK_CATALOG = [
    {
        "category": "Admin : Facility & Office Support",
        "description": "This is for Facility maintenance (AC, electrical, furniture, repairs), housekeeping and hygiene, seating & access.",
        "default_team": "Admin",
        "issues": [
            {"name": "AC / Electrical / Furniture Repair", "team": "Admin"},
            {"name": "Housekeeping & Hygiene", "team": "Admin"},
            {"name": "Seating / Workstation Allocation", "team": "Admin"},
            {"name": "ID Card / Access Badge", "team": "Admin"},
            {"name": "Portal Login / Profile Correction", "team": "Admin"},
        ],
    },
    {
        "category": "HR : Document Related Support",
        "description": "This category is for requests related to employee documents, letters, and official HR records.",
        "default_team": "HR",
        "issues": [
            {"name": "Bonafide / Address Proof Letter", "team": "HR"},
            {"name": "Experience / Relieving Letter", "team": "HR"},
            {"name": "Salary Certificate / Employment Verification", "team": "HR"},
            {"name": "Onboarding / Personal Document Update", "team": "HR"},
        ],
    },
    {
        "category": "HR : General Employee Support",
        "description": "Caters to any basic queries & issues as an employee - from policies to portal related queries.",
        "default_team": "HR",
        "issues": [
            {"name": "HR Policy Clarification", "team": "HR"},
            {"name": "Leave & Attendance Query", "team": "HR"},
            {"name": "Shift / Role / Designation Query", "team": "HR"},
            {"name": "Grievance / Workplace Feedback", "team": "HR"},
        ],
    },
    {
        "category": "IT : Hardware & Software Support",
        "description": "For laptop, desktop, accessories, software installation, and license requests.",
        "default_team": "IT",
        "issues": [
            {"name": "Laptop / Desktop / Hardware Issue", "team": "IT"},
            {"name": "Software Installation & License", "team": "IT"},
            {"name": "Keyboard / Mouse / Headset Request", "team": "IT"},
            {"name": "System Slow / OS Crash", "team": "IT"},
        ],
    },
    {
        "category": "IT : Network, VPN & Email Access",
        "description": "For Wi-Fi, VPN connectivity, official email, and tool/system access issues.",
        "default_team": "IT",
        "issues": [
            {"name": "VPN / Wi-Fi / Network Access", "team": "IT"},
            {"name": "Official Email / Password Access", "team": "IT"},
            {"name": "Git / Cloud / Tool Access Request", "team": "IT"},
        ],
    },
    {
        "category": "Payroll & Finance : Salary & Tax Queries",
        "description": "For payslip, salary discrepancy, TDS/Form 16, reimbursement, and bank/PF updates.",
        "default_team": "HR",
        "issues": [
            {"name": "Payslip / Salary Discrepancy", "team": "HR"},
            {"name": "Tax / TDS / Form 16 Query", "team": "HR"},
            {"name": "Reimbursement / Expense Claim", "team": "HR"},
            {"name": "Bank Account / PAN / PF / UAN Update", "team": "HR"},
        ],
    },
    {
        "category": "Manager : Team & Work Support",
        "description": "For project task allocation, shift/WFH discussions, and 1-on-1 queries with your reporting manager.",
        "default_team": "Manager",
        "issues": [
            {"name": "Project / Task Allocation", "team": "Manager"},
            {"name": "Team Shift / WFH Discussion", "team": "Manager"},
            {"name": "1-on-1 / Performance Query", "team": "Manager"},
        ],
    },
]


def _resolve_target_team(category: str, issue_type: Optional[str] = None) -> str:
    cat_low = (category or "").strip().lower()
    iss_low = (issue_type or "").strip().lower()
    for entry in HELPDESK_CATALOG:
        if entry["category"].lower() == cat_low:
            if iss_low:
                for iss in entry["issues"]:
                    if iss["name"].lower() == iss_low:
                        return iss["team"]
            return entry["default_team"]
    if cat_low.startswith("it") or "laptop" in iss_low or "vpn" in iss_low or "software" in iss_low:
        return "IT"
    if cat_low.startswith("hr") or "payroll" in cat_low or "finance" in cat_low or "policy" in iss_low or "payslip" in iss_low:
        return "HR"
    if cat_low.startswith("manager") or "team support" in cat_low:
        return "Manager"
    return "Admin"


def _is_it_employee(session: Session, emp: Optional[Employee]) -> bool:
    if not emp:
        return False
    if emp.department_id:
        dept = session.get(Department, emp.department_id)
        dname = (dept.name or "").strip().lower() if dept else ""
        if dname in {"it", "it & systems", "it and systems", "it support", "information technology"} or dname.startswith("it "):
            return True
    if emp.designation_id:
        desig = session.get(Designation, emp.designation_id)
        dtitle = (desig.title or "").strip().lower() if desig else ""
        if dtitle.startswith("it ") or "it systems" in dtitle or "it support" in dtitle:
            return True
    return False


def _resolve_recipients(
    session: Session,
    team: str,
    requester_emp: Optional[Employee],
) -> tuple[list[tuple[Optional[Employee], User]], Optional[int], str, Optional[str]]:
    """Resolve target handler User/Employee pairs and display name/email for a given Help Desk team."""
    pairs: list[tuple[Optional[Employee], User]] = []

    def _pair_for_user(u: User) -> tuple[Optional[Employee], User]:
        e = session.exec(select(Employee).where(Employee.user_id == u.id)).first()
        return (e, u)

    if team == "IT":
        it_mgrs: list[tuple[Optional[Employee], User]] = []
        it_staff: list[tuple[Optional[Employee], User]] = []
        for e in session.exec(select(Employee).where(Employee.employee_status == "active").order_by(Employee.id)).all():
            if not _is_it_employee(session, e) or not e.user_id:
                continue
            u = session.get(User, e.user_id)
            if u and u.is_active:
                if u.role in {"Manager", "Admin"}:
                    it_mgrs.append((e, u))
                else:
                    it_staff.append((e, u))
        pairs = it_mgrs or it_staff
    elif team == "HR":
        if requester_emp and requester_emp.hr_id:
            hr_emp = session.get(Employee, requester_emp.hr_id)
            hr_u = session.get(User, hr_emp.user_id) if hr_emp and hr_emp.user_id else None
            if hr_emp and hr_u and hr_u.is_active:
                pairs = [(hr_emp, hr_u)]
        if not pairs:
            hr_users = session.exec(select(User).where(User.role == "HR", User.is_active == True)).all()
            pairs = [_pair_for_user(u) for u in hr_users]
    elif team == "Manager":
        if requester_emp and requester_emp.manager_id:
            mgr_emp = session.get(Employee, requester_emp.manager_id)
            mgr_u = session.get(User, mgr_emp.user_id) if mgr_emp and mgr_emp.user_id else None
            if mgr_emp and mgr_u and mgr_u.is_active:
                pairs = [(mgr_emp, mgr_u)]
        if not pairs and requester_emp and requester_emp.hr_id:
            hr_emp = session.get(Employee, requester_emp.hr_id)
            hr_u = session.get(User, hr_emp.user_id) if hr_emp and hr_emp.user_id else None
            if hr_emp and hr_u and hr_u.is_active:
                pairs = [(hr_emp, hr_u)]
    elif team == "Admin":
        adm_users = session.exec(select(User).where(User.role == "Admin", User.is_active == True)).all()
        pairs = [_pair_for_user(u) for u in adm_users]

    if not pairs:
        adm_users = session.exec(select(User).where(User.role == "Admin", User.is_active == True)).all()
        pairs = [_pair_for_user(u) for u in adm_users]

    primary_emp, primary_user = pairs[0] if pairs else (None, None)
    if primary_emp:
        assigned_name = f"{primary_emp.firstname} {primary_emp.lastname}".strip()
        assigned_email = primary_emp.email
        assigned_emp_id = primary_emp.id
    elif primary_user:
        assigned_name = primary_user.name
        assigned_email = primary_user.email
        assigned_emp_id = None
    else:
        assigned_name = f"{team} Support"
        assigned_email = None
        assigned_emp_id = None

    return pairs, assigned_emp_id, assigned_name, assigned_email


def _is_support_handler(session: Session, user: User, emp: Optional[Employee]) -> bool:
    return user.role in ["Admin", "HR", "Leadership", "Manager"] or _is_it_employee(session, emp)


def _can_access_ticket(
    session: Session,
    ticket: HelpDeskTicket,
    user: User,
    emp: Optional[Employee],
) -> bool:
    """Strictly restrict ticket visibility & updates ONLY to the assigned handler/team (not unrelated Managers/CEO/Admins)."""
    team = ticket.assigned_team or _resolve_target_team(ticket.category, ticket.issue_type)
    if emp and ticket.assigned_to_employee_id == emp.id:
        return True
    if team == "IT":
        return _is_it_employee(session, emp)
    if team == "HR":
        return user.role == "HR" and ticket.assigned_to_employee_id is None
    if team == "Admin":
        return user.role == "Admin"
    return False


def _format_ticket(session: Session, t: HelpDeskTicket) -> HelpDeskResponse:
    emp = session.get(Employee, t.employee_id)
    dept = session.get(Department, emp.department_id) if emp and emp.department_id else None
    team = t.assigned_team or _resolve_target_team(t.category, t.issue_type)
    return HelpDeskResponse(
        id=t.id,
        ticket_code=t.ticket_code,
        employee_id=t.employee_id,
        employee_name=f"{emp.firstname} {emp.lastname}".strip() if emp else f"Emp {t.employee_id}",
        employee_code=emp.employee_code if emp else None,
        employee_email=emp.email if emp else None,
        department_name=dept.name if dept else None,
        category=t.category,
        issue_type=t.issue_type,
        assigned_team=team,
        assigned_to_employee_id=t.assigned_to_employee_id,
        assigned_to_name=t.assigned_to_name or f"{team} Support",
        assigned_to_email=t.assigned_to_email,
        priority=t.priority,
        subject=t.subject,
        description=t.description,
        status=t.status,
        attachment_url=getattr(t, "attachment_url", None),
        attachment_filename=getattr(t, "attachment_filename", None),
        resolution_notes=t.resolution_notes,
        updated_by_name=t.updated_by_name,
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


@router.get("/categories")
def get_helpdesk_categories(
    session: Session = Depends(get_session),
    current_emp: Employee = Depends(get_current_employee),
):
    """Return Keka-style Help Desk categories, issue types, and who each issue routes to for this employee."""
    catalog_out = []
    team_cache: dict[str, tuple[Optional[int], str, Optional[str]]] = {}

    for entry in HELPDESK_CATALOG:
        issues_out = []
        for iss in entry["issues"]:
            team = iss["team"]
            if team not in team_cache:
                _, emp_id, r_name, r_email = _resolve_recipients(session, team, current_emp)
                team_cache[team] = (emp_id, r_name, r_email)
            _, r_name, r_email = team_cache[team]
            issues_out.append({
                "name": iss["name"],
                "team": team,
                "assigned_to_name": r_name,
                "assigned_to_email": r_email,
            })

        def_team = entry["default_team"]
        if def_team not in team_cache:
            _, emp_id, r_name, r_email = _resolve_recipients(session, def_team, current_emp)
            team_cache[def_team] = (emp_id, r_name, r_email)
        _, def_name, def_email = team_cache[def_team]

        catalog_out.append({
            "category": entry["category"],
            "description": entry["description"],
            "default_team": def_team,
            "assigned_to_name": def_name,
            "assigned_to_email": def_email,
            "issues": issues_out,
        })
    return catalog_out


@router.post("/upload-attachment")
async def upload_ticket_attachment(
    file: UploadFile = File(...),
    current_emp: Employee = Depends(get_current_employee),
):
    """Upload an optional attachment (screenshot, PDF, log, etc.) for a Help Desk ticket."""
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty attachment file")
    if len(file_bytes) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Attachment size must be 10 MB or less")

    orig_name = os.path.basename(file.filename or "attachment")
    raw_ext = os.path.splitext(orig_name)[1].lstrip(".").lower()
    if raw_ext not in ALLOWED_ATTACHMENT_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed: PNG, JPG, WEBP, PDF, TXT, LOG, CSV, DOC, DOCX, XLSX.",
        )

    os.makedirs(HELPDESK_UPLOAD_DIR, exist_ok=True)
    saved_name = f"hd_{current_emp.id}_{uuid.uuid4().hex[:10]}.{raw_ext}"
    with open(os.path.join(HELPDESK_UPLOAD_DIR, saved_name), "wb") as f:
        f.write(file_bytes)

    return {
        "attachment_url": f"/static/uploads/helpdesk/{saved_name}",
        "attachment_filename": orig_name,
    }


@router.post("/", response_model=HelpDeskResponse, status_code=status.HTTP_201_CREATED)
def raise_ticket(
    data: HelpDeskCreate,
    session: Session = Depends(get_session),
    current_emp: Employee = Depends(get_current_employee),
):
    priority = data.priority if data.priority in VALID_PRIORITIES else "Medium"
    clean_category = data.category.strip()
    clean_issue = data.issue_type.strip() if data.issue_type and data.issue_type.strip() else None
    clean_subject = (data.subject or "").strip()
    if not clean_subject:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ticket title is required")
    clean_desc = (data.description or "").strip()
    if not clean_desc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ticket description is required")

    att_url = data.attachment_url.strip() if data.attachment_url and data.attachment_url.strip() else None
    if att_url and not att_url.startswith("/static/uploads/helpdesk/"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid attachment path")
    att_name = (
        os.path.basename(data.attachment_filename.strip())
        if data.attachment_filename and data.attachment_filename.strip()
        else None
    )

    target_team = _resolve_target_team(clean_category, clean_issue)
    recipients, assigned_emp_id, assigned_name, assigned_email = _resolve_recipients(session, target_team, current_emp)

    now_utc = datetime.now(timezone.utc)
    ticket = HelpDeskTicket(
        ticket_code=f"HD-TEMP-{int(now_utc.timestamp() * 1000)}",
        employee_id=current_emp.id,
        category=clean_category,
        issue_type=clean_issue,
        assigned_team=target_team,
        assigned_to_employee_id=assigned_emp_id,
        assigned_to_name=assigned_name,
        assigned_to_email=assigned_email,
        priority=priority,
        subject=clean_subject,
        description=clean_desc,
        attachment_url=att_url,
        attachment_filename=att_name,
        status="open",
        created_at=now_utc,
        updated_at=now_utc,
    )
    session.add(ticket)
    session.commit()
    session.refresh(ticket)

    ticket.ticket_code = f"HD-{1000 + ticket.id}"
    session.add(ticket)
    session.commit()
    session.refresh(ticket)

    issue_label = f"{ticket.category} · {ticket.issue_type}" if ticket.issue_type else ticket.category
    notified_ids: set[int] = set()
    for _, su in recipients:
        if su.id != current_emp.user_id and su.id not in notified_ids:
            notified_ids.add(su.id)
            send_notification(
                session,
                su.id,
                f"New Help Desk Ticket ({ticket.ticket_code})",
                f"{current_emp.firstname} {current_emp.lastname} raised [{issue_label}] ({ticket.priority}): {ticket.subject}",
            )

    return _format_ticket(session, ticket)


@router.get("/my-tickets", response_model=list[HelpDeskResponse])
def get_my_tickets(
    session: Session = Depends(get_session),
    current_emp: Employee = Depends(get_current_employee),
):
    rows = session.exec(
        select(HelpDeskTicket)
        .where(HelpDeskTicket.employee_id == current_emp.id)
        .order_by(HelpDeskTicket.created_at.desc(), HelpDeskTicket.id.desc())
    ).all()
    return [_format_ticket(session, t) for t in rows]


@router.get("/all", response_model=list[HelpDeskResponse])
def get_all_tickets(
    status_filter: Optional[str] = Query(None, alias="status"),
    category: Optional[str] = None,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if not _is_support_handler(session, current_user, current_emp):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin, HR, IT Support, or Managers can view the support ticket queue.",
        )

    query = select(HelpDeskTicket)
    if status_filter:
        query = query.where(HelpDeskTicket.status == status_filter)
    if category:
        query = query.where(HelpDeskTicket.category == category)

    rows = session.exec(query.order_by(HelpDeskTicket.created_at.desc(), HelpDeskTicket.id.desc())).all()
    visible = [t for t in rows if _can_access_ticket(session, t, current_user, current_emp)]
    return [_format_ticket(session, t) for t in visible]


@router.patch("/{ticket_id}", response_model=HelpDeskResponse)
def update_ticket(
    ticket_id: int,
    data: HelpDeskUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    ticket = session.get(HelpDeskTicket, ticket_id)
    if not ticket:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Help Desk ticket not found")

    new_status = (data.status or "").strip().lower()
    if new_status not in VALID_STATUSES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid ticket status")

    can_manage = _can_access_ticket(session, ticket, current_user, current_emp)
    is_owner = ticket.employee_id == current_emp.id
    if not can_manage and not (is_owner and new_status in {"closed", "open"}):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the assigned support team (IT / HR / Admin / Manager) can update this ticket.",
        )

    ticket.status = new_status
    if data.resolution_notes is not None:
        ticket.resolution_notes = data.resolution_notes.strip()
    ticket.updated_by_name = f"{current_emp.firstname} {current_emp.lastname}".strip() or current_user.name
    ticket.updated_at = datetime.now(timezone.utc)
    session.add(ticket)
    session.commit()
    session.refresh(ticket)

    owner_emp = session.get(Employee, ticket.employee_id)
    if owner_emp and owner_emp.user_id and owner_emp.user_id != current_user.id:
        send_notification(
            session,
            owner_emp.user_id,
            f"Ticket {ticket.ticket_code} Updated ({new_status.replace('_', ' ').title()})",
            f"Status changed to {new_status.replace('_', ' ').title()} by {ticket.updated_by_name}. Notes: {ticket.resolution_notes or 'None'}",
        )

    return _format_ticket(session, ticket)
