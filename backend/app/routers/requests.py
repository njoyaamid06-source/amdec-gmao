from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Response

from ..deps import CurrentUser, current_user, require_roles, tenant_db
from ..schemas import (Priority, RequestAccept, RequestAcceptOut, RequestCreate, RequestOut, RequestReject)
from ..services import insert_work_order

router = APIRouter(prefix="/requests", tags=["requests"])

REQ_SELECT = """
SELECT r.id, r.equipment_id, e.name AS equipment_name, r.requester_name, r.requester_contact,
       r.description, r.priority, r.status, r.work_order_id, w.number AS work_order_number,
       r.reject_reason, r.created_at, r.requester_user_id
FROM intervention_requests r
JOIN equipments e ON e.id = r.equipment_id
LEFT JOIN work_orders w ON w.id = r.work_order_id"""


def _get(conn, rid, user: CurrentUser):
    row = conn.execute(REQ_SELECT + " WHERE r.id = %s", (rid,)).fetchone()
    # un demandeur ne voit que ses propres demandes
    if not row or (user.role == "requester" and row["requester_user_id"] != user.id):
        raise HTTPException(404, "Demande introuvable")
    return row


@router.get("", response_model=list[RequestOut])
def list_requests(
    status: str | None = Query(None, pattern="^(new|accepted|rejected)$"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: CurrentUser = Depends(current_user),
    conn=Depends(tenant_db),
):
    return conn.execute(
        REQ_SELECT + """ WHERE (%(status)s::text IS NULL OR r.status::text = %(status)s)
                           AND (%(uid)s::uuid IS NULL OR r.requester_user_id = %(uid)s)
                         ORDER BY r.created_at DESC LIMIT %(limit)s OFFSET %(offset)s""",
        {"status": status, "uid": user.id if user.role == "requester" else None, "limit": limit, "offset": offset},
    ).fetchall()


@router.post("", response_model=RequestOut, status_code=201)
def create_request(body: RequestCreate, user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    """Demande d'intervention d'un utilisateur connecté (tous rôles)."""
    me = conn.execute("SELECT full_name, email FROM users WHERE id = %s", (user.id,)).fetchone()
    try:
        row = conn.execute(
            """INSERT INTO intervention_requests (organization_id, equipment_id, requester_user_id, requester_name,
                    requester_contact, description, priority)
               VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            (user.org_id, body.equipment_id, user.id, me["full_name"], me["email"], body.description.strip(),
             body.priority),
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(422, "Équipement introuvable")
    return _get(conn, row["id"], user)


@router.get("/{rid}", response_model=RequestOut)
def get_request(rid: UUID, user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    return _get(conn, rid, user)


@router.post("/{rid}/accept", response_model=RequestAcceptOut)
def accept_request(rid: UUID, body: RequestAccept, user: CurrentUser = Depends(require_roles("admin")),
                   conn=Depends(tenant_db)):
    """Transforme la demande en ordre de travail correctif."""
    req = conn.execute(
        """SELECT r.id, r.status, r.description, r.priority, r.requester_name, r.requester_contact,
                  r.equipment_id, e.name AS equipment_name
           FROM intervention_requests r JOIN equipments e ON e.id = r.equipment_id
           WHERE r.id = %s FOR UPDATE OF r""",
        (rid,),
    ).fetchone()
    if not req:
        raise HTTPException(404, "Demande introuvable")
    if req["status"] != "new":
        raise HTTPException(409, "Cette demande a déjà été traitée")

    who = req["requester_name"] + (f" ({req['requester_contact']})" if req["requester_contact"] else "")
    wo = insert_work_order(conn, user.org_id, user.id, {
        "title": body.title or f"{req['equipment_name']} - {req['description'][:80]}",
        "description": f"{req['description']}\n\nDemandé par {who}",
        "kind": "corrective", "priority": body.priority or req["priority"],
        "equipment_id": req["equipment_id"], "assigned_to": body.assigned_to, "due_date": body.due_date,
        "is_failure": True, "required_habilitation_id": body.required_habilitation_id,
    })
    conn.execute(
        "UPDATE intervention_requests SET status = 'accepted', work_order_id = %s, reviewed_by = %s, "
        "reviewed_at = now() WHERE id = %s",
        (wo["id"], user.id, rid),
    )
    return {"request_id": rid, "work_order_id": wo["id"], "work_order_number": wo["number"]}


@router.post("/{rid}/reject", response_model=RequestOut)
def reject_request(rid: UUID, body: RequestReject, user: CurrentUser = Depends(require_roles("admin")),
                   conn=Depends(tenant_db)):
    row = conn.execute(
        "UPDATE intervention_requests SET status = 'rejected', reject_reason = %s, reviewed_by = %s, "
        "reviewed_at = now() WHERE id = %s AND status = 'new' RETURNING id",
        (body.reason.strip(), user.id, rid),
    ).fetchone()
    if not row:
        exists = conn.execute("SELECT 1 FROM intervention_requests WHERE id = %s", (rid,)).fetchone()
        raise HTTPException(409 if exists else 404, "Demande déjà traitée" if exists else "Demande introuvable")
    return _get(conn, rid, user)


@router.delete("/{rid}", status_code=204)
def delete_request(rid: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Supprime une demande non traitée ou rejetée (une demande acceptée est liée à un ordre de travail)."""
    row = conn.execute("SELECT status FROM intervention_requests WHERE id = %s", (rid,)).fetchone()
    if not row:
        raise HTTPException(404, "Demande introuvable")
    if row["status"] == "accepted":
        raise HTTPException(409, "Cette demande a été acceptée : elle est liée à un ordre de travail. Supprimez plutôt l'ordre.")
    conn.execute("DELETE FROM intervention_requests WHERE id = %s", (rid,))
    return Response(status_code=204)
