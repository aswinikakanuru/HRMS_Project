from pydantic import BaseModel, EmailStr, ConfigDict, Field
from typing import Optional
from datetime import datetime


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    role: Optional[str] = None
    leadership_title: Optional[str] = None


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: str
    leadership_title: Optional[str] = None
    must_change_password: bool = False
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
