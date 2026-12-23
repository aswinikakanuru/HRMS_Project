from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


class EngagePost(SQLModel, table=True):
    __tablename__ = "engage_posts"

    id: Optional[int] = Field(default=None, primary_key=True)
    author_employee_id: int = Field(foreign_key="employees.id", index=True)
    post_type: str = Field(index=True)  # post | poll | praise | article
    title: Optional[str] = Field(default=None)
    announcement_type: Optional[str] = Field(default="General")
    status: str = Field(default="active", index=True)  # active | draft | archived
    content: str
    praise_recipient_id: Optional[int] = Field(default=None, foreign_key="employees.id", index=True)
    praise_badge: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class EngagePollOption(SQLModel, table=True):
    __tablename__ = "engage_poll_options"

    id: Optional[int] = Field(default=None, primary_key=True)
    post_id: int = Field(foreign_key="engage_posts.id", index=True)
    option_text: str


class EngagePollVote(SQLModel, table=True):
    __tablename__ = "engage_poll_votes"

    id: Optional[int] = Field(default=None, primary_key=True)
    post_id: int = Field(foreign_key="engage_posts.id", index=True)
    option_id: int = Field(foreign_key="engage_poll_options.id", index=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class EngageLike(SQLModel, table=True):
    __tablename__ = "engage_likes"

    id: Optional[int] = Field(default=None, primary_key=True)
    post_id: int = Field(foreign_key="engage_posts.id", index=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
