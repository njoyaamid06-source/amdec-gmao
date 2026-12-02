from io import BytesIO
from uuid import UUID

import psycopg
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from psycopg import sql

from ..config import PUBLIC_BASE_URL
from ..deps import CurrentUser, current_user, require_roles, tenant_db
from ..schemas import EquipmentIn, EquipmentOut, EquipmentPatch

router = APIRouter(prefix="/equipments", tags=["equipments"])

COLS = ("id, name, site_id, parent_id, code, category, manufacturer, model, serial_number, "
        "status, criticality, commissioned_on, notes, qr_token, created_at")


def _db_error(exc: Exception) -> HTTPException:
    if isinstance(exc, psycopg.errors.UniqueViolation):
        return HTTPException(status.HTTP_409_CONFLICT, "Ce code équipement existe déjà")
    if isinstance(exc, psycopg.errors.ForeignKeyViolation):
        return HTTPException(422, "Site ou équipement parent introuvable")
    raise exc


@router.get("", response_model=list[EquipmentOut])
def list_equipments(
    site_id: UUID | None = None,
    q: str | None = Query(None, max_length=80),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _: CurrentUser = Depends(current_user),
    conn=Depends(tenant_db),
):
    return conn.execute(
        f"""SELECT {COLS} FROM equipments
            WHERE (%(site)s::uuid IS NULL OR site_id = %(site)s)
              AND (%(q)s::text IS NULL OR name ILIKE '%%' || %(q)s || '%%' OR code ILIKE '%%' || %(q)s || '%%')
            ORDER BY name LIMIT %(limit)s OFFSET %(offset)s""",
        {"site": site_id, "q": q, "limit": limit, "offset": offset},
    ).fetchall()


@router.post("", response_model=EquipmentOut, status_code=201)
def create_equipment(body: EquipmentIn, user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    d = body.model_dump()
    try:
        return conn.execute(
            f"""INSERT INTO equipments (organization_id, name, site_id, parent_id, code, category, manufacturer,
                    model, serial_number, criticality, commissioned_on, notes)
                VALUES (%(org)s, %(name)s, %(site_id)s, %(parent_id)s, %(code)s, %(category)s, %(manufacturer)s,
                    %(model)s, %(serial_number)s, %(criticality)s, %(commissioned_on)s, %(notes)s)
                RETURNING {COLS}""",
            {**d, "org": user.org_id},
        ).fetchone()
    except (psycopg.errors.UniqueViolation, psycopg.errors.ForeignKeyViolation) as exc:
        raise _db_error(exc)


@router.get("/{equipment_id}", response_model=EquipmentOut)
def get_equipment(equipment_id: UUID, _: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    row = conn.execute(f"SELECT {COLS} FROM equipments WHERE id = %s", (equipment_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Équipement introuvable")
    return row


@router.patch("/{equipment_id}", response_model=EquipmentOut)
def update_equipment(equipment_id: UUID, body: EquipmentPatch,
                     _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        return get_equipment(equipment_id, _, conn)
    # les clés viennent du modèle Pydantic (liste blanche), jamais de l'utilisateur
    sets = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in changes)
    query = sql.SQL("UPDATE equipments SET {} WHERE id = %s RETURNING ").format(sets) + sql.SQL(COLS)
    try:
        row = conn.execute(query, (*changes.values(), equipment_id)).fetchone()
    except (psycopg.errors.UniqueViolation, psycopg.errors.ForeignKeyViolation) as exc:
        raise _db_error(exc)
    if not row:
        raise HTTPException(404, "Équipement introuvable")
    return row


@router.get("/{equipment_id}/qr.png")
def equipment_qr(equipment_id: UUID, base: str | None = Query(None, max_length=200, pattern=r"^https?://[A-Za-z0-9.\-]+(:\d{1,5})?$"),
                 _: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    """Image du QR code à imprimer et coller sur la machine.
    `base` : adresse du site telle que l'utilisateur la voit (ex. https://xxx.trycloudflare.com) ;
    à défaut, PUBLIC_BASE_URL. Ainsi le QR suit l'adresse réellement utilisée, sans réglage."""
    row = conn.execute("SELECT qr_token FROM equipments WHERE id = %s", (equipment_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Équipement introuvable")
    buf = BytesIO()
    qrcode.make(f"{base or PUBLIC_BASE_URL}/r/{row['qr_token']}").save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


@router.delete("/{equipment_id}", status_code=204)
def delete_equipment(equipment_id: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Supprime une machine SANS historique. Sinon : la passer « Hors service » (archivage)."""
    if not conn.execute("SELECT 1 FROM equipments WHERE id = %s", (equipment_id,)).fetchone():
        raise HTTPException(404, "Équipement introuvable")
    wo = conn.execute("SELECT count(*) AS n FROM work_orders WHERE equipment_id = %s", (equipment_id,)).fetchone()["n"]
    if wo:
        raise HTTPException(409, f"Cet équipement a un historique ({wo} ordre(s) de travail) : il ne peut pas être supprimé "
                                 "sans fausser les statistiques de pannes. Passez-le en « Hors service » pour l'archiver.")
    kids = conn.execute("SELECT count(*) AS n FROM equipments WHERE parent_id = %s", (equipment_id,)).fetchone()["n"]
    if kids:
        raise HTTPException(409, f"Cet équipement contient {kids} sous-équipement(s). Déplacez-les ou supprimez-les d'abord.")
    # plans préventifs, relevés de compteur et demandes sans suite partent avec lui (cascade en base)
    conn.execute("DELETE FROM equipments WHERE id = %s", (equipment_id,))
    return Response(status_code=204)
