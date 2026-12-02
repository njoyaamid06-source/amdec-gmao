from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from .. import config
from .. import demo as demo_core
from ..ratelimit import client_ip, limiter
from ..schemas import TokenOut

router = APIRouter(prefix="/demo", tags=["demo"])


class DemoLoginIn(BaseModel):
    profile: Literal["admin", "technician", "requester"]


@router.get("/status")
def demo_status():
    """La page de connexion affiche « Essayer la démo » seulement si le serveur est en mode démonstration."""
    return {"enabled": config.DEMO_MODE}


@router.post("/login", response_model=TokenOut)
def demo_login(body: DemoLoginIn, request: Request):
    """Entre dans l'entreprise fictive (créée ou remise à zéro si nécessaire) avec le profil choisi."""
    if not config.DEMO_MODE:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Le mode démonstration n'est pas activé sur ce serveur.")
    limiter.check(("demo-login", client_ip(request)), 40, 3600)
    return TokenOut(access_token=demo_core.login_token(body.profile))
