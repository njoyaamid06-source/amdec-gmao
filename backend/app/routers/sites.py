from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response

from ..deps import CurrentUser, current_user, require_roles, tenant_db
from ..schemas import SiteIn, SiteOut

router = APIRouter(prefix="/sites", tags=["sites"])


@router.get("", response_model=list[SiteOut])
def list_sites(_: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    return conn.execute("SELECT id, name, address FROM sites ORDER BY name").fetchall()


@router.post("", response_model=SiteOut, status_code=201)
def create_site(body: SiteIn, user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    return conn.execute(
        "INSERT INTO sites (organization_id, name, address) VALUES (%s, %s, %s) RETURNING id, name, address",
        (user.org_id, body.name, body.address),
    ).fetchone()


@router.delete("/{site_id}", status_code=204)
def delete_site(site_id: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    n = conn.execute("SELECT count(*) AS n FROM equipments WHERE site_id = %s", (site_id,)).fetchone()["n"]
    if n:
        raise HTTPException(409, f"Ce site contient encore {n} équipement(s). Déplacez-les vers un autre site avant de le supprimer.")
    if not conn.execute("DELETE FROM sites WHERE id = %s RETURNING id", (site_id,)).fetchone():
        raise HTTPException(404, "Site introuvable")
    return Response(status_code=204)
