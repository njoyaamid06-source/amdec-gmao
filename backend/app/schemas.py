from datetime import date, datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    organization_name: str = Field(min_length=2, max_length=120)
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class DeleteAccountIn(BaseModel):
    password: str = Field(max_length=128)
    delete_organization: bool = False  # exigé quand l'utilisateur est seul : son compte supprime alors tout l'espace


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class MeOut(BaseModel):
    id: UUID
    organization_id: UUID
    email: str
    full_name: str
    role: str
    is_demo: bool = False


class SiteIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: Optional[str] = Field(None, max_length=300)


class SiteOut(SiteIn):
    id: UUID


class EquipmentIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    site_id: Optional[UUID] = None
    parent_id: Optional[UUID] = None
    code: Optional[str] = Field(None, max_length=60)
    category: Optional[str] = Field(None, max_length=80)
    manufacturer: Optional[str] = Field(None, max_length=120)
    model: Optional[str] = Field(None, max_length=120)
    serial_number: Optional[str] = Field(None, max_length=120)
    criticality: int = Field(2, ge=1, le=3)
    commissioned_on: Optional[date] = None
    notes: Optional[str] = Field(None, max_length=2000)


class EquipmentPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=160)
    site_id: Optional[UUID] = None
    parent_id: Optional[UUID] = None
    code: Optional[str] = Field(None, max_length=60)
    category: Optional[str] = Field(None, max_length=80)
    manufacturer: Optional[str] = Field(None, max_length=120)
    model: Optional[str] = Field(None, max_length=120)
    serial_number: Optional[str] = Field(None, max_length=120)
    status: Optional[str] = Field(None, pattern="^(operational|degraded|down|retired)$")
    criticality: Optional[int] = Field(None, ge=1, le=3)
    commissioned_on: Optional[date] = None
    notes: Optional[str] = Field(None, max_length=2000)


class EquipmentOut(EquipmentIn):
    id: UUID
    status: str
    qr_token: str
    created_at: datetime


class PublicEquipmentOut(BaseModel):
    name: str
    code: Optional[str] = None


class PublicRequestIn(BaseModel):
    requester_name: str = Field(min_length=2, max_length=120)
    requester_contact: Optional[str] = Field(None, max_length=200)
    description: str = Field(min_length=5, max_length=2000)


class PublicRequestOut(BaseModel):
    id: UUID
    status: str = "received"


# ---------- Utilisateurs & habilitations ----------
from typing import Literal  # noqa: E402

Role = Literal["admin", "technician", "requester"]
Priority = Literal["low", "normal", "high", "critical"]
WoKind = Literal["corrective", "preventive"]
WoStatus = Literal["open", "in_progress", "waiting_part", "closed", "cancelled"]


class HabilitationIn(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=120)


class HabilitationOut(HabilitationIn):
    id: UUID


class UserHabilitationOut(BaseModel):
    habilitation_id: UUID
    code: str
    label: str
    expires_on: Optional[date] = None


class UserHabilitationIn(BaseModel):
    expires_on: Optional[date] = None


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    role: Role = "technician"
    password: str = Field(min_length=10, max_length=128)


class UserPatch(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    role: Optional[Role] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(None, min_length=10, max_length=128)


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    habilitations: list[UserHabilitationOut] = []


# ---------- Demandes d'intervention ----------
class RequestCreate(BaseModel):
    equipment_id: UUID
    description: str = Field(min_length=5, max_length=2000)
    priority: Priority = "normal"


class RequestOut(BaseModel):
    id: UUID
    equipment_id: UUID
    equipment_name: str
    requester_name: str
    requester_contact: Optional[str] = None
    description: str
    priority: str
    status: str
    work_order_id: Optional[UUID] = None
    work_order_number: Optional[int] = None
    reject_reason: Optional[str] = None
    created_at: datetime


class RequestAccept(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    assigned_to: Optional[UUID] = None
    due_date: Optional[date] = None
    priority: Optional[Priority] = None
    required_habilitation_id: Optional[UUID] = None


class RequestReject(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class RequestAcceptOut(BaseModel):
    request_id: UUID
    work_order_id: UUID
    work_order_number: int


# ---------- Ordres de travail ----------
class WorkOrderCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=4000)
    kind: WoKind = "corrective"
    priority: Priority = "normal"
    equipment_id: Optional[UUID] = None
    assigned_to: Optional[UUID] = None
    scheduled_for: Optional[date] = None
    due_date: Optional[date] = None
    is_failure: Optional[bool] = None  # défaut : vrai pour un correctif
    required_habilitation_id: Optional[UUID] = None
    checklist: list[str] = Field(default_factory=list, max_length=50)


class WorkOrderPatch(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=4000)
    priority: Optional[Priority] = None
    equipment_id: Optional[UUID] = None
    assigned_to: Optional[UUID] = None
    scheduled_for: Optional[date] = None
    due_date: Optional[date] = None
    is_failure: Optional[bool] = None
    required_habilitation_id: Optional[UUID] = None


class StatusIn(BaseModel):
    status: WoStatus
    downtime_minutes: Optional[int] = Field(None, ge=0, le=525600)
    closing_comment: Optional[str] = Field(None, max_length=2000)


class ChecklistToggle(BaseModel):
    is_done: bool
    note: Optional[str] = Field(None, max_length=500)


class ChecklistAdd(BaseModel):
    label: str = Field(min_length=1, max_length=200)


class TimeEntryIn(BaseModel):
    minutes: int = Field(ge=1, le=1440)
    note: Optional[str] = Field(None, max_length=500)


class PartIn(BaseModel):
    label: str = Field(min_length=1, max_length=160)
    quantity: float = Field(1, gt=0, le=1_000_000)
    unit: Optional[str] = Field(None, max_length=20)


class WorkOrderOut(BaseModel):
    id: UUID
    number: int
    title: str
    kind: str
    status: str
    priority: str
    equipment_id: Optional[UUID] = None
    equipment_name: Optional[str] = None
    assigned_to: Optional[UUID] = None
    assignee_name: Optional[str] = None
    scheduled_for: Optional[date] = None
    due_date: Optional[date] = None
    is_failure: bool
    is_overdue: bool
    created_at: datetime


class ChecklistItemOut(BaseModel):
    id: UUID
    position: int
    label: str
    is_done: bool
    done_at: Optional[datetime] = None
    note: Optional[str] = None


class TimeEntryOut(BaseModel):
    id: UUID
    user_id: UUID
    user_name: str
    minutes: int
    note: Optional[str] = None
    logged_at: datetime


class PartOut(BaseModel):
    id: UUID
    label: str
    quantity: float
    unit: Optional[str] = None


class WorkOrderDetail(WorkOrderOut):
    description: Optional[str] = None
    started_at: Optional[datetime] = None
    closed_at: Optional[datetime] = None
    downtime_minutes: Optional[int] = None
    closing_comment: Optional[str] = None
    required_habilitation_id: Optional[UUID] = None
    plan_id: Optional[UUID] = None
    checklist: list[ChecklistItemOut] = []
    time_entries: list[TimeEntryOut] = []
    parts: list[PartOut] = []
    total_minutes: int = 0
