from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


class EmployeeDocument(SQLModel, table=True):
    __tablename__ = "employee_documents"

    id: Optional[int] = Field(default=None, primary_key=True)
    employee_id: int = Field(foreign_key="employees.id", index=True)
    document_type: str = Field(index=True)
    document_number: Optional[str] = Field(default=None)
    title: Optional[str] = Field(default=None)
    file_url: str
    original_filename: Optional[str] = Field(default=None)
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
