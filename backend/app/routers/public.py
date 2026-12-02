from fastapi import APIRouter, HTTPException, Path, Request

from ..db import anon_connection
from ..ratelimit import client_ip, limiter
from ..schemas import PublicEquipmentOut, PublicRequestIn, PublicRequestOut

router = APIRouter(prefix="/public/qr", tags=["public"])

TOKEN = Path(..., min_length=8, max_length=64, pattern="^[A-Za-z0-9]+$")


@router.get("/{token}", response_model=PublicEquipmentOut)
def equipment_from_qr(request: Request, token: str = TOKEN):
    limiter.check(("qr-get", client_ip(request)), 120, 60)
    with anon_connection() as conn:
        row = conn.execute("SELECT * FROM public_equipment_by_qr(%s)", (token,)).fetchone()
    if not row:
        raise HTTPException(404, "QR code inconnu")
    return row


@router.post("/{token}/requests", response_model=PublicRequestOut, status_code=201)
def create_request(body: PublicRequestIn, request: Request, token: str = TOKEN):
    """Demande d'intervention SANS compte (scan du QR sur la machine)."""
    limiter.check(("qr-post", client_ip(request)), 10, 600)
    limiter.check(("qr-post-machine", token), 30, 600)
    with anon_connection() as conn:
        row = conn.execute(
            "SELECT create_public_request(%s, %s, %s, %s) AS id",
            (token, body.requester_name, body.requester_contact or "", body.description),
        ).fetchone()
    if not row["id"]:
        raise HTTPException(404, "QR code inconnu")
    return PublicRequestOut(id=row["id"])
