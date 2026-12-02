import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, status

from .. import config, demo
from ..db import anon_connection, tenant_connection
from ..deps import CurrentUser, current_user, tenant_db
from ..ratelimit import client_ip, limiter
from ..schemas import DeleteAccountIn, LoginIn, MeOut, RegisterIn, TokenOut
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, request: Request):
    limiter.check(("register", client_ip(request)), 5, 3600)
    """Crée une organisation et son premier administrateur."""
    try:
        with anon_connection() as conn:
            row = conn.execute(
                "SELECT * FROM register_organization(%s, %s, %s, %s)",
                (body.organization_name.strip(), body.email, hash_password(body.password), body.full_name.strip()),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cet email est déjà utilisé")
    with tenant_connection(row["org_id"]) as conn:  # durée d'essai configurable (TRIAL_DAYS)
        conn.execute("UPDATE organizations SET trial_ends_at = now() + make_interval(days => %s) WHERE id = %s",
                     (config.TRIAL_DAYS, row["org_id"]))
    return TokenOut(access_token=create_access_token(row["user_id"], row["org_id"], "admin"))


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request):
    ip = client_ip(request)
    limiter.check(("login-ip", ip), 20, 300)
    limiter.check(("login-email", body.email.lower()), 10, 900)
    with anon_connection() as conn:
        user = conn.execute("SELECT * FROM auth_lookup_user(%s)", (body.email,)).fetchone()
    if not user or not user["is_active"] or not verify_password(user["password_hash"], body.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email ou mot de passe incorrect")
    return TokenOut(access_token=create_access_token(user["id"], user["organization_id"], user["role"]))


@router.get("/me", response_model=MeOut)
def me(user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    row = conn.execute(
        "SELECT id, organization_id, email, full_name, role FROM users WHERE id = %s", (user.id,)
    ).fetchone()
    if not row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Utilisateur introuvable")
    return {**row, "is_demo": demo.is_demo_email(row["email"])}


def _deletion_mode(conn, user: CurrentUser) -> str:
    """'anonymize' : le compte est anonymisé (l'historique de l'entreprise est conservé).
    'delete_organization' : dernier utilisateur de l'espace, la suppression efface tout l'espace.
    'blocked' : dernier administrateur alors que d'autres comptes actifs existent."""
    if user.role != "admin":
        return "anonymize"
    other_admins = conn.execute(
        "SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND is_active AND id <> %s", (user.id,)).fetchone()["n"]
    if other_admins:
        return "anonymize"
    others = conn.execute("SELECT count(*)::int AS n FROM users WHERE is_active AND id <> %s", (user.id,)).fetchone()["n"]
    return "blocked" if others else "delete_organization"


@router.get("/me/deletion")
def deletion_info(user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    """Ce qui se passera si l'utilisateur supprime son compte (affiché avant de confirmer)."""
    return {"mode": _deletion_mode(conn, user)}


@router.delete("/me", status_code=204)
def delete_account(body: DeleteAccountIn, user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    """Suppression du compte par l'utilisateur lui-même (exigée par les stores d'applications).
    Mot de passe redemandé. L'historique de l'entreprise (OT, temps passés) est conservé, anonymisé ; si l'utilisateur
    est seul dans son espace, il doit confirmer la suppression de tout l'espace."""
    limiter.check(("delete-account", str(user.id)), 5, 900)
    row = conn.execute("SELECT password_hash FROM users WHERE id = %s", (user.id,)).fetchone()
    if not row or not verify_password(row["password_hash"], body.password):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Mot de passe incorrect")
    mode = _deletion_mode(conn, user)
    if mode == "blocked":
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "Vous êtes le dernier administrateur : nommez-en un autre (page Équipe) avant de supprimer votre compte.")
    if mode == "delete_organization":
        if not body.delete_organization:
            raise HTTPException(status.HTTP_409_CONFLICT,
                                "Vous êtes seul dans cet espace : sa suppression effacera toutes les données. Confirmez-la explicitement.")
        conn.execute("DELETE FROM organizations WHERE id = %s", (user.org_id,))
        return
    conn.execute("DELETE FROM user_habilitations WHERE user_id = %s", (user.id,))
    conn.execute(
        """UPDATE users SET is_active = false, full_name = 'Compte supprimé', password_hash = '!',
                  email = 'supprime-' || id::text || '@supprime.invalid' WHERE id = %s""", (user.id,))
