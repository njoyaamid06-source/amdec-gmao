"""Règles métier partagées entre les routeurs."""
import psycopg
from fastapi import HTTPException


def ensure_assignable(conn, user_id) -> None:
    if user_id is None:
        return
    ok = conn.execute(
        "SELECT 1 FROM users WHERE id = %s AND is_active AND role IN ('admin', 'technician')", (user_id,)
    ).fetchone()
    if not ok:
        raise HTTPException(422, "Utilisateur à assigner introuvable, inactif ou sans rôle technicien")


def ensure_habilitation(conn, user_id, habilitation_id) -> None:
    """Refuse l'assignation si l'habilitation requise est absente ou expirée."""
    if user_id is None or habilitation_id is None:
        return
    ok = conn.execute("SELECT user_has_habilitation(%s, %s) AS ok", (user_id, habilitation_id)).fetchone()["ok"]
    if not ok:
        raise HTTPException(409, "Le technicien n'a pas l'habilitation requise (absente ou expirée)")


def insert_work_order(conn, org_id, created_by, d: dict) -> dict:
    ensure_assignable(conn, d.get("assigned_to"))
    ensure_habilitation(conn, d.get("assigned_to"), d.get("required_habilitation_id"))
    params = {
        "org": org_id, "created_by": created_by, "title": d["title"], "description": d.get("description"),
        "kind": d.get("kind", "corrective"), "priority": d.get("priority", "normal"),
        "equipment_id": d.get("equipment_id"), "assigned_to": d.get("assigned_to"),
        "scheduled_for": d.get("scheduled_for"), "due_date": d.get("due_date"),
        "is_failure": bool(d.get("is_failure")), "hab": d.get("required_habilitation_id"),
    }
    try:
        row = conn.execute(
            """INSERT INTO work_orders (organization_id, title, description, kind, priority, equipment_id,
                    assigned_to, created_by, scheduled_for, due_date, is_failure, required_habilitation_id)
               VALUES (%(org)s, %(title)s, %(description)s, %(kind)s, %(priority)s, %(equipment_id)s,
                    %(assigned_to)s, %(created_by)s, %(scheduled_for)s, %(due_date)s, %(is_failure)s, %(hab)s)
               RETURNING id, number""",
            params,
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(422, "Équipement ou habilitation introuvable")
    items = d.get("checklist") or []
    if items:
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO work_order_checklist_items (organization_id, work_order_id, position, label) "
                "VALUES (%s, %s, %s, %s)",
                [(org_id, row["id"], i, label) for i, label in enumerate(items)],
            )
    return row
