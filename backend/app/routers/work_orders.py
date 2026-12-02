from datetime import date, datetime, timezone
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from psycopg import sql

from ..deps import CurrentUser, require_roles, tenant_db
from ..schemas import (ChecklistAdd, ChecklistToggle, PartIn, StatusIn, TimeEntryIn, WoKind, WoStatus,
                       WorkOrderCreate, WorkOrderDetail, WorkOrderOut, WorkOrderPatch)
from ..services import ensure_assignable, ensure_habilitation, insert_work_order

router = APIRouter(prefix="/work-orders", tags=["work-orders"])
STAFF = ("admin", "technician")
CLOSED = ("closed", "cancelled")

SELECT = """
SELECT w.id, w.number, w.title, w.kind, w.status, w.priority, w.equipment_id, e.name AS equipment_name,
       w.assigned_to, u.full_name AS assignee_name, w.scheduled_for, w.due_date, w.is_failure,
       coalesce(w.status NOT IN ('closed', 'cancelled') AND w.due_date < current_date, false) AS is_overdue,
       w.created_at, w.description, w.started_at, w.closed_at, w.downtime_minutes, w.closing_comment,
       w.required_habilitation_id, w.plan_id
FROM work_orders w
LEFT JOIN equipments e ON e.id = w.equipment_id
LEFT JOIN users u ON u.id = w.assigned_to"""

# transitions autorisées (les réouvertures et annulations sont réservées à l'admin)
TRANSITIONS = {
    "open": {"in_progress", "waiting_part", "cancelled"},
    "in_progress": {"waiting_part", "closed", "open", "cancelled"},
    "waiting_part": {"in_progress", "cancelled"},
    "closed": {"open"},
    "cancelled": {"open"},
}


def _get(conn, wo_id, lock: bool = False):
    if lock:
        conn.execute("SELECT 1 FROM work_orders WHERE id = %s FOR UPDATE", (wo_id,))
    row = conn.execute(SELECT + " WHERE w.id = %s", (wo_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Ordre de travail introuvable")
    return row


def _detail(conn, wo_id):
    row = _get(conn, wo_id)
    row["checklist"] = conn.execute(
        "SELECT id, position, label, is_done, done_at, note FROM work_order_checklist_items "
        "WHERE work_order_id = %s ORDER BY position, label", (wo_id,)).fetchall()
    row["time_entries"] = conn.execute(
        "SELECT t.id, t.user_id, u.full_name AS user_name, t.minutes, t.note, t.logged_at "
        "FROM work_order_time_entries t JOIN users u ON u.id = t.user_id "
        "WHERE t.work_order_id = %s ORDER BY t.logged_at", (wo_id,)).fetchall()
    row["parts"] = conn.execute(
        "SELECT id, label, quantity, unit FROM work_order_parts WHERE work_order_id = %s ORDER BY label",
        (wo_id,)).fetchall()
    row["total_minutes"] = sum(t["minutes"] for t in row["time_entries"])
    return row


def _assert_can_work(wo, user: CurrentUser, *, allow_closed: bool = False):
    """Un technicien n'agit que sur ses OT ou sur les OT non assignés."""
    if user.role != "admin" and wo["assigned_to"] not in (None, user.id):
        raise HTTPException(403, "Cet ordre de travail est assigné à un autre technicien")
    if not allow_closed and wo["status"] in CLOSED:
        raise HTTPException(409, "Ordre de travail clôturé ou annulé")


@router.get("", response_model=list[WorkOrderOut])
def list_work_orders(
    status: WoStatus | None = None,
    kind: WoKind | None = None,
    equipment_id: UUID | None = None,
    assigned_to: UUID | None = None,
    mine: bool = False,
    overdue: bool = False,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: CurrentUser = Depends(require_roles(*STAFF)),
    conn=Depends(tenant_db),
):
    return conn.execute(
        SELECT + """
        WHERE (%(status)s::text IS NULL OR w.status::text = %(status)s)
          AND (%(kind)s::text IS NULL OR w.kind::text = %(kind)s)
          AND (%(eq)s::uuid IS NULL OR w.equipment_id = %(eq)s)
          AND (%(assignee)s::uuid IS NULL OR w.assigned_to = %(assignee)s)
          AND (%(dfrom)s::date IS NULL OR coalesce(w.scheduled_for, w.due_date) >= %(dfrom)s)
          AND (%(dto)s::date IS NULL OR coalesce(w.scheduled_for, w.due_date) <= %(dto)s)
          AND (NOT %(overdue)s OR (w.status NOT IN ('closed', 'cancelled') AND w.due_date < current_date))
        ORDER BY (w.status IN ('closed', 'cancelled')),
                 CASE w.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
                 w.due_date NULLS LAST, w.created_at DESC
        LIMIT %(limit)s OFFSET %(offset)s""",
        {"status": status, "kind": kind, "eq": equipment_id, "assignee": user.id if mine else assigned_to,
         "overdue": overdue, "dfrom": date_from, "dto": date_to, "limit": limit, "offset": offset},
    ).fetchall()


@router.post("", response_model=WorkOrderDetail, status_code=201)
def create_work_order(body: WorkOrderCreate, user: CurrentUser = Depends(require_roles(*STAFF)),
                      conn=Depends(tenant_db)):
    d = body.model_dump()
    if user.role == "technician" and d["assigned_to"] not in (None, user.id):
        raise HTTPException(403, "Seul un administrateur peut assigner à un autre technicien")
    if d["is_failure"] is None:
        d["is_failure"] = d["kind"] == "corrective"
    row = insert_work_order(conn, user.org_id, user.id, d)
    return _detail(conn, row["id"])


@router.get("/{wo_id}", response_model=WorkOrderDetail)
def get_work_order(wo_id: UUID, _: CurrentUser = Depends(require_roles(*STAFF)), conn=Depends(tenant_db)):
    return _detail(conn, wo_id)


@router.patch("/{wo_id}", response_model=WorkOrderDetail)
def update_work_order(wo_id: UUID, body: WorkOrderPatch, _: CurrentUser = Depends(require_roles("admin")),
                      conn=Depends(tenant_db)):
    changes = body.model_dump(exclude_unset=True)
    for k in ("title", "priority", "is_failure"):
        if k in changes and changes[k] is None:
            raise HTTPException(422, f"{k} ne peut pas être vide")
    wo = _get(conn, wo_id, lock=True)
    if wo["status"] in CLOSED:
        raise HTTPException(409, "Rouvrir l'ordre de travail avant de le modifier")
    assignee = changes.get("assigned_to", wo["assigned_to"])
    hab = changes.get("required_habilitation_id", wo["required_habilitation_id"])
    if "assigned_to" in changes:
        ensure_assignable(conn, assignee)
    if "assigned_to" in changes or "required_habilitation_id" in changes:
        ensure_habilitation(conn, assignee, hab)
    if changes:
        # clés issues du modèle Pydantic (liste blanche)
        sets = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in changes)
        try:
            conn.execute(sql.SQL("UPDATE work_orders SET {} WHERE id = %s").format(sets), (*changes.values(), wo_id))
        except psycopg.errors.ForeignKeyViolation:
            raise HTTPException(422, "Équipement ou habilitation introuvable")
    return _detail(conn, wo_id)


@router.post("/{wo_id}/status", response_model=WorkOrderDetail)
def change_status(wo_id: UUID, body: StatusIn, user: CurrentUser = Depends(require_roles(*STAFF)),
                  conn=Depends(tenant_db)):
    wo = _get(conn, wo_id, lock=True)
    src, dst = wo["status"], body.status
    if dst not in TRANSITIONS[src]:
        raise HTTPException(409, f"Transition impossible : {src} -> {dst}")
    if user.role != "admin":
        if dst == "cancelled" or src in CLOSED:
            raise HTTPException(403, "Réservé à l'administrateur")
        _assert_can_work(wo, user)

    assignee = wo["assigned_to"]
    if dst == "in_progress":
        assignee = assignee or user.id  # prise en charge automatique d'un OT non assigné
        ensure_habilitation(conn, assignee, wo["required_habilitation_id"])
    if dst == "closed" and wo["kind"] == "preventive":
        left = conn.execute(
            "SELECT count(*) AS n FROM work_order_checklist_items WHERE work_order_id = %s AND NOT is_done",
            (wo_id,)).fetchone()["n"]
        if left:
            raise HTTPException(409, f"Checklist incomplète ({left} point(s) restant(s))")

    conn.execute(
        "UPDATE work_orders SET status = %s, assigned_to = %s, "
        "downtime_minutes = coalesce(%s, downtime_minutes), closing_comment = coalesce(%s, closing_comment) "
        "WHERE id = %s",
        (dst, assignee, body.downtime_minutes, body.closing_comment, wo_id),
    )
    return _detail(conn, wo_id)


# ---------- Checklist, temps, pièces ----------
@router.post("/{wo_id}/checklist", response_model=WorkOrderDetail, status_code=201)
def add_checklist_item(wo_id: UUID, body: ChecklistAdd, user: CurrentUser = Depends(require_roles(*STAFF)),
                       conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    conn.execute(
        "INSERT INTO work_order_checklist_items (organization_id, work_order_id, position, label) "
        "SELECT %s, %s, coalesce(max(position) + 1, 0), %s FROM work_order_checklist_items WHERE work_order_id = %s",
        (user.org_id, wo_id, body.label.strip(), wo_id))
    return _detail(conn, wo_id)


@router.patch("/{wo_id}/checklist/{item_id}", response_model=WorkOrderDetail)
def toggle_checklist_item(wo_id: UUID, item_id: UUID, body: ChecklistToggle,
                          user: CurrentUser = Depends(require_roles(*STAFF)), conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    done = conn.execute(
        "UPDATE work_order_checklist_items SET is_done = %s, done_at = %s, done_by = %s, note = coalesce(%s, note) "
        "WHERE id = %s AND work_order_id = %s RETURNING id",
        (body.is_done, datetime.now(timezone.utc) if body.is_done else None, user.id if body.is_done else None,
         body.note, item_id, wo_id)).fetchone()
    if not done:
        raise HTTPException(404, "Point de checklist introuvable")
    return _detail(conn, wo_id)


@router.post("/{wo_id}/time", response_model=WorkOrderDetail, status_code=201)
def log_time(wo_id: UUID, body: TimeEntryIn, user: CurrentUser = Depends(require_roles(*STAFF)),
             conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    conn.execute(
        "INSERT INTO work_order_time_entries (organization_id, work_order_id, user_id, minutes, note) "
        "VALUES (%s, %s, %s, %s, %s)", (user.org_id, wo_id, user.id, body.minutes, body.note))
    return _detail(conn, wo_id)


@router.post("/{wo_id}/parts", response_model=WorkOrderDetail, status_code=201)
def add_part(wo_id: UUID, body: PartIn, user: CurrentUser = Depends(require_roles(*STAFF)),
             conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    conn.execute(
        "INSERT INTO work_order_parts (organization_id, work_order_id, label, quantity, unit) "
        "VALUES (%s, %s, %s, %s, %s)", (user.org_id, wo_id, body.label.strip(), body.quantity, body.unit))
    return _detail(conn, wo_id)


@router.delete("/{wo_id}/parts/{part_id}", response_model=WorkOrderDetail)
def remove_part(wo_id: UUID, part_id: UUID, user: CurrentUser = Depends(require_roles(*STAFF)),
                conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    conn.execute("DELETE FROM work_order_parts WHERE id = %s AND work_order_id = %s", (part_id, wo_id))
    return _detail(conn, wo_id)


@router.delete("/{wo_id}", status_code=204)
def delete_work_order(wo_id: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Supprime un ordre créé par erreur : seulement « ouvert » ou « annulé », et sans temps saisi.
    Un ordre démarré ou clôturé fait partie de l'historique (MTBF, MTTR) : on l'annule, on ne l'efface pas."""
    wo = _get(conn, wo_id, lock=True)
    if wo["status"] == "closed":
        raise HTTPException(409, "Un ordre clôturé fait partie de l'historique : il ne peut pas être supprimé.")
    if wo["status"] in ("in_progress", "waiting_part"):
        raise HTTPException(409, "Cet ordre est en cours : annulez-le d'abord, puis supprimez-le si besoin.")
    hours = conn.execute("SELECT count(*) AS n FROM work_order_time_entries WHERE work_order_id = %s", (wo_id,)).fetchone()["n"]
    if hours:
        raise HTTPException(409, "Du temps a déjà été saisi sur cet ordre : il fait partie de l'historique.")
    # la demande d'intervention d'origine redevient « à traiter »
    conn.execute("UPDATE intervention_requests SET status = 'new', reviewed_by = NULL, reviewed_at = NULL "
                 "WHERE work_order_id = %s", (wo_id,))
    conn.execute("DELETE FROM work_orders WHERE id = %s", (wo_id,))  # checklist, pièces, pièces jointes : cascade
    return Response(status_code=204)


@router.delete("/{wo_id}/checklist/{item_id}", response_model=WorkOrderDetail)
def remove_checklist_item(wo_id: UUID, item_id: UUID, user: CurrentUser = Depends(require_roles(*STAFF)),
                          conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    if not conn.execute("DELETE FROM work_order_checklist_items WHERE id = %s AND work_order_id = %s RETURNING id",
                        (item_id, wo_id)).fetchone():
        raise HTTPException(404, "Point de checklist introuvable")
    return _detail(conn, wo_id)


@router.delete("/{wo_id}/time/{entry_id}", response_model=WorkOrderDetail)
def remove_time_entry(wo_id: UUID, entry_id: UUID, user: CurrentUser = Depends(require_roles(*STAFF)),
                      conn=Depends(tenant_db)):
    _assert_can_work(_get(conn, wo_id, lock=True), user)
    entry = conn.execute("SELECT user_id FROM work_order_time_entries WHERE id = %s AND work_order_id = %s",
                         (entry_id, wo_id)).fetchone()
    if not entry:
        raise HTTPException(404, "Saisie de temps introuvable")
    if user.role != "admin" and entry["user_id"] != user.id:
        raise HTTPException(403, "Vous ne pouvez retirer que votre propre temps")
    conn.execute("DELETE FROM work_order_time_entries WHERE id = %s", (entry_id,))
    return _detail(conn, wo_id)
