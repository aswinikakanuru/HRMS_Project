from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


class HelpDeskTicket(SQLModel, table=True):
    __tablename__ = "helpdesk_tickets"

    id: Optional[int] = Field(default=None, primary_key=True)
    ticket_code: str = Field(unique=True, index=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    category: str = Field(index=True)
    issue_type: Optional[str] = Field(default=None)
    assigned_team: Optional[str] = Field(default=None, index=True)
    assigned_to_employee_id: Optional[int] = Field(default=None, foreign_key="employees.id")
    assigned_to_name: Optional[str] = Field(default=None)
    assigned_to_email: Optional[str] = Field(default=None)
    priority: str = Field(default="Medium")
    subject: str
    description: str
    status: str = Field(default="open", index=True)
    attachment_url: Optional[str] = Field(default=None)
    attachment_filename: Optional[str] = Field(default=None)
    resolution_notes: Optional[str] = None
    updated_by_name: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
