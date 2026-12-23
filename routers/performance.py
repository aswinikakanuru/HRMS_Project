from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, select

from database import get_session
from dependencies.auth import get_current_employee, get_current_user
from models.department import Department
from models.employee import Employee
from models.notification import Notification
from models.performance import (
    PerformanceFeedback,
    PerformanceGoal,
    PerformanceMeeting,
    PerformanceReview,
)
from models.user import User
from schemas.performance import (
    FeedbackCreate,
    FeedbackResponse,
    GoalCreate,
    GoalResponse,
    GoalUpdate,
    ManagerReviewEvaluate,
    MeetingCreate,
    MeetingResponse,
    MeetingUpdate,
    PerformanceSummaryResponse,
    ReviewResponse,
    SelfReviewSubmit,
)

router = APIRouter(prefix="/performance", tags=["Performance & Appraisals"])

ALLOWED_GOAL_CATEGORIES = {"Goal", "KPI", "Skill Development", "Project Delivery"}
ALLOWED_GOAL_STATUSES = {"not_started", "on_track", "needs_attention", "completed"}
ALLOWED_FEEDBACK_TYPES = {"Appreciation", "Coaching", "Growth Suggestion"}
ALLOWED_MEETING_TYPES = {"Weekly Sync", "Goal Check-in", "Mentorship", "Review Follow-up"}
ALLOWED_MEETING_MODES = {"In Person", "Online Meeting"}
ALLOWED_MEETING_STATUSES = {"upcoming", "pending", "completed", "cancelled"}
ELEVATED_ROLES = {"Admin", "HR", "Leadership"}
RATING_LABELS = {
    5: "Outstanding (5/5)",
    4: "Exceeds Expectations (4/5)",
    3: "Meets Expectations (3/5)",
    2: "Needs Improvement (2/5)",
    1: "Unsatisfactory (1/5)",
}


def _full_name(emp: Optional[Employee], user: Optional[User] = None) -> str:
    if emp:
        return f"{emp.firstname} {emp.lastname}".strip()
    if user:
        return user.name
    return "Employee"


def _team_employee_ids(session: Session, current_user: User, current_emp: Employee) -> set[int]:
    if current_user.role in ELEVATED_ROLES:
        emps = session.exec(select(Employee).where(Employee.employee_status == "active")).all()
        return {e.id for e in emps}
    if current_user.role == "Manager":
        reports = session.exec(
            select(Employee).where(
                Employee.manager_id == current_emp.id,
                Employee.employee_status == "active",
            )
        ).all()
        return {e.id for e in reports}
    return set()


def _can_manage_target(
    session: Session,
    current_user: User,
    current_emp: Employee,
    target_emp_id: int,
) -> bool:
    if target_emp_id == current_emp.id:
        return True
    if current_user.role in ELEVATED_ROLES:
        return True
    if current_user.role == "Manager":
        target = session.get(Employee, target_emp_id)
        return bool(target and target.manager_id == current_emp.id)
    return False


def _format_goal(session: Session, goal: PerformanceGoal) -> GoalResponse:
    emp = session.get(Employee, goal.employee_id)
    dept = session.get(Department, emp.department_id) if (emp and emp.department_id) else None
    creator = session.get(User, goal.created_by_user_id)
    return GoalResponse(
        id=goal.id,
        employee_id=goal.employee_id,
        employee_name=_full_name(emp),
        employee_code=emp.employee_code if emp else "",
        department_name=dept.name if dept else None,
        created_by_user_id=goal.created_by_user_id,
        created_by_name=creator.name if creator else "User",
        title=goal.title,
        description=goal.description,
        category=goal.category,
        cycle_label=goal.cycle_label,
        weightage=goal.weightage,
        progress=goal.progress,
        status=goal.status,
        due_date=goal.due_date,
        created_at=goal.created_at,
        updated_at=goal.updated_at,
    )


def _format_review(session: Session, rev: PerformanceReview) -> ReviewResponse:
    emp = session.get(Employee, rev.employee_id)
    dept = session.get(Department, emp.department_id) if (emp and emp.department_id) else None
    reviewer = session.get(User, rev.reviewer_user_id) if rev.reviewer_user_id else None
    return ReviewResponse(
        id=rev.id,
        employee_id=rev.employee_id,
        employee_name=_full_name(emp),
        employee_code=emp.employee_code if emp else "",
        department_name=dept.name if dept else None,
        reviewer_user_id=rev.reviewer_user_id,
        reviewer_name=reviewer.name if reviewer else None,
        cycle_label=rev.cycle_label,
        self_rating=rev.self_rating,
        self_comments=rev.self_comments,
        self_submitted_at=rev.self_submitted_at,
        manager_rating=rev.manager_rating,
        manager_feedback=rev.manager_feedback,
        final_rating=rev.final_rating,
        status=rev.status,
        reviewed_at=rev.reviewed_at,
        created_at=rev.created_at,
    )


def _format_feedback(session: Session, fb: PerformanceFeedback) -> FeedbackResponse:
    to_emp = session.get(Employee, fb.to_employee_id)
    from_user = session.get(User, fb.from_user_id)
    return FeedbackResponse(
        id=fb.id,
        to_employee_id=fb.to_employee_id,
        to_employee_name=_full_name(to_emp),
        to_employee_code=to_emp.employee_code if to_emp else "",
        from_user_id=fb.from_user_id,
        from_user_name=from_user.name if from_user else "Colleague",
        feedback_type=fb.feedback_type,
        message=fb.message,
        rating=fb.rating,
        created_at=fb.created_at,
    )


@router.get("/summary", response_model=PerformanceSummaryResponse)
def get_performance_summary(
    cycle_label: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    goal_query = select(PerformanceGoal).where(PerformanceGoal.employee_id == current_emp.id)
    if cycle_label:
        goal_query = goal_query.where(PerformanceGoal.cycle_label == cycle_label)
    my_goals = session.exec(goal_query).all()

    total_goals = len(my_goals)
    completed_goals = sum(1 for g in my_goals if g.status == "completed" or g.progress >= 100)
    avg_progress = round(sum(g.progress for g in my_goals) / total_goals, 1) if total_goals > 0 else 0.0

    my_reviews = session.exec(
        select(PerformanceReview)
        .where(PerformanceReview.employee_id == current_emp.id)
        .order_by(PerformanceReview.reviewed_at.desc(), PerformanceReview.created_at.desc())
    ).all()
    rated = next((r for r in my_reviews if r.manager_rating is not None), None)

    fb_count = len(
        session.exec(
            select(PerformanceFeedback).where(PerformanceFeedback.to_employee_id == current_emp.id)
        ).all()
    )

    team_ids = _team_employee_ids(session, current_user, current_emp)
    team_ids.discard(current_emp.id)
    pending_team_reviews = 0
    if team_ids:
        pending_team_reviews = len(
            session.exec(
                select(PerformanceReview).where(
                    PerformanceReview.employee_id.in_(team_ids),
                    PerformanceReview.status == "pending_review",
                )
            ).all()
        )

    return PerformanceSummaryResponse(
        avg_goal_progress=avg_progress,
        total_goals=total_goals,
        completed_goals=completed_goals,
        latest_manager_rating=rated.manager_rating if rated else None,
        latest_final_rating=rated.final_rating if rated else None,
        latest_cycle=rated.cycle_label if rated else (my_reviews[0].cycle_label if my_reviews else None),
        feedback_received_count=fb_count,
        pending_team_reviews_count=pending_team_reviews,
    )


@router.get("/goals", response_model=list[GoalResponse])
def list_goals(
    scope: str = Query(default="mine"),
    cycle_label: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if scope == "team":
        if current_user.role not in ELEVATED_ROLES and current_user.role != "Manager":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only managers/HR/Admin can view team goals.")
        team_ids = _team_employee_ids(session, current_user, current_emp)
        team_ids.discard(current_emp.id)
        if not team_ids:
            return []
        query = select(PerformanceGoal).where(PerformanceGoal.employee_id.in_(team_ids))
    elif scope == "department":
        if not current_emp.department_id:
            dept_emp_ids = {current_emp.id}
        else:
            dept_emps = session.exec(
                select(Employee).where(
                    Employee.department_id == current_emp.department_id,
                    Employee.employee_status == "active",
                )
            ).all()
            dept_emp_ids = {e.id for e in dept_emps} or {current_emp.id}
        query = select(PerformanceGoal).where(PerformanceGoal.employee_id.in_(dept_emp_ids))
    elif scope == "company":
        active_emps = session.exec(select(Employee).where(Employee.employee_status == "active")).all()
        active_ids = {e.id for e in active_emps} or {current_emp.id}
        query = select(PerformanceGoal).where(PerformanceGoal.employee_id.in_(active_ids))
    else:
        query = select(PerformanceGoal).where(PerformanceGoal.employee_id == current_emp.id)

    if cycle_label:
        query = query.where(PerformanceGoal.cycle_label == cycle_label)
    goals = session.exec(query.order_by(PerformanceGoal.updated_at.desc(), PerformanceGoal.id.desc())).all()
    return [_format_goal(session, g) for g in goals]


@router.post("/goals", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: GoalCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    target_emp_id = payload.employee_id or current_emp.id
    target_emp = session.get(Employee, target_emp_id)
    if not target_emp or target_emp.employee_status != "active":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target employee not found.")

    if not _can_manage_target(session, current_user, current_emp, target_emp_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to assign goals to this employee.")

    category = payload.category if payload.category in ALLOWED_GOAL_CATEGORIES else "Goal"
    derived_status = payload.status if payload.status in ALLOWED_GOAL_STATUSES else (
        "completed" if payload.progress >= 100 else ("not_started" if payload.progress == 0 else "on_track")
    )

    goal = PerformanceGoal(
        employee_id=target_emp_id,
        created_by_user_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        category=category,
        cycle_label=payload.cycle_label.strip() or "Q4 2026",
        weightage=payload.weightage,
        progress=payload.progress,
        status=derived_status,
        due_date=payload.due_date,
    )
    session.add(goal)
    session.commit()
    session.refresh(goal)

    if target_emp.user_id and target_emp.user_id != current_user.id:
        session.add(
            Notification(
                user_id=target_emp.user_id,
                title="New Performance Goal Assigned",
                message=f"{current_user.name} assigned a performance goal '{goal.title}' ({goal.cycle_label}).",
            )
        )
        session.commit()

    return _format_goal(session, goal)


@router.patch("/goals/{goal_id}", response_model=GoalResponse)
def update_goal(
    goal_id: int,
    payload: GoalUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    goal = session.get(PerformanceGoal, goal_id)
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found.")

    if not _can_manage_target(session, current_user, current_emp, goal.employee_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to update this goal.")

    if payload.title is not None:
        goal.title = payload.title.strip()
    if payload.description is not None:
        goal.description = payload.description.strip() or None
    if payload.category is not None and payload.category in ALLOWED_GOAL_CATEGORIES:
        goal.category = payload.category
    if payload.cycle_label is not None:
        goal.cycle_label = payload.cycle_label.strip() or goal.cycle_label
    if payload.weightage is not None:
        goal.weightage = payload.weightage
    if payload.due_date is not None:
        goal.due_date = payload.due_date
    if payload.progress is not None:
        goal.progress = payload.progress
        if goal.progress >= 100:
            goal.status = "completed"
        elif payload.status is None and goal.status == "completed":
            goal.status = "on_track"
        elif payload.status is None and goal.progress > 0 and goal.status == "not_started":
            goal.status = "on_track"
    if payload.status is not None and payload.status in ALLOWED_GOAL_STATUSES:
        goal.status = payload.status
        if goal.status == "completed":
            goal.progress = 100

    goal.updated_at = datetime.now(timezone.utc)
    session.add(goal)
    session.commit()
    session.refresh(goal)
    return _format_goal(session, goal)


@router.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    goal = session.get(PerformanceGoal, goal_id)
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found.")

    if not _can_manage_target(session, current_user, current_emp, goal.employee_id) and goal.created_by_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to delete this goal.")

    session.delete(goal)
    session.commit()
    return {"message": "Goal deleted successfully."}


@router.get("/reviews", response_model=list[ReviewResponse])
def list_reviews(
    scope: str = Query(default="mine"),
    cycle_label: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if scope == "team":
        if current_user.role not in ELEVATED_ROLES and current_user.role != "Manager":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only managers/HR/Admin can view team reviews.")
        team_ids = _team_employee_ids(session, current_user, current_emp)
        team_ids.discard(current_emp.id)
        if not team_ids:
            return []
        query = select(PerformanceReview).where(PerformanceReview.employee_id.in_(team_ids))
    else:
        query = select(PerformanceReview).where(PerformanceReview.employee_id == current_emp.id)

    if cycle_label:
        query = query.where(PerformanceReview.cycle_label == cycle_label)
    reviews = session.exec(query.order_by(PerformanceReview.created_at.desc(), PerformanceReview.id.desc())).all()
    return [_format_review(session, r) for r in reviews]


@router.post("/reviews/self", response_model=ReviewResponse)
def submit_self_review(
    payload: SelfReviewSubmit,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    clean_cycle = payload.cycle_label.strip() or "Q4 2026"
    existing = session.exec(
        select(PerformanceReview).where(
            PerformanceReview.employee_id == current_emp.id,
            PerformanceReview.cycle_label == clean_cycle,
        )
    ).first()

    now = datetime.now(timezone.utc)
    if existing:
        existing.self_rating = payload.self_rating
        existing.self_comments = payload.self_comments.strip()
        existing.self_submitted_at = now
        if existing.status == "pending_self":
            existing.status = "pending_review"
        review = existing
    else:
        review = PerformanceReview(
            employee_id=current_emp.id,
            cycle_label=clean_cycle,
            self_rating=payload.self_rating,
            self_comments=payload.self_comments.strip(),
            self_submitted_at=now,
            status="pending_review",
        )
    session.add(review)
    session.commit()
    session.refresh(review)

    emp_name = _full_name(current_emp, current_user)
    notified_user_ids: set[int] = set()
    if current_emp.manager_id:
        mgr = session.get(Employee, current_emp.manager_id)
        if mgr and mgr.user_id and mgr.user_id != current_user.id:
            notified_user_ids.add(mgr.user_id)
    if not notified_user_ids:
        hrs = session.exec(select(User).where(User.role == "HR", User.is_active == True)).all()
        for hr_u in hrs:
            if hr_u.id != current_user.id:
                notified_user_ids.add(hr_u.id)

    for uid in notified_user_ids:
        session.add(
            Notification(
                user_id=uid,
                title="Self Performance Review Submitted",
                message=f"{emp_name} submitted their {clean_cycle} self-review (Self Rating: {payload.self_rating}/5).",
            )
        )
    if notified_user_ids:
        session.commit()

    return _format_review(session, review)


@router.post("/reviews/evaluate", response_model=ReviewResponse)
def evaluate_employee_review(
    payload: ManagerReviewEvaluate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if current_user.role not in ELEVATED_ROLES and current_user.role != "Manager":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only managers, HR, Admin, or Leadership can evaluate performance reviews.")

    if payload.employee_id == current_emp.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot submit a manager evaluation for yourself.")

    target_emp = session.get(Employee, payload.employee_id)
    if not target_emp or target_emp.employee_status != "active":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target employee not found.")

    if not _can_manage_target(session, current_user, current_emp, payload.employee_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Managers can only evaluate their direct reports.")

    clean_cycle = payload.cycle_label.strip() or "Q4 2026"
    review = session.get(PerformanceReview, payload.review_id) if payload.review_id else None
    if review and review.employee_id != payload.employee_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Review does not match the specified employee.")

    if not review:
        review = session.exec(
            select(PerformanceReview).where(
                PerformanceReview.employee_id == payload.employee_id,
                PerformanceReview.cycle_label == clean_cycle,
            )
        ).first()

    now = datetime.now(timezone.utc)
    rating_label = RATING_LABELS.get(payload.manager_rating, f"{payload.manager_rating}/5")

    if review:
        review.reviewer_user_id = current_user.id
        review.manager_rating = payload.manager_rating
        review.manager_feedback = payload.manager_feedback.strip()
        review.final_rating = rating_label
        review.status = "completed"
        review.reviewed_at = now
    else:
        review = PerformanceReview(
            employee_id=payload.employee_id,
            reviewer_user_id=current_user.id,
            cycle_label=clean_cycle,
            manager_rating=payload.manager_rating,
            manager_feedback=payload.manager_feedback.strip(),
            final_rating=rating_label,
            status="completed",
            reviewed_at=now,
        )

    session.add(review)
    session.commit()
    session.refresh(review)

    if target_emp.user_id and target_emp.user_id != current_user.id:
        session.add(
            Notification(
                user_id=target_emp.user_id,
                title="Performance Review Completed",
                message=f"{current_user.name} completed your {review.cycle_label} performance evaluation: {rating_label}.",
            )
        )
        session.commit()

    return _format_review(session, review)


@router.get("/feedback", response_model=list[FeedbackResponse])
def list_feedback(
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    team_ids = _team_employee_ids(session, current_user, current_emp)
    all_fb = session.exec(
        select(PerformanceFeedback).order_by(PerformanceFeedback.created_at.desc(), PerformanceFeedback.id.desc())
    ).all()

    visible = []
    for fb in all_fb:
        if (
            fb.to_employee_id == current_emp.id
            or fb.from_user_id == current_user.id
            or current_user.role in ELEVATED_ROLES
            or fb.to_employee_id in team_ids
        ):
            visible.append(_format_feedback(session, fb))
    return visible


@router.post("/feedback", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
def send_feedback(
    payload: FeedbackCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if payload.to_employee_id == current_emp.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot send feedback to yourself.")

    target_emp = session.get(Employee, payload.to_employee_id)
    if not target_emp or target_emp.employee_status != "active":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target employee not found.")

    fb_type = payload.feedback_type if payload.feedback_type in ALLOWED_FEEDBACK_TYPES else "Appreciation"
    fb = PerformanceFeedback(
        to_employee_id=payload.to_employee_id,
        from_user_id=current_user.id,
        feedback_type=fb_type,
        message=payload.message.strip(),
        rating=payload.rating,
    )
    session.add(fb)
    session.commit()
    session.refresh(fb)

    if target_emp.user_id and target_emp.user_id != current_user.id:
        session.add(
            Notification(
                user_id=target_emp.user_id,
                title=f"New {fb_type} Feedback Received",
                message=f"{current_user.name} shared {fb_type.lower()} feedback with you: \"{fb.message[:120]}\"",
            )
        )
        session.commit()

    return _format_feedback(session, fb)


@router.get("/teammates")
def list_performance_teammates(
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    active_emps = session.exec(
        select(Employee).where(Employee.employee_status == "active").order_by(Employee.firstname, Employee.lastname)
    ).all()
    team_ids = _team_employee_ids(session, current_user, current_emp)
    out = []
    for e in active_emps:
        dept = session.get(Department, e.department_id) if e.department_id else None
        out.append({
            "id": e.id,
            "employee_code": e.employee_code,
            "full_name": _full_name(e),
            "department_name": dept.name if dept else None,
            "is_self": e.id == current_emp.id,
            "can_manage": (e.id == current_emp.id) or (current_user.role in ELEVATED_ROLES) or (e.id in team_ids),
        })
    return out


def _format_meeting(session: Session, m: PerformanceMeeting) -> MeetingResponse:
    org_emp = session.get(Employee, m.organizer_employee_id)
    part_emp = session.get(Employee, m.participant_employee_id)
    return MeetingResponse(
        id=m.id,
        organizer_employee_id=m.organizer_employee_id,
        organizer_name=_full_name(org_emp),
        organizer_code=org_emp.employee_code if org_emp else "",
        participant_employee_id=m.participant_employee_id,
        participant_name=_full_name(part_emp),
        participant_code=part_emp.employee_code if part_emp else "",
        title=m.title,
        meeting_type=m.meeting_type,
        meeting_mode=getattr(m, "meeting_mode", None) or "In Person",
        meeting_date=m.meeting_date,
        meeting_time=m.meeting_time,
        end_time=getattr(m, "end_time", None) or "12:00",
        agenda=m.agenda,
        notes=m.notes,
        status=m.status,
        created_at=m.created_at,
        updated_at=m.updated_at,
    )


@router.get("/meetings", response_model=list[MeetingResponse])
def list_meetings(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    query = select(PerformanceMeeting)
    if current_user.role not in ELEVATED_ROLES:
        team_ids = _team_employee_ids(session, current_user, current_emp)
        allowed_ids = team_ids | {current_emp.id}
        query = query.where(
            PerformanceMeeting.organizer_employee_id.in_(allowed_ids)
            | PerformanceMeeting.participant_employee_id.in_(allowed_ids)
        )
    if status_filter and status_filter in ALLOWED_MEETING_STATUSES:
        query = query.where(PerformanceMeeting.status == status_filter)

    rows = session.exec(
        query.order_by(PerformanceMeeting.meeting_date.asc(), PerformanceMeeting.meeting_time.asc(), PerformanceMeeting.id.desc())
    ).all()
    formatted = [_format_meeting(session, m) for m in rows]
    if q and q.strip():
        term = q.strip().lower()
        formatted = [
            item for item in formatted
            if term in item.title.lower()
            or term in item.meeting_type.lower()
            or term in item.organizer_name.lower()
            or term in item.participant_name.lower()
            or term in (item.agenda or "").lower()
        ]
    return formatted


@router.post("/meetings", response_model=MeetingResponse, status_code=status.HTTP_201_CREATED)
def schedule_meeting(
    payload: MeetingCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    if payload.participant_employee_id == current_emp.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please select another teammate or manager for a 1:1 meeting.")

    participant = session.get(Employee, payload.participant_employee_id)
    if not participant or participant.employee_status != "active":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant employee not found.")

    m_type = payload.meeting_type if payload.meeting_type in ALLOWED_MEETING_TYPES else "Weekly Sync"
    m_mode = payload.meeting_mode if payload.meeting_mode in ALLOWED_MEETING_MODES else "In Person"
    now_utc = datetime.now(timezone.utc)
    meeting = PerformanceMeeting(
        organizer_employee_id=current_emp.id,
        participant_employee_id=participant.id,
        title=payload.title.strip(),
        meeting_type=m_type,
        meeting_mode=m_mode,
        meeting_date=payload.meeting_date,
        meeting_time=(payload.meeting_time or "11:00").strip(),
        end_time=(payload.end_time or "12:00").strip(),
        agenda=payload.agenda.strip() if payload.agenda and payload.agenda.strip() else None,
        status="upcoming",
        created_at=now_utc,
        updated_at=now_utc,
    )
    session.add(meeting)
    session.commit()
    session.refresh(meeting)

    if participant.user_id and participant.user_id != current_user.id:
        session.add(
            Notification(
                user_id=participant.user_id,
                title=f"New 1:1 Meeting: {meeting.title}",
                message=f"{_full_name(current_emp, current_user)} scheduled a {m_type} on {meeting.meeting_date} at {meeting.meeting_time}.",
            )
        )
        session.commit()

    return _format_meeting(session, meeting)


@router.patch("/meetings/{meeting_id}", response_model=MeetingResponse)
def update_meeting(
    meeting_id: int,
    payload: MeetingUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    meeting = session.get(PerformanceMeeting, meeting_id)
    if not meeting:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="1:1 meeting not found.")

    is_involved = current_emp.id in {meeting.organizer_employee_id, meeting.participant_employee_id}
    is_manager_of_involved = (
        _can_manage_target(session, current_user, current_emp, meeting.organizer_employee_id)
        or _can_manage_target(session, current_user, current_emp, meeting.participant_employee_id)
    )
    if not is_involved and not is_manager_of_involved:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted to update this 1:1 meeting.")

    if payload.status is not None:
        if payload.status not in ALLOWED_MEETING_STATUSES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid meeting status.")
        meeting.status = payload.status
    if payload.notes is not None:
        meeting.notes = payload.notes.strip() or None
    if payload.agenda is not None:
        meeting.agenda = payload.agenda.strip() or None
    if payload.meeting_mode is not None and payload.meeting_mode in ALLOWED_MEETING_MODES:
        meeting.meeting_mode = payload.meeting_mode
    if payload.meeting_date is not None:
        meeting.meeting_date = payload.meeting_date
    if payload.meeting_time is not None:
        meeting.meeting_time = payload.meeting_time.strip() or meeting.meeting_time
    if payload.end_time is not None:
        meeting.end_time = payload.end_time.strip() or meeting.end_time

    meeting.updated_at = datetime.now(timezone.utc)
    session.add(meeting)
    session.commit()
    session.refresh(meeting)
    return _format_meeting(session, meeting)


@router.delete("/meetings/{meeting_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meeting(
    meeting_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    meeting = session.get(PerformanceMeeting, meeting_id)
    if not meeting:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="1:1 meeting not found.")

    if meeting.organizer_employee_id != current_emp.id and current_user.role not in ELEVATED_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the organizer or HR/Admin can delete this meeting.")

    session.delete(meeting)
    session.commit()
