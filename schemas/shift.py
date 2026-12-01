from pydantic import BaseModel, ConfigDict
from typing import Optional


class ShiftCreate(BaseModel):
    name: str
    code: str
    start_time: str = "09:00"
    end_time: str = "18:00"
    grace_period_mins: int = 15
    late_half_day_threshold_mins: int = 60
    early_out_half_day_threshold_mins: int = 60
    half_day_threshold_hours: float = 4.5
    full_day_hours: float = 9.0
    is_rotational: bool = False
    rotation_pattern: Optional[str] = None
    description: Optional[str] = None


class ShiftUpdate(BaseModel):
    name: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    grace_period_mins: Optional[int] = None
    late_half_day_threshold_mins: Optional[int] = None
    early_out_half_day_threshold_mins: Optional[int] = None
    half_day_threshold_hours: Optional[float] = None
    full_day_hours: Optional[float] = None
    is_rotational: Optional[bool] = None
    rotation_pattern: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class ShiftAssignRequest(BaseModel):
    shift_id: int


class ShiftResponse(BaseModel):
    id: int
    name: str
    code: str
    start_time: str
    end_time: str
    grace_period_mins: int
    late_half_day_threshold_mins: int
    early_out_half_day_threshold_mins: int
    half_day_threshold_hours: float
    full_day_hours: float
    is_rotational: bool
    rotation_pattern: Optional[str] = None
    description: Optional[str] = None
    is_active: bool

    model_config = ConfigDict(from_attributes=True)
