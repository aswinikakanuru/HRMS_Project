from typing import Optional
from fastapi import HTTPException, status
from sqlmodel import Session, select

from models.employee import Employee
from models.user import User
from services.notification_service import send_notification


def is_ceo_user(user: Optional[User]) -> bool:
    """CEO is main leadership; Directors are secondary leadership."""
    if not user or user.role != "Leadership":
        return False
    title = (user.leadership_title or "").lower()
    return "ceo" in title or "chief executive" in title or user.email.lower().startswith("ceo@")


def is_global_viewer(user: User) -> bool:
    return user.role in ["Admin", "HR"] or is_ceo_user(user)


def get_employee_user(session: Session, employee: Optional[Employee]) -> Optional[User]:
    if not employee or not employee.user_id:
        return None
    return session.get(User, employee.user_id)


def get_team_teammates(session: Session, target_emp: Optional[Employee]) -> list[Employee]:
    """
    Return active employees who belong to target_emp's team (excluding target_emp):
    - Reporting manager (target_emp.manager_id)
    - Direct reportees (e.manager_id == target_emp.id)
    - Peers with same reporting manager
    - Teammates in same department or same project
    Employees in unrelated teams/departments/projects are excluded.
    """
    if not target_emp or target_emp.id is None:
        return []

    all_emps = session.exec(
        select(Employee).where(Employee.employee_status == "active")
    ).all()
    target_proj = (getattr(target_emp, "project_name", None) or "").strip().lower()

    teammates: list[Employee] = []
    for emp in all_emps:
        if emp.id == target_emp.id:
            continue
        emp_proj = (getattr(emp, "project_name", None) or "").strip().lower()
        same_manager = target_emp.manager_id is not None and (
            emp.id == target_emp.manager_id or emp.manager_id == target_emp.manager_id
        )
        is_direct_report = emp.manager_id == target_emp.id
        same_dept = target_emp.department_id is not None and emp.department_id == target_emp.department_id
        same_proj = bool(target_proj and emp_proj == target_proj)
        if same_manager or is_direct_report or same_dept or same_proj:
            teammates.append(emp)
    return teammates


def get_visible_employee_ids(
    session: Session,
    current_user: User,
    current_emp: Optional[Employee],
) -> Optional[list[int]]:
    """
    Return list of visible Employee IDs for scoped visibility, or None if global access.
    - CEO / Admin / HR -> None (all employees across departments & projects)
    - Director (non-CEO Leadership) -> self + reporting subtree + department/project
    - Manager (Reporting Manager) -> strictly self + direct and indirect reportees under them
    - Employee -> self + teammates in same Project / Department (+ same manager)
    """
    if is_global_viewer(current_user):
        return None

    all_emps = session.exec(select(Employee)).all()
    if not current_emp:
        return []

    def _subtree_ids(root_id: int) -> set[int]:
        children_map: dict[Optional[int], list[int]] = {}
        for emp in all_emps:
            children_map.setdefault(emp.manager_id, []).append(emp.id)
        seen: set[int] = {root_id}
        queue = [root_id]
        while queue:
            cur = queue.pop(0)
            for ch_id in children_map.get(cur, []):
                if ch_id not in seen:
                    seen.add(ch_id)
                    queue.append(ch_id)
        return seen

    if current_user.role == "Manager":
        return list(_subtree_ids(current_emp.id))

    my_proj = (getattr(current_emp, "project_name", None) or "").strip().lower()

    if current_user.role == "Leadership":
        visible = _subtree_ids(current_emp.id)
        for e in all_emps:
            if (current_emp.department_id is not None and e.department_id == current_emp.department_id) or (
                my_proj and (getattr(e, "project_name", None) or "").strip().lower() == my_proj
            ):
                visible.add(e.id)
        return list(visible)

    visible_emp_ids: set[int] = {current_emp.id}
    for e in all_emps:
        e_proj = (getattr(e, "project_name", None) or "").strip().lower()
        if (
            (current_emp.department_id is not None and e.department_id == current_emp.department_id)
            or (my_proj and e_proj == my_proj)
            or (current_emp.manager_id is not None and e.manager_id == current_emp.manager_id)
        ):
            visible_emp_ids.add(e.id)
    return list(visible_emp_ids)


def get_initial_approval_state(
    session: Session,
    requester_user: Optional[User],
    requester_emp: Employee,
    manager_only: bool = False,
) -> dict:
    """
    Approval routing:
    - Standard 5-role routing (manager_only=False):
      - Employee -> Tier 1 Manager (pending_manager), then Tier 2 HR (pending_hr)
      - Manager / HR -> Director or CEO (pending_leadership)
      - Admin -> Assigned Manager (pending_manager) or HR (pending_hr)
      - Director (Leadership non-CEO) -> CEO (pending_leadership)
      - CEO -> Auto-approved
    - Manager-only routing (manager_only=True, used for WFH):
      - Assigned Manager approves/rejects directly (hr_status='skipped'), else Leadership.
    """
    role = requester_user.role if requester_user else "Employee"

    if manager_only:
        if role == "Leadership" and is_ceo_user(requester_user):
            return {
                "status": "approved",
                "manager_status": "skipped",
                "hr_status": "skipped",
                "leadership_status": "approved",
            }
        if requester_emp.manager_id:
            return {
                "status": "pending_manager",
                "manager_status": "pending",
                "hr_status": "skipped",
                "leadership_status": "skipped",
            }
        return {
            "status": "pending_leadership",
            "manager_status": "skipped",
            "hr_status": "skipped",
            "leadership_status": "pending",
        }

    if role == "Employee":
        if requester_emp.manager_id:
            return {
                "status": "pending_manager",
                "manager_status": "pending",
                "hr_status": "pending",
                "leadership_status": "skipped",
            }
        return {
            "status": "pending_hr",
            "manager_status": "skipped",
            "hr_status": "pending",
            "leadership_status": "skipped",
        }

    if role in ["Manager", "HR"]:
        return {
            "status": "pending_leadership",
            "manager_status": "skipped",
            "hr_status": "skipped",
            "leadership_status": "pending",
        }

    if role == "Admin":
        # Admin requests go to assigned Manager (if assigned) or HR
        if requester_emp.manager_id:
            return {
                "status": "pending_manager",
                "manager_status": "pending",
                "hr_status": "pending",
                "leadership_status": "skipped",
            }
        return {
            "status": "pending_hr",
            "manager_status": "skipped",
            "hr_status": "pending",
            "leadership_status": "skipped",
        }

    if role == "Leadership":
        if is_ceo_user(requester_user):
            return {
                "status": "approved",
                "manager_status": "skipped",
                "hr_status": "skipped",
                "leadership_status": "approved",
            }
        return {
            "status": "pending_leadership",
            "manager_status": "skipped",
            "hr_status": "skipped",
            "leadership_status": "pending",
        }

    return {
        "status": "pending_manager",
        "manager_status": "pending",
        "hr_status": "skipped",
        "leadership_status": "skipped",
    }


def _get_assigned_hr_users(session: Session, requester_emp: Optional[Employee]) -> list[User]:
    """Return the employee's assigned individual HR user, or active HR users if unassigned."""
    if requester_emp and requester_emp.hr_id:
        hr_emp = session.get(Employee, requester_emp.hr_id)
        hr_u = get_employee_user(session, hr_emp)
        if hr_u and hr_u.is_active:
            return [hr_u]
        return []
    return session.exec(select(User).where(User.role == "HR", User.is_active == True)).all()


def notify_initial_approvers(
    session: Session,
    requester_user: Optional[User],
    requester_emp: Employee,
    initial_status: str,
    title: str,
    message: str,
) -> None:
    if initial_status == "pending_manager" and requester_emp.manager_id:
        mgr = session.get(Employee, requester_emp.manager_id)
        if mgr and mgr.user_id:
            send_notification(session, mgr.user_id, title, message)
    elif initial_status == "pending_hr":
        hr_users = _get_assigned_hr_users(session, requester_emp)
        for hr_u in hr_users:
            send_notification(session, hr_u.id, title, message)
        # If Admin requested and no HR user exists yet, notify Managers
        if requester_user and requester_user.role == "Admin" and not hr_users:
            for mgr_u in session.exec(select(User).where(User.role == "Manager", User.is_active == True)).all():
                send_notification(session, mgr_u.id, title, message)
    elif initial_status == "pending_leadership":
        notified = False
        if requester_emp.manager_id:
            mgr = session.get(Employee, requester_emp.manager_id)
            mgr_u = get_employee_user(session, mgr)
            if mgr_u and mgr_u.role == "Leadership":
                send_notification(session, mgr_u.id, title, message)
                notified = True
        if not notified:
            for leader in session.exec(select(User).where(User.role == "Leadership", User.is_active == True)).all():
                if is_ceo_user(leader):
                    send_notification(session, leader.id, title, message)
                    break


def process_tier_review(
    session: Session,
    req_obj,
    requester_emp: Employee,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
    raw_action: str,
    comments: Optional[str],
    request_label: str,
    manager_only: bool = False,
) -> tuple[str, str]:
    clean_action = raw_action.lower().strip()
    if clean_action in ["approve", "approved"]:
        action = "approved"
    elif clean_action in ["reject", "rejected"]:
        action = "rejected"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Action must be 'approved' or 'rejected'",
        )

    if req_obj.status in ["approved", "rejected"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Request is already {req_obj.status}.",
        )

    requester_user = get_employee_user(session, requester_emp)
    if requester_user and requester_user.id == reviewer_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot approve or reject your own request.",
        )

    curr_status = req_obj.status
    reviewer_role = reviewer_user.role
    is_admin_req = requester_user is not None and requester_user.role == "Admin"

    if curr_status == "pending_manager":
        is_assigned_mgr = reviewer_emp is not None and requester_emp.manager_id == reviewer_emp.id
        is_assigned_hr_for_admin = (
            requester_emp.hr_id is None
            or (reviewer_emp is not None and requester_emp.hr_id == reviewer_emp.id)
        )
        can_hr_review_admin = (not manager_only) and is_admin_req and reviewer_role == "HR" and is_assigned_hr_for_admin
        if not (is_assigned_mgr or can_hr_review_admin):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned reporting manager can review WFH requests." if manager_only else "Only the assigned reporting manager can review at Tier 1.",
            )
        level = "hr" if can_hr_review_admin else "manager"
        if can_hr_review_admin:
            req_obj.hr_status = action
            req_obj.hr_comments = comments or f"{action.capitalize()} by HR"
        else:
            req_obj.manager_status = action
            req_obj.manager_comments = comments or f"{action.capitalize()} by manager"

        if action == "rejected":
            req_obj.status = "rejected"
            if request_label == "Leave" and level != "hr":
                for hr_u in _get_assigned_hr_users(session, requester_emp):
                    if hr_u.id != reviewer_user.id:
                        send_notification(
                            session,
                            hr_u.id,
                            "Leave Rejected by Manager",
                            f"{requester_emp.firstname} {requester_emp.lastname}'s Leave request was rejected by {reviewer_user.name}. Comments: {comments or 'None'}",
                        )
        elif (not manager_only) and requester_user and requester_user.role == "Employee":
            req_obj.status = "pending_hr"
            req_obj.hr_status = "pending"
            for hr_u in _get_assigned_hr_users(session, requester_emp):
                send_notification(
                    session,
                    hr_u.id,
                    f"Tier 2 HR Approval Required: {request_label}",
                    f"Manager approved {requester_emp.firstname} {requester_emp.lastname}'s {request_label}. Final HR sign-off needed.",
                )
        else:
            req_obj.status = "approved"

    elif curr_status == "pending_hr":
        if manager_only:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned reporting manager can review WFH requests.",
            )
        can_mgr_review_unassigned_admin = (
            is_admin_req and requester_emp.manager_id is None and reviewer_role == "Manager"
        )
        is_assigned_mgr = reviewer_emp is not None and requester_emp.manager_id == reviewer_emp.id
        is_assigned_hr = (
            reviewer_role == "HR"
            and (
                requester_emp.hr_id is None
                or (reviewer_emp is not None and requester_emp.hr_id == reviewer_emp.id)
            )
        )
        if not (is_assigned_hr or is_ceo_user(reviewer_user) or can_mgr_review_unassigned_admin or (is_admin_req and is_assigned_mgr)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned individual HR or CEO can review at Tier 2.",
            )
        level = "manager" if (can_mgr_review_unassigned_admin or is_assigned_mgr) else "hr"
        if level == "manager":
            req_obj.manager_status = action
            req_obj.manager_comments = comments or f"{action.capitalize()} by manager"
        else:
            req_obj.hr_status = action
            req_obj.hr_comments = comments or f"{action.capitalize()} by HR"
        req_obj.status = action

    elif curr_status == "pending_leadership":
        is_ceo = is_ceo_user(reviewer_user)
        is_assigned_dir = (
            reviewer_role == "Leadership"
            and reviewer_emp is not None
            and (
                requester_emp.manager_id == reviewer_emp.id
                or (
                    reviewer_emp.department_id is not None
                    and requester_emp.department_id == reviewer_emp.department_id
                )
            )
        )
        if not (is_ceo or is_assigned_dir):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned Director or CEO can review this request.",
            )
        level = "leadership"
        req_obj.leadership_status = action
        req_obj.leadership_comments = comments or f"{action.capitalize()} by leadership"
        req_obj.status = action
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported status: {curr_status}")

    if req_obj.status in ["approved", "rejected"] and requester_user:
        send_notification(
            session,
            requester_user.id,
            f"{request_label} {req_obj.status.capitalize()}",
            f"Your {request_label} request was {req_obj.status}. Comments: {comments or 'None'}",
        )

    return req_obj.status, level


def filter_pending_for_reviewer(
    session: Session,
    requests: list,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
    manager_only: bool = False,
) -> list:
    """Filter pending requests strictly by reviewer's role & assigned hierarchy."""
    emp_map = {e.id: e for e in session.exec(select(Employee)).all()}
    user_map = {u.id: u for u in session.exec(select(User)).all()}
    is_ceo = is_ceo_user(reviewer_user)
    role = reviewer_user.role

    filtered = []
    for req in requests:
        if req.status not in ["pending_manager", "pending_hr", "pending_leadership"]:
            continue
        if reviewer_emp and req.employee_id == reviewer_emp.id:
            continue

        req_emp = emp_map.get(req.employee_id)
        req_user = user_map.get(req_emp.user_id) if req_emp and req_emp.user_id else None
        is_admin_req = req_user is not None and req_user.role == "Admin"

        is_assigned_mgr = (
            reviewer_emp is not None
            and req_emp is not None
            and req_emp.manager_id == reviewer_emp.id
        )

        if manager_only:
            if req.status == "pending_manager" and is_assigned_mgr:
                filtered.append(req)
            elif req.status == "pending_leadership":
                if is_ceo:
                    filtered.append(req)
                elif role == "Leadership" and not (req_user and req_user.role == "Leadership"):
                    in_scope = (
                        reviewer_emp is not None
                        and req_emp is not None
                        and (
                            req_emp.manager_id == reviewer_emp.id
                            or (
                                reviewer_emp.department_id is not None
                                and req_emp.department_id == reviewer_emp.department_id
                            )
                        )
                    )
                    if in_scope:
                        filtered.append(req)
            continue

        if is_ceo:
            if req.status == "pending_leadership" or (req.status == "pending_manager" and is_assigned_mgr):
                filtered.append(req)
        elif role == "Admin":
            # Admin reviews only employees directly reporting to them
            if req.status == "pending_manager" and is_assigned_mgr:
                filtered.append(req)
        elif role == "Leadership":
            is_director_req = req_user and req_user.role == "Leadership"
            if is_director_req:
                continue
            in_scope = (
                reviewer_emp is not None
                and req_emp is not None
                and (
                    req_emp.manager_id == reviewer_emp.id
                    or (
                        reviewer_emp.department_id is not None
                        and req_emp.department_id == reviewer_emp.department_id
                    )
                )
            )
            if (req.status == "pending_leadership" and in_scope) or (req.status == "pending_manager" and is_assigned_mgr):
                filtered.append(req)
        elif role == "HR":
            hr_matches = (
                req_emp is not None
                and (
                    (req_emp.hr_id is not None and reviewer_emp is not None and req_emp.hr_id == reviewer_emp.id)
                    or req_emp.hr_id is None
                )
            )
            if (req.status == "pending_hr" and hr_matches) or (
                is_admin_req and req.status == "pending_manager" and hr_matches
            ) or (req.status == "pending_manager" and is_assigned_mgr):
                filtered.append(req)
        elif role == "Manager":
            if (req.status == "pending_manager" and is_assigned_mgr) or (
                is_admin_req and req.status == "pending_hr" and req_emp is not None and req_emp.manager_id is None
            ):
                filtered.append(req)

    return filtered


def filter_hr_awaiting_manager(
    session: Session,
    requests: list,
    reviewer_user: User,
    reviewer_emp: Optional[Employee],
) -> list:
    """Return pending_manager requests for employees whose individual HR is reviewer_emp."""
    if reviewer_user.role != "HR" or not reviewer_emp:
        return []
    emp_map = {e.id: e for e in session.exec(select(Employee)).all()}
    out = []
    for req in requests:
        if req.status != "pending_manager" or req.employee_id == reviewer_emp.id:
            continue
        req_emp = emp_map.get(req.employee_id)
        if req_emp and req_emp.hr_id == reviewer_emp.id:
            out.append(req)
    return out
