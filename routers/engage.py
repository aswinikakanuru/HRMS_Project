from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, select

from database import get_session
from dependencies.auth import get_current_employee, get_current_user
from models.department import Department
from models.employee import Employee
from models.engage import EngageLike, EngagePollOption, EngagePollVote, EngagePost
from models.notification import Notification
from models.user import User
from schemas.engage import (
    EngagePollOptionResponse,
    EngagePostCreate,
    EngagePostResponse,
    EngagePostUpdate,
    EngageVoteRequest,
)

router = APIRouter(prefix="/engage", tags=["Dashboard Engage (Post, Poll, Praise)"])

ALLOWED_POST_TYPES = {"post", "poll", "praise", "article"}
ALLOWED_ANNOUNCEMENT_TYPES = {
    "General",
    "Company News",
    "Policy Update",
    "Event",
    "IT / System Notice",
    "Holiday / Celebration",
}
ALLOWED_ANNOUNCEMENT_STATUSES = {"active", "draft", "archived"}


def _format_engage_post(
    session: Session,
    post: EngagePost,
    current_emp_id: Optional[int],
    current_user_role: str,
) -> EngagePostResponse:
    author = session.get(Employee, post.author_employee_id)
    author_user = session.get(User, author.user_id) if (author and author.user_id) else None
    author_dept = session.get(Department, author.department_id) if (author and author.department_id) else None
    recipient = session.get(Employee, post.praise_recipient_id) if post.praise_recipient_id else None

    options_out: list[EngagePollOptionResponse] = []
    total_votes = 0
    if post.post_type == "poll":
        opts = session.exec(
            select(EngagePollOption)
            .where(EngagePollOption.post_id == post.id)
            .order_by(EngagePollOption.id)
        ).all()
        votes = session.exec(select(EngagePollVote).where(EngagePollVote.post_id == post.id)).all()
        total_votes = len(votes)
        counts: dict[int, int] = {}
        my_vote_opt_id: Optional[int] = None
        for v in votes:
            counts[v.option_id] = counts.get(v.option_id, 0) + 1
            if current_emp_id and v.employee_id == current_emp_id:
                my_vote_opt_id = v.option_id
        for opt in opts:
            vc = counts.get(opt.id, 0)
            pct = round((vc / total_votes) * 100.0, 1) if total_votes > 0 else 0.0
            options_out.append(
                EngagePollOptionResponse(
                    id=opt.id,
                    option_text=opt.option_text,
                    votes_count=vc,
                    percentage=pct,
                    selected_by_me=(opt.id == my_vote_opt_id),
                )
            )

    likes = session.exec(select(EngageLike).where(EngageLike.post_id == post.id)).all()
    liked_by_me = any(lk.employee_id == current_emp_id for lk in likes) if current_emp_id else False
    can_delete = bool(
        (current_emp_id and post.author_employee_id == current_emp_id)
        or current_user_role in {"Admin", "HR"}
    )

    return EngagePostResponse(
        id=post.id,
        post_type=post.post_type,
        title=getattr(post, "title", None),
        announcement_type=getattr(post, "announcement_type", None) or "General",
        status=getattr(post, "status", None) or "active",
        content=post.content,
        author_employee_id=post.author_employee_id,
        author_name=f"{author.firstname} {author.lastname}".strip() if author else f"Emp {post.author_employee_id}",
        author_role=(author_user.leadership_title or author_user.role) if author_user else "Employee",
        author_department=author_dept.name if author_dept else None,
        author_location=getattr(author, "location", None) if author else None,
        author_profile_pic=author.profile_pic if author else None,
        praise_recipient_id=post.praise_recipient_id,
        praise_recipient_name=f"{recipient.firstname} {recipient.lastname}".strip() if recipient else None,
        praise_recipient_profile_pic=recipient.profile_pic if recipient else None,
        praise_badge=post.praise_badge,
        options=options_out,
        total_votes=total_votes,
        likes_count=len(likes),
        liked_by_me=liked_by_me,
        can_delete=can_delete,
        created_at=post.created_at,
    )


@router.get("/feed", response_model=list[EngagePostResponse])
def get_engage_feed(
    post_type: Optional[str] = Query(None, description="Optional filter: post, poll, or praise"),
    limit: int = Query(50, ge=1, le=100),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    query = select(EngagePost)
    if post_type:
        clean_type = post_type.strip().lower()
        if clean_type not in ALLOWED_POST_TYPES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid post_type")
        query = query.where(EngagePost.post_type == clean_type)
    rows = session.exec(query.order_by(EngagePost.created_at.desc(), EngagePost.id.desc())).all()
    is_mod = current_user.role in {"Admin", "HR"}
    visible = [
        p for p in rows
        if (getattr(p, "status", "active") or "active") != "draft"
        or p.author_employee_id == current_emp.id
        or is_mod
    ][:limit]
    return [
        _format_engage_post(session, p, current_emp.id, current_user.role)
        for p in visible
    ]


@router.post("/posts", response_model=EngagePostResponse, status_code=status.HTTP_201_CREATED)
def create_engage_post(
    payload: EngagePostCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    ptype = (payload.post_type or "").strip().lower()
    if ptype not in ALLOWED_POST_TYPES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="post_type must be post, poll, praise, or article")

    content = (payload.content or "").strip()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Content cannot be empty")

    clean_options: list[str] = []
    if ptype == "poll":
        raw_opts = payload.options or []
        clean_options = [o.strip() for o in raw_opts if o and o.strip()]
        if len(clean_options) < 2:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A poll needs at least 2 options")
        if len(clean_options) > 5:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A poll can have at most 5 options")

    recipient: Optional[Employee] = None
    badge: Optional[str] = None
    if ptype == "praise":
        if not payload.praise_recipient_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Select a colleague to praise")
        recipient = session.get(Employee, payload.praise_recipient_id)
        if not recipient:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Praised employee not found")
        badge = (payload.praise_badge or "Team Player").strip()

    clean_title = payload.title.strip() if payload.title and payload.title.strip() else None
    clean_ann_type = (
        payload.announcement_type.strip()
        if payload.announcement_type and payload.announcement_type.strip() in ALLOWED_ANNOUNCEMENT_TYPES
        else "General"
    )
    clean_status = (payload.status or "active").strip().lower()
    if clean_status not in ALLOWED_ANNOUNCEMENT_STATUSES:
        clean_status = "active"

    post = EngagePost(
        author_employee_id=current_emp.id,
        post_type=ptype,
        title=clean_title,
        announcement_type=clean_ann_type,
        status=clean_status,
        content=content,
        praise_recipient_id=recipient.id if recipient else None,
        praise_badge=badge,
    )
    session.add(post)
    session.commit()
    session.refresh(post)

    for opt_text in clean_options:
        session.add(EngagePollOption(post_id=post.id, option_text=opt_text))

    if ptype == "praise" and recipient and recipient.user_id and recipient.id != current_emp.id:
        sender_name = f"{current_emp.firstname} {current_emp.lastname}".strip()
        session.add(
            Notification(
                user_id=recipient.user_id,
                title=f"Praise Received · {badge}",
                message=f"{sender_name} praised you: {content[:120]}",
                type="praise",
            )
        )

    session.commit()
    return _format_engage_post(session, post, current_emp.id, current_user.role)


@router.patch("/posts/{post_id}", response_model=EngagePostResponse)
def update_engage_post(
    post_id: int,
    payload: EngagePostUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    post = session.get(EngagePost, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.author_employee_id != current_emp.id and current_user.role not in {"Admin", "HR"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted to update this post")

    if payload.title is not None:
        post.title = payload.title.strip() or None
    if payload.announcement_type is not None and payload.announcement_type.strip() in ALLOWED_ANNOUNCEMENT_TYPES:
        post.announcement_type = payload.announcement_type.strip()
    if payload.status is not None:
        st = payload.status.strip().lower()
        if st not in ALLOWED_ANNOUNCEMENT_STATUSES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid announcement status")
        post.status = st
    if payload.content is not None:
        clean_c = payload.content.strip()
        if not clean_c:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Content cannot be empty")
        post.content = clean_c

    session.add(post)
    session.commit()
    session.refresh(post)
    return _format_engage_post(session, post, current_emp.id, current_user.role)


@router.post("/posts/{post_id}/vote", response_model=EngagePostResponse)
def vote_on_poll(
    post_id: int,
    payload: EngageVoteRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    post = session.get(EngagePost, post_id)
    if not post or post.post_type != "poll":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poll not found")

    opt = session.get(EngagePollOption, payload.option_id)
    if not opt or opt.post_id != post_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid poll option")

    existing = session.exec(
        select(EngagePollVote).where(
            EngagePollVote.post_id == post_id,
            EngagePollVote.employee_id == current_emp.id,
        )
    ).first()
    if existing:
        existing.option_id = payload.option_id
        session.add(existing)
    else:
        session.add(EngagePollVote(post_id=post_id, option_id=payload.option_id, employee_id=current_emp.id))
    session.commit()
    return _format_engage_post(session, post, current_emp.id, current_user.role)


@router.post("/posts/{post_id}/like", response_model=EngagePostResponse)
def toggle_like_post(
    post_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    post = session.get(EngagePost, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    existing = session.exec(
        select(EngageLike).where(
            EngageLike.post_id == post_id,
            EngageLike.employee_id == current_emp.id,
        )
    ).first()
    if existing:
        session.delete(existing)
    else:
        session.add(EngageLike(post_id=post_id, employee_id=current_emp.id))
    session.commit()
    return _format_engage_post(session, post, current_emp.id, current_user.role)


@router.delete("/posts/{post_id}")
def delete_engage_post(
    post_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    post = session.get(EngagePost, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.author_employee_id != current_emp.id and current_user.role not in {"Admin", "HR"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted to delete this post")

    for v in session.exec(select(EngagePollVote).where(EngagePollVote.post_id == post_id)).all():
        session.delete(v)
    for o in session.exec(select(EngagePollOption).where(EngagePollOption.post_id == post_id)).all():
        session.delete(o)
    for lk in session.exec(select(EngageLike).where(EngageLike.post_id == post_id)).all():
        session.delete(lk)
    session.delete(post)
    session.commit()
    return {"message": "Post deleted"}
