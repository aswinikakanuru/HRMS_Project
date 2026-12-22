from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class HelpDeskCreate(BaseModel):
    category: str
    issue_type: Optional[str] = None
    priority: str = "Medium"
    subject: str
    description: str
    attachment_url: Optional[str] = None
    attachment_filename: Optional[str] = None


class HelpDeskUpdate(BaseModel):
    status: str
    resolution_notes: Optional[str] = None


class HelpDeskResponse(BaseModel):
    id: int
    ticket_code: str
    employee_id: int
    employee_name: Optional[str] = None
    employee_code: Optional[str] = None
    employee_email: Optional[str] = None
    department_name: Optional[str] = None
    category: str
    issue_type: Optional[str] = None
    assigned_team: Optional[str] = None
    assigned_to_employee_id: Optional[int] = None
    assigned_to_name: Optional[str] = None
    assigned_to_email: Optional[str] = None
    priority: str
    subject: str
    description: str
    status: str
    attachment_url: Optional[str] = None
    attachment_filename: Optional[str] = None
    resolution_notes: Optional[str] = None
    updated_by_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
