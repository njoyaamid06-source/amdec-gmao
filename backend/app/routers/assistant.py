from typing import Literal

import jwt  # noqa: F401  (levée par _claims)
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import assistant as ai
from .. import config
from ..db import tenant_connection
from ..deps import CurrentUser, _claims
from ..ratelimit import RateLimiter

router = APIRouter(prefix="/assistant", tags=["assistant"])
ai_limiter = RateLimiter(config.AI_RATE_LIMIT)


class Msg(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatIn(BaseModel):
    messages: list[Msg] = Field(min_length=1, max_length=30)


def _staff(claims: CurrentUser = Depends(_claims)) -> dict:
    """Vérifie le compte en base (connexion courte, relâchée avant l'appel au fournisseur d'IA)."""
    with tenant_connection(claims.org_id) as conn:
        row = conn.execute("SELECT role, is_active, full_name FROM users WHERE id = %s", (claims.id,)).fetchone()
    if not row or not row["is_active"]:
        raise HTTPException(401, "Compte désactivé ou introuvable")
    if row["role"] not in ("admin", "technician"):
        raise HTTPException(403, "Droits insuffisants")
    return {"id": claims.id, "org_id": claims.org_id, "role": row["role"], "name": row["full_name"]}


@router.get("/status")
def status(_: dict = Depends(_staff)):
    return {"enabled": ai.get_provider() is not None, "daily_limit": config.AI_USER_DAILY_LIMIT}


@router.post("/chat")
def chat(body: ChatIn, user: dict = Depends(_staff)):
    provider = ai.get_provider()
    if provider is None:
        raise HTTPException(503, "L'assistant n'est pas activé sur ce serveur (clé du service d'IA manquante).")
    if body.messages[-1].role != "user":
        raise HTTPException(422, "Le dernier message doit venir de l'utilisateur")
    ai_limiter.check(("ai-min", user["id"]), 10, 60, "Doucement : trop de messages à la suite. Réessayez dans une minute.")
    ai_limiter.check(("ai-user", user["id"]), config.AI_USER_DAILY_LIMIT, 86400,
                     f"Limite de {config.AI_USER_DAILY_LIMIT} messages par jour atteinte. Revenez demain.")
    ai_limiter.check(("ai-org", user["org_id"]), config.AI_ORG_DAILY_LIMIT, 86400,
                     "La limite quotidienne de l'assistant pour votre organisation est atteinte.")
    try:
        return ai.chat(provider, user, [m.model_dump() for m in body.messages])
    except ai.LLMError as e:
        raise HTTPException(e.status, e.message)
