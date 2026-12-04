from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

Role = Literal["admin", "member"]
HospitalType = Literal["government", "private", "clinic"]
AppliesTo = Literal["all", "severe", "antibiotic", "under5", "group_a", "group_bc"]


class DemandRate(BaseModel):
    disease: str
    per_case: float | None = Field(default=None, ge=0)
    applies_to: AppliesTo = "all"
    applies_to_share: float = Field(default=1.0, ge=0, le=1)
    note: str | None = None


class InventoryItem(BaseModel):
    medicine: str
    unit: str = "units"
    quantity: int
    is_active: bool = True
    rates: list[DemandRate] = Field(default_factory=list)


class InventoryUpdate(BaseModel):
    medicine: str
    quantity: int = Field(gt=0)
    unit: str | None = None


class MedicineCreate(BaseModel):
    medicine: str
    unit: str | None = None


class DemandRateUpdate(BaseModel):
    medicine: str
    disease: str
    per_case: float | None = Field(ge=0)
    applies_to: AppliesTo = "all"
    applies_to_share: float = Field(ge=0, le=1)


class YearlySalesUpdate(BaseModel):
    yearly_sales: int | None = Field(default=None, ge=0)


class SupplyPlanItem(BaseModel):
    medicine: str
    unit: str
    per_case: float | None = None
    applies_to: str
    applies_to_share: float
    required: int | None = None
    on_hand: int
    gap: int | None = None
    days_of_cover: float | None = None
    status: str
    note: str | None = None


class SupplyPlanDisease(BaseModel):
    disease: str
    expected_cases: float | None = None
    status: str
    reason: str | None = None
    items: list[SupplyPlanItem]


class SupplyPlanMedicine(BaseModel):
    medicine: str
    unit: str
    on_hand: int
    required: int | None = None
    gap: int | None = None
    days_of_cover: float | None = None
    status: str
    diseases: list[str]
    has_unrated: bool
    has_no_forecast: bool
    baseline: int | None = None
    outbreak: int | None = None
    has_no_baseline: bool = False


class SupplyPlanResponse(BaseModel):
    year: int
    month: int
    days: int
    state: str | None = None
    diseases: list[SupplyPlanDisease]
    medicines: list[SupplyPlanMedicine]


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
