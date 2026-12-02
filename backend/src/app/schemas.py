from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

Role = Literal["admin", "member"]
HospitalType = Literal["government", "private", "clinic"]


class InventoryItem(BaseModel):
    medicine: str
    quantity: int
    yearly_sales: int | None = Field(default=None, ge=0)


class InventoryUpdate(BaseModel):
    medicine: str
    quantity: int = Field(gt=0)
    yearly_sales: int | None = Field(default=None, ge=0)


class InventoryYearlySalesUpdate(BaseModel):
    medicine: str
    yearly_sales: int = Field(gt=0)


class MedicineCreate(BaseModel):
    medicine: str
    yearly_sales: int | None = Field(default=None, ge=0)


class CalculationRequest(BaseModel):
    medicine: str
    current_stock: int = Field(ge=0)
    yearly_sales: int = Field(gt=0)
    days: int = Field(ge=15, le=365, description="Planning horizon, 15 days to 1 year")
    state: str | None = None
    month: int | None = Field(default=None, ge=1, le=12)
    rain_prev_departure: float | None = None

    @field_validator("medicine")
    @classmethod
    def medicine_must_not_be_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Medicine must not be empty")
        return value


class SupplyLine(BaseModel):
    key: str
    label: str
    unit: str
    quantity: int | None = None
    applies_to: str
    applies_to_share: float
    per_case: float | int | None = None
    provisional: bool = True
    note: str | None = None


class CalculationResult(BaseModel):
    status: str
    daily_average: float | None = None
    seasonal_factor: float | None = None
    expected_daily_use: float | None = None
    target_stock: int | None = None
    shortfall: int | None = None
    baseline_source: str | None = None
    adjustment_applied: bool | None = None
    capped: bool | None = None
    predicted_cases: float | None = None
    forecast_cases: float | None = None
    horizon_days: int | None = None
    observations: int | None = None
    coverage_pct: float | None = None
    fallback_reason: str | None = None
    supplies: list[SupplyLine] | None = None


class InventoryCoverItem(BaseModel):
    name: str
    current_stock: int
    target_stock: int | None = None
    shortfall: int | None = None
    expected_daily_use: float | None = None
    days_of_cover: float | None = None
    status: str
    reason: str | None = None


class DengueStateCase(BaseModel):
    state: str
    predicted_cases: float
    adjustment_applied: bool


class DengueSeasonalityPoint(BaseModel):
    month: int
    label: str
    predicted_cases: float


class UserResponse(BaseModel):
    id: str
    name: str
    email: str


class OrganizationResponse(BaseModel):
    id: str
    name: str
    code: str
    state: str | None = None
    district: str | None = None
    pincode: str | None = None
    hospital_type: HospitalType | None = None


class MemberResponse(BaseModel):
    id: str
    name: str
    email: str
    role: Role


class PendingRequestResponse(BaseModel):
    id: str
    name: str
    email: str
    requested_at: str


class AuthState(BaseModel):
    user: UserResponse
    organization: OrganizationResponse | None = None
    role: Role | None = None
    members: list[MemberResponse] = Field(default_factory=list)
    pending_join_code: str | None = None


class AuthResponse(AuthState):
    token: str


class SignupRequest(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=8)

    @field_validator("name")
    @classmethod
    def name_must_not_be_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name must not be empty")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class OrganizationCreate(BaseModel):
    name: str
    state: str
    district: str
    pincode: str = Field(pattern=r"^[1-9][0-9]{5}$")
    hospital_type: HospitalType

    @field_validator("name", "state", "district")
    @classmethod
    def text_must_not_be_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Field must not be empty")
        return value


class JoinRequestCreate(BaseModel):
    code: str

    @field_validator("code")
    @classmethod
    def code_must_not_be_empty(cls, value: str) -> str:
        value = value.strip().upper()
        if not value:
            raise ValueError("Organization code is required")
        return value


class UserUpdate(BaseModel):
    name: str
    email: EmailStr

    @field_validator("name")
    @classmethod
    def name_must_not_be_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required")
        return value


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8)


class OrganizationUpdate(BaseModel):
    name: str
    code: str
    state: str
    district: str
    pincode: str = Field(pattern=r"^[1-9][0-9]{5}$")
    hospital_type: HospitalType

    @field_validator("name", "state", "district")
    @classmethod
    def text_must_not_be_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required")
        return value

    @field_validator("code")
    @classmethod
    def code_must_not_be_empty(cls, value: str) -> str:
        value = value.strip().upper()
        if not value:
            raise ValueError("Organization code is required")
        return value


class MemberUpdate(BaseModel):
    name: str
    email: EmailStr
    role: Role

    @field_validator("name")
    @classmethod
    def name_must_not_be_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required")
        return value


class UpdateLogEntry(BaseModel):
    id: str
    section: str
    action: str
    actor_name: str
    subject_label: str | None = None
    summary: str
    changed_fields: list[str]
    changed_field_count: int
    created_at: str


class SectionCount(BaseModel):
    section: str
    updates: int
    fields_changed: int


class UpdateLogResponse(BaseModel):
    total_updates: int
    total_fields_changed: int
    last_updated_at: str | None = None
    by_section: list[SectionCount]
    entries: list[UpdateLogEntry]
