from pydantic import BaseModel, EmailStr, ConfigDict, Field, model_validator
from datetime import date
from typing import Optional


class EmployeeCreate(BaseModel):
    employee_code: str
    user_id: Optional[int] = None
    firstname: str
    lastname: str
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    joining_date: date
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    shift_id: Optional[int] = None
    employee_status: str = "active"

    @model_validator(mode="before")
    @classmethod
    def accept_one_time_password_alias(cls, data):
        if isinstance(data, dict) and not data.get("password") and data.get("one_time_password"):
            copied = dict(data)
            copied["password"] = copied["one_time_password"]
            return copied
        return data


class EmployeeUpdate(BaseModel):
    firstname: Optional[str] = None
    lastname: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    joining_date: Optional[date] = None
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    shift_id: Optional[int] = None
    employee_status: Optional[str] = None


class EmployeeHRAssignment(BaseModel):
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None


class EmployeeResponse(BaseModel):
    id: int
    employee_code: str
    user_id: Optional[int] = None
    firstname: str
    lastname: str
    email: EmailStr
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    joining_date: date
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    shift_id: Optional[int] = None
    department_name: Optional[str] = None
    designation_title: Optional[str] = None
    manager_name: Optional[str] = None
    manager_email: Optional[str] = None
    shift_name: Optional[str] = None
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    must_change_password: bool = False
    profile_pic: Optional[str] = None
    employee_status: str

    model_config = ConfigDict(from_attributes=True)


class EmployeeDirectoryItem(BaseModel):
    id: int
    employee_code: str
    name: str
    email: EmailStr
    role: str
    manager_name: Optional[str] = None
    manager_email: Optional[str] = None
    profile_pic: Optional[str] = None
