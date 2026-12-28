from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import date, datetime


class WFHApplyRequest(BaseModel):
    request_type: str = "Work From Home"
    start_date: date
    end_date: date
    reason: str


class WFHReviewRequest(BaseModel):
    action: str
    comments: Optional[str] = None


class WFHResponse(BaseModel):
    id: int
    employee_id: int
    request_type: str = "Work From Home"
    employee_name: Optional[str] = None
    employee_code: Optional[str] = None
    employee_role: Optional[str] = None
    department_name: Optional[str] = None
    manager_name: Optional[str] = None
    manager_email: Optional[str] = None
    hr_name: Optional[str] = None
    hr_email: Optional[str] = None
    start_date: date
    end_date: date
    reason: str
    status: str
    manager_status: str = "pending"
    manager_comments: Optional[str] = None
    hr_status: str = "pending"
    hr_comments: Optional[str] = None
    leadership_status: str = "skipped"
    leadership_comments: Optional[str] = None
    applied_at: datetime

    model_config = ConfigDict(from_attributes=True)
