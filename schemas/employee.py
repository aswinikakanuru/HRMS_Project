from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator, model_validator
from datetime import date, datetime
from typing import Optional


def _empty_to_none(v):
    if isinstance(v, str) and not v.strip():
        return None
    return v


class EmployeeCreate(BaseModel):
    employee_code: str
    user_id: Optional[int] = None
    firstname: str
    lastname: str
    email: EmailStr
    personal_email: Optional[EmailStr] = None
    password: str = Field(min_length=6, max_length=72)
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    graduation: Optional[str] = None
    project_name: Optional[str] = None
    work_mode: Optional[str] = None
    location: Optional[str] = None
    father_name: Optional[str] = None
    mother_name: Optional[str] = None
    gender: Optional[str] = None
    permanent_address: Optional[str] = None
    residential_address: Optional[str] = None
    emergency_contact_number: Optional[str] = None
    joining_date: date
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    hr_id: Optional[int] = None
    shift_id: Optional[int] = None
    employee_status: str = "active"

    @field_validator(
        "personal_email", "phone", "graduation", "project_name", "work_mode", "location", "date_of_birth",
        "father_name", "mother_name", "gender", "permanent_address", "residential_address", "emergency_contact_number",
        mode="before"
    )
    @classmethod
    def normalize_optional(cls, v):
        return _empty_to_none(v)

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
    personal_email: Optional[EmailStr] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    graduation: Optional[str] = None
    project_name: Optional[str] = None
    work_mode: Optional[str] = None
    location: Optional[str] = None
    father_name: Optional[str] = None
    mother_name: Optional[str] = None
    gender: Optional[str] = None
    permanent_address: Optional[str] = None
    residential_address: Optional[str] = None
    emergency_contact_number: Optional[str] = None
    joining_date: Optional[date] = None
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    hr_id: Optional[int] = None
    shift_id: Optional[int] = None
    employee_status: Optional[str] = None
    is_notice_period: Optional[bool] = None
    notice_start_date: Optional[date] = None

    @field_validator(
        "personal_email", "phone", "graduation", "project_name", "work_mode", "location", "date_of_birth",
        "father_name", "mother_name", "gender", "permanent_address", "residential_address", "emergency_contact_number",
        mode="before"
    )
    @classmethod
    def normalize_optional(cls, v):
        return _empty_to_none(v)


class EmployeePersonalDetailsUpdate(BaseModel):
    firstname: Optional[str] = None
    lastname: Optional[str] = None
    personal_email: Optional[EmailStr] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    graduation: Optional[str] = None
    work_mode: Optional[str] = None
    location: Optional[str] = None
    father_name: Optional[str] = None
    mother_name: Optional[str] = None
    gender: Optional[str] = None
    permanent_address: Optional[str] = None
    residential_address: Optional[str] = None
    emergency_contact_number: Optional[str] = None

    @field_validator(
        "personal_email", "phone", "graduation", "work_mode", "location", "date_of_birth",
        "father_name", "mother_name", "gender", "permanent_address", "residential_address", "emergency_contact_number",
        mode="before"
    )
    @classmethod
    def normalize_optional(cls, v):
        return _empty_to_none(v)


class EmployeeHRAssignment(BaseModel):
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    hr_id: Optional[int] = None
    project_name: Optional[str] = None
    is_notice_period: Optional[bool] = None
    notice_start_date: Optional[date] = None

    @field_validator("project_name", mode="before")
    @classmethod
    def normalize_project(cls, v):
        return _empty_to_none(v)


class EmployeeResponse(BaseModel):
    id: int
    employee_code: str
    user_id: Optional[int] = None
    firstname: str
    lastname: str
    email: EmailStr
    personal_email: Optional[str] = None
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    graduation: Optional[str] = None
    project_name: Optional[str] = None
    work_mode: str = "On-site"
    location: Optional[str] = None
    father_name: Optional[str] = None
    mother_name: Optional[str] = None
    gender: Optional[str] = None
    permanent_address: Optional[str] = None
    residential_address: Optional[str] = None
    emergency_contact_number: Optional[str] = None
    joining_date: date
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    hr_id: Optional[int] = None
    shift_id: Optional[int] = None
    department_name: Optional[str] = None
    designation_title: Optional[str] = None
    manager_name: Optional[str] = None
    manager_email: Optional[str] = None
    hr_name: Optional[str] = None
    hr_email: Optional[str] = None
    shift_name: Optional[str] = None
    role: Optional[str] = None
    leadership_title: Optional[str] = None
    must_change_password: bool = False
    profile_pic: Optional[str] = None
    employee_status: str
    is_notice_period: bool = False
    notice_start_date: Optional[date] = None
    is_clocked_in_today: bool = False
    is_on_leave_today: bool = False
    today_status: str = "Not in yet"

    model_config = ConfigDict(from_attributes=True)


class EmployeeDirectoryItem(BaseModel):
    id: int
    employee_code: str
    name: str
    email: EmailStr
    role: str
    manager_name: Optional[str] = None
    manager_email: Optional[str] = None
    hr_name: Optional[str] = None
    hr_email: Optional[str] = None
    profile_pic: Optional[str] = None


class OrganizationDirectoryItem(BaseModel):
    id: int
    employee_code: str
    name: str
    email: EmailStr
    role: str
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    designation_title: Optional[str] = None
    project_name: Optional[str] = None
    manager_id: Optional[int] = None
    manager_name: Optional[str] = None
    location: Optional[str] = None
    work_mode: str = "On-site"
    profile_pic: Optional[str] = None


class OrganizationTreeNode(BaseModel):
    id: int
    employee_code: str = ""
    name: str
    email: Optional[str] = ""
    role: str
    leadership_title: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    designation_title: Optional[str] = None
    project_name: Optional[str] = None
    manager_id: Optional[int] = None
    location: Optional[str] = None
    work_mode: str = "On-site"
    profile_pic: Optional[str] = None
    is_company_root: bool = False
    node_type: str = "employee"  # organization | business_unit | department | employee
    tier_label: Optional[str] = None
    direct_reports_count: int = 0
    children: list["OrganizationTreeNode"] = []


class OrganizationTreeResponse(BaseModel):
    total_employees: int
    roots: list[OrganizationTreeNode]


OrganizationTreeNode.model_rebuild()


class EmployeeDocumentResponse(BaseModel):
    id: int
    employee_id: int
    document_type: str
    document_number: Optional[str] = None
    title: Optional[str] = None
    file_url: str
    original_filename: Optional[str] = None
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)
