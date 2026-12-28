from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class EngagePostCreate(BaseModel):
    post_type: str = "post"  # post | poll | praise | article
    title: Optional[str] = None
    announcement_type: Optional[str] = "General"
    status: str = "active"  # active | draft
    content: str
    options: Optional[list[str]] = None
    praise_recipient_id: Optional[int] = None
    praise_badge: Optional[str] = None


class EngagePostUpdate(BaseModel):
    title: Optional[str] = None
    announcement_type: Optional[str] = None
    status: Optional[str] = None
    content: Optional[str] = None


class EngageVoteRequest(BaseModel):
    option_id: int


class EngagePollOptionResponse(BaseModel):
    id: int
    option_text: str
    votes_count: int = 0
    percentage: float = 0.0
    selected_by_me: bool = False


class EngagePostResponse(BaseModel):
    id: int
    post_type: str
    title: Optional[str] = None
    announcement_type: Optional[str] = "General"
    status: str = "active"
    content: str
    author_employee_id: int
    author_name: str
    author_role: str
    author_department: Optional[str] = None
    author_location: Optional[str] = None
    author_profile_pic: Optional[str] = None
    praise_recipient_id: Optional[int] = None
    praise_recipient_name: Optional[str] = None
    praise_recipient_profile_pic: Optional[str] = None
    praise_badge: Optional[str] = None
    options: list[EngagePollOptionResponse] = []
    total_votes: int = 0
    likes_count: int = 0
    liked_by_me: bool = False
    can_delete: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
