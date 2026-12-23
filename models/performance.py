from datetime import date, datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


class PerformanceGoal(SQLModel, table=True):
    __tablename__ = "performance_goals"

    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    created_by_user_id: int = Field(foreign_key="users.id", index=True)
    title: str
    description: Optional[str] = Field(default=None)
    category: str = Field(default="Goal")  # Goal | KPI | Skill Development | Project Delivery
    cycle_label: str = Field(default="Q4 2026", index=True)
    weightage: int = Field(default=25)
    progress: int = Field(default=0)
    status: str = Field(default="on_track")  # not_started | on_track | needs_attention | completed
    due_date: Optional[date] = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PerformanceReview(SQLModel, table=True):
    __tablename__ = "performance_reviews"

    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    reviewer_user_id: Optional[int] = Field(default=None, foreign_key="users.id", index=True)
    cycle_label: str = Field(default="Q4 2026", index=True)
    self_rating: Optional[int] = Field(default=None)
    self_comments: Optional[str] = Field(default=None)
    self_submitted_at: Optional[datetime] = Field(default=None)
    manager_rating: Optional[int] = Field(default=None)
    manager_feedback: Optional[str] = Field(default=None)
    final_rating: Optional[str] = Field(default=None)
    status: str = Field(default="pending_self")  # pending_self | pending_review | completed
    reviewed_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PerformanceFeedback(SQLModel, table=True):
    __tablename__ = "performance_feedback"

    id: Optional[int] = Field(default=None, primary_key=True)
    to_employee_id: int = Field(foreign_key="employees.id", index=True)
    from_user_id: int = Field(foreign_key="users.id", index=True)
    feedback_type: str = Field(default="Appreciation")  # Appreciation | Coaching | Growth Suggestion
    message: str
    rating: Optional[int] = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PerformanceMeeting(SQLModel, table=True):
    __tablename__ = "performance_meetings"

    id: Optional[int] = Field(default=None, primary_key=True)
    organizer_employee_id: int = Field(foreign_key="employees.id", index=True)
    participant_employee_id: int = Field(foreign_key="employees.id", index=True)
    title: str
    meeting_type: str = Field(default="Weekly Sync")  # Weekly Sync | Goal Check-in | Mentorship | Review Follow-up
    meeting_mode: str = Field(default="In Person")  # In Person | Online Meeting
    meeting_date: date = Field(index=True)
    meeting_time: str = Field(default="11:00")
    end_time: str = Field(default="12:00")
    agenda: Optional[str] = Field(default=None)
    notes: Optional[str] = Field(default=None)
    status: str = Field(default="upcoming", index=True)  # upcoming | pending | completed | cancelled
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
