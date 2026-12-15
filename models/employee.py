from typing import Optional
from datetime import date
from sqlmodel import SQLModel, Field


class Employee(SQLModel, table=True):
    __tablename__ = "employees"

    id: Optional[int] = Field(default=None, primary_key=True)
    employee_code: str = Field(unique=True, index=True)
    user_id: Optional[int] = Field(default=None, foreign_key="users.id", unique=True)
    firstname: str
    lastname: str
    email: str = Field(unique=True, index=True)
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    joining_date: date
    department_id: Optional[int] = Field(default=None, foreign_key="departments.id")
    designation_id: Optional[int] = Field(default=None, foreign_key="designations.id")
    manager_id: Optional[int] = Field(default=None, foreign_key="employees.id")
    hr_id: Optional[int] = Field(default=None, foreign_key="employees.id")
    shift_id: Optional[int] = Field(default=None, foreign_key="shifts.id")
    personal_email: Optional[str] = Field(default=None)
    graduation: Optional[str] = Field(default=None)
    project_name: Optional[str] = Field(default=None)
    work_mode: str = Field(default="On-site")
    location: Optional[str] = Field(default=None)
    father_name: Optional[str] = Field(default=None)
    mother_name: Optional[str] = Field(default=None)
    gender: Optional[str] = Field(default=None)
    permanent_address: Optional[str] = Field(default=None)
    residential_address: Optional[str] = Field(default=None)
    emergency_contact_number: Optional[str] = Field(default=None)
    profile_pic: Optional[str] = Field(default=None)
    employee_status: str = Field(default="active")
    is_notice_period: bool = Field(default=False)
    notice_start_date: Optional[date] = Field(default=None)
