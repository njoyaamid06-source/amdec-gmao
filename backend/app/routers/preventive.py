from datetime import date, timedelta
from typing import Literal, Optional
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from psycopg import sql
from pydantic import BaseModel, Field

from ..deps import CurrentUser, require_roles, tenant_db
from ..services import ensure_assignable

router = APIRouter(tags=["preventive"])
STAFF = ("admin", "technician")

PLAN_SELECT = """
SELECT p.id, p.equipment_id, e.name AS equipment_name, p.title, p.description, p.trigger_type,
       p.interval_days, p.meter_interval, p.meter_unit, p.next_due_date, p.last_done_at, p.last_done_meter,
       p.assigned_to, u.full_name AS assignee_name, p.required_habilitation_id, p.estimated_minutes,
       p.checklist, p.is_active,
       (SELECT m.value FROM meter_readings m WHERE m.equipment_id = p.equipment_id AND m.unit = p.meter_unit
         ORDER BY m.read_at DESC LIMIT 1) AS current_meter,
       EXISTS (SELECT 1 FROM work_orders w WHERE w.plan_id = p.id AND w.status NOT IN ('closed', 'cancelled')) AS has_open_order
FROM preventive_plans p
JOIN equipments e ON e.id = p.equipment_id
LEFT JOIN users u ON u.id = p.assigned_to"""


class PlanIn(BaseModel):
    equipment_id: UUID
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    trigger_type: Literal["calendar", "meter"]
    interval_days: Optional[int] = Field(None, gt=0, le=3650)
    meter_interval: Optional[float] = Field(None, gt=0)
    meter_unit: Optional[str] = Field(None, min_length=1, max_length=20)
    next_due_date: Optional[date] = None
    assigned_to: Optional[UUID] = None
    required_habilitation_id: Optional[UUID] = None
    estimated_minutes: Optional[int] = Field(None, gt=0, le=10080)
    checklist: list[str] = Field(default_factory=list, max_length=50)


class PlanPatch(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    interval_days: Optional[int] = Field(None, gt=0, le=3650)
    meter_interval: Optional[float] = Field(None, gt=0)
    next_due_date: Optional[date] = None
    assigned_to: Optional[UUID] = None
    required_habilitation_id: Optional[UUID] = None
    estimated_minutes: Optional[int] = Field(None, gt=0, le=10080)
    is_active: Optional[bool] = None


class MeterIn(BaseModel):
    value: float = Field(ge=0)
    unit: str = Field(min_length=1, max_length=20)


def _plan(conn, plan_id):
    row = conn.execute(PLAN_SELECT + " WHERE p.id = %s", (plan_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Plan introuvable")
    return row


@router.get("/preventive-plans")
def list_plans(_: CurrentUser = Depends(require_roles(*STAFF)), conn=Depends(tenant_db)):
    return conn.execute(PLAN_SELECT + " ORDER BY p.is_active DESC, p.next_due_date NULLS LAST, p.title").fetchall()


@router.post("/preventive-plans", status_code=201)
def create_plan(body: PlanIn, user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    if body.trigger_type == "calendar" and not body.interval_days:
        raise HTTPException(422, "Un plan calendaire demande une périodicité en jours")
    if body.trigger_type == "meter" and not (body.meter_interval and body.meter_unit):
        raise HTTPException(422, "Un plan sur compteur demande un intervalle et une unité")
    ensure_assignable(conn, body.assigned_to)
    d = body.model_dump()
    due = d["next_due_date"] or (date.today() + timedelta(days=d["interval_days"]) if body.trigger_type == "calendar" else None)
    last_meter = None
    if body.trigger_type == "meter":
        cur = conn.execute(
            "SELECT value FROM meter_readings WHERE equipment_id = %s AND unit = %s ORDER BY read_at DESC LIMIT 1",
            (body.equipment_id, body.meter_unit)).fetchone()
        last_meter = cur["value"] if cur else 0
    try:
        row = conn.execute(
            """INSERT INTO preventive_plans (organization_id, equipment_id, title, description, trigger_type,
                   interval_days, meter_interval, meter_unit, next_due_date, last_done_meter, assigned_to,
                   required_habilitation_id, estimated_minutes, checklist)
               VALUES (%(org)s, %(equipment_id)s, %(title)s, %(description)s, %(trigger_type)s, %(interval_days)s,
                   %(meter_interval)s, %(meter_unit)s, %(due)s, %(last_meter)s, %(assigned_to)s,
                   %(required_habilitation_id)s, %(estimated_minutes)s, %(checklist)s::jsonb) RETURNING id""",
            {**d, "org": user.org_id, "due": due, "last_meter": last_meter, "checklist": __import__("json").dumps(d["checklist"])},
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(422, "Équipement ou habilitation introuvable")
    return _plan(conn, row["id"])


@router.patch("/preventive-plans/{plan_id}")
def update_plan(plan_id: UUID, body: PlanPatch, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    changes = body.model_dump(exclude_unset=True)
    for k in ("title", "is_active"):
        if k in changes and changes[k] is None:
            raise HTTPException(422, f"{k} ne peut pas être vide")
    if "assigned_to" in changes:
        ensure_assignable(conn, changes["assigned_to"])
    if changes:
        sets = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in changes)  # clés = modèle Pydantic
        try:
            done = conn.execute(sql.SQL("UPDATE preventive_plans SET {} WHERE id = %s RETURNING id").format(sets),
                                (*changes.values(), plan_id)).fetchone()
        except psycopg.errors.CheckViolation:
            raise HTTPException(422, "Valeurs incohérentes avec le type de plan")
        except psycopg.errors.ForeignKeyViolation:
            raise HTTPException(422, "Habilitation introuvable")
        if not done:
            raise HTTPException(404, "Plan introuvable")
    return _plan(conn, plan_id)


@router.post("/preventive-plans/generate")
def generate(lead_days: int = Query(0, ge=0, le=60), _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Crée les ordres de travail préventifs arrivés à échéance (ou qui le seront dans `lead_days` jours)."""
    n = conn.execute("SELECT generate_preventive_work_orders(%s) AS n", (lead_days,)).fetchone()["n"]
    return {"created": n}


@router.get("/plan-templates")
def templates(_: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    return conn.execute(
        "SELECT id, title, description, category, trigger_type, interval_days, meter_interval, meter_unit, checklist, "
        "is_regulatory, source_note, (organization_id IS NULL) AS is_global FROM plan_templates ORDER BY title").fetchall()


@router.get("/equipments/{equipment_id}/meter-readings")
def list_readings(equipment_id: UUID, _: CurrentUser = Depends(require_roles(*STAFF)), conn=Depends(tenant_db)):
    return conn.execute(
        "SELECT m.id, m.value, m.unit, m.read_at, u.full_name AS read_by_name FROM meter_readings m "
        "LEFT JOIN users u ON u.id = m.read_by WHERE m.equipment_id = %s ORDER BY m.read_at DESC LIMIT 20",
        (equipment_id,)).fetchall()


@router.post("/equipments/{equipment_id}/meter-readings", status_code=201)
def add_reading(equipment_id: UUID, body: MeterIn, user: CurrentUser = Depends(require_roles(*STAFF)), conn=Depends(tenant_db)):
    try:
        return conn.execute(
            "INSERT INTO meter_readings (organization_id, equipment_id, value, unit, read_by) VALUES (%s, %s, %s, %s, %s) "
            "RETURNING id, value, unit, read_at",
            (user.org_id, equipment_id, body.value, body.unit.strip(), user.id)).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(404, "Équipement introuvable")


@router.delete("/preventive-plans/{plan_id}", status_code=204)
def delete_plan(plan_id: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Supprime le plan. Les ordres déjà générés restent (ils perdent seulement leur lien avec le plan)."""
    if not conn.execute("DELETE FROM preventive_plans WHERE id = %s RETURNING id", (plan_id,)).fetchone():
        raise HTTPException(404, "Plan introuvable")
    return Response(status_code=204)
