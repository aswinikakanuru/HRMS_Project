from datetime import date, datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class GoalCreate(BaseModel):
    employee_id: Optional[int] = None
    title: str = Field(min_length=2, max_length=200)
    description: Optional[str] = None
    category: str = "Goal"
    cycle_label: str = "Q4 2026"
    weightage: int = Field(default=25, ge=1, le=100)
    progress: int = Field(default=0, ge=0, le=100)
    status: Optional[str] = None
    due_date: Optional[date] = None


class GoalUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = None
    category: Optional[str] = None
    cycle_label: Optional[str] = None
    weightage: Optional[int] = Field(default=None, ge=1, le=100)
    progress: Optional[int] = Field(default=None, ge=0, le=100)
    status: Optional[str] = None
    due_date: Optional[date] = None


class GoalResponse(BaseModel):
    id: int
    employee_id: int
    employee_name: str
    employee_code: str
    department_name: Optional[str] = None
    created_by_user_id: int
    created_by_name: str
    title: str
    description: Optional[str] = None
    category: str
    cycle_label: str
    weightage: int
    progress: int
    status: str
    due_date: Optional[date] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SelfReviewSubmit(BaseModel):
    cycle_label: str = "Q4 2026"
    self_rating: int = Field(ge=1, le=5)
    self_comments: str = Field(min_length=3, max_length=2000)


class ManagerReviewEvaluate(BaseModel):
    review_id: Optional[int] = None
    employee_id: int
    cycle_label: str = "Q4 2026"
    manager_rating: int = Field(ge=1, le=5)
    manager_feedback: str = Field(min_length=3, max_length=2000)


class ReviewResponse(BaseModel):
    id: int
    employee_id: int
    employee_name: str
    employee_code: str
    department_name: Optional[str] = None
    reviewer_user_id: Optional[int] = None
    reviewer_name: Optional[str] = None
    cycle_label: str
    self_rating: Optional[int] = None
    self_comments: Optional[str] = None
    self_submitted_at: Optional[datetime] = None
    manager_rating: Optional[int] = None
    manager_feedback: Optional[str] = None
    final_rating: Optional[str] = None
    status: str
    reviewed_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FeedbackCreate(BaseModel):
    to_employee_id: int
    feedback_type: str = "Appreciation"
    message: str = Field(min_length=2, max_length=1500)
    rating: Optional[int] = Field(default=None, ge=1, le=5)


class FeedbackResponse(BaseModel):
    id: int
    to_employee_id: int
    to_employee_name: str
    to_employee_code: str
    from_user_id: int
    from_user_name: str
    feedback_type: str
    message: str
    rating: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PerformanceSummaryResponse(BaseModel):
    avg_goal_progress: float
    total_goals: int
    completed_goals: int
    latest_manager_rating: Optional[int] = None
    latest_final_rating: Optional[str] = None
    latest_cycle: Optional[str] = None
    feedback_received_count: int
    pending_team_reviews_count: int


class MeetingCreate(BaseModel):
    participant_employee_id: int
    title: str = Field(min_length=2, max_length=200)
    meeting_type: str = "Weekly Sync"
    meeting_mode: str = "In Person"
    meeting_date: date
    meeting_time: str = Field(default="11:00", max_length=20)
    end_time: str = Field(default="12:00", max_length=20)
    agenda: Optional[str] = None


class MeetingUpdate(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None
    agenda: Optional[str] = None
    meeting_mode: Optional[str] = None
    meeting_date: Optional[date] = None
    meeting_time: Optional[str] = Field(default=None, max_length=20)
    end_time: Optional[str] = Field(default=None, max_length=20)


class MeetingResponse(BaseModel):
    id: int
    organizer_employee_id: int
    organizer_name: str
    organizer_code: str
    participant_employee_id: int
    participant_name: str
    participant_code: str
    title: str
    meeting_type: str
    meeting_mode: str = "In Person"
    meeting_date: date
    meeting_time: str
    end_time: str = "12:00"
    agenda: Optional[str] = None
    notes: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
