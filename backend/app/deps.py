from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from . import billing, demo
from .db import tenant_connection
from .security import decode_token

bearer = HTTPBearer(auto_error=True)


class CurrentUser(BaseModel):
    id: UUID
    org_id: UUID
    role: str
    is_demo: bool = False


def _claims(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> CurrentUser:
    try:
        p = decode_token(creds.credentials)
        return CurrentUser(id=p["sub"], org_id=p["org"], role=p["role"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Jeton invalide ou expiré")


SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def _billing_exempt(request: Request) -> bool:
    """Toujours permis, même en lecture seule : payer, et supprimer son compte."""
    path = request.url.path
    return path.startswith("/billing") or (request.method == "DELETE" and path == "/auth/me")


def tenant_db(request: Request, claims: CurrentUser = Depends(_claims)):
    """Connexion liée à l'organisation du jeton. Le rôle et l'état du compte sont relus
    en base à chaque requête : un compte désactivé ou rétrogradé est effectif immédiatement."""
    with tenant_connection(claims.org_id) as conn:
        row = conn.execute("SELECT role, is_active, email FROM users WHERE id = %s", (claims.id,)).fetchone()
        if not row or not row["is_active"]:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Compte désactivé ou introuvable")
        claims.role = row["role"]
        claims.is_demo = demo.is_demo_email(row["email"])
        if claims.is_demo and request.method not in SAFE_METHODS and demo.forbidden_in_demo(request.method, request.url.path):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Action désactivée dans la démonstration (comptes, abonnement).")
        if request.method not in SAFE_METHODS and not _billing_exempt(request):
            org = conn.execute("SELECT trial_ends_at, subscription_status FROM organizations WHERE id = %s",
                               (claims.org_id,)).fetchone()
            if org and not billing.compute_state(org)["can_write"]:
                raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED,
                                    "Votre période d'essai est terminée : AMDEC est en lecture seule. "
                                    "Un administrateur peut souscrire un abonnement (menu Abonnement).")
        yield conn


def current_user(claims: CurrentUser = Depends(_claims), _conn=Depends(tenant_db)) -> CurrentUser:
    return claims


def require_roles(*roles: str):
    def checker(user: CurrentUser = Depends(current_user)) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants")
        return user

    return checker
