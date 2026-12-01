from typing import Optional
from sqlmodel import SQLModel, Field


class Shift(SQLModel, table=True):
    __tablename__ = "shifts"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)
    code: str = Field(unique=True, index=True)
    start_time: str = Field(default="09:00")
    end_time: str = Field(default="18:00")
    grace_period_mins: int = Field(default=15)
    late_half_day_threshold_mins: int = Field(default=60)
    early_out_half_day_threshold_mins: int = Field(default=60)
    half_day_threshold_hours: float = Field(default=4.5)
    full_day_hours: float = Field(default=9.0)
    is_rotational: bool = Field(default=False)
    rotation_pattern: Optional[str] = Field(default=None)
    description: Optional[str] = Field(default=None)
    is_active: bool = Field(default=True)
