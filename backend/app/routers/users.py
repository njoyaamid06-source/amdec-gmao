from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from psycopg import sql

from ..deps import CurrentUser, require_roles, tenant_db
from ..schemas import (HabilitationIn, HabilitationOut, UserCreate, UserHabilitationIn, UserOut, UserPatch)
from ..security import hash_password

router = APIRouter(tags=["users"])

USER_SELECT = """
SELECT u.id, u.email, u.full_name, u.role, u.is_active,
  coalesce((SELECT json_agg(json_build_object('habilitation_id', h.id, 'code', h.code, 'label', h.label,
                                              'expires_on', uh.expires_on) ORDER BY h.code)
            FROM user_habilitations uh JOIN habilitations h ON h.id = uh.habilitation_id
            WHERE uh.user_id = u.id), '[]'::json) AS habilitations
FROM users u"""


def _get_user(conn, user_id):
    row = conn.execute(USER_SELECT + " WHERE u.id = %s", (user_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Utilisateur introuvable")
    return row


@router.get("/users", response_model=list[UserOut])
def list_users(_: CurrentUser = Depends(require_roles("admin", "technician")), conn=Depends(tenant_db)):
    return conn.execute(USER_SELECT + " ORDER BY u.full_name").fetchall()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """L'admin crée un compte (technicien, demandeur...) avec un mot de passe initial."""
    try:
        row = conn.execute(
            "INSERT INTO users (organization_id, email, password_hash, full_name, role) "
            "VALUES (%s, lower(%s), %s, %s, %s) RETURNING id",
            (user.org_id, body.email, hash_password(body.password), body.full_name.strip(), body.role),
        ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "Cet email est déjà utilisé")
    return _get_user(conn, row["id"])


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: UUID, body: UserPatch, user: CurrentUser = Depends(require_roles("admin")),
                conn=Depends(tenant_db)):
    changes = body.model_dump(exclude_unset=True)
    for k in ("full_name", "role", "is_active", "password"):
        if k in changes and changes[k] is None:
            raise HTTPException(422, f"{k} ne peut pas être vide")
    if user_id == user.id and (changes.get("is_active") is False or changes.get("role", "admin") != "admin"):
        raise HTTPException(409, "Vous ne pouvez pas vous désactiver ou vous rétrograder vous-même")
    if "password" in changes:
        changes["password_hash"] = hash_password(changes.pop("password"))
    if changes:
        # clés issues du modèle Pydantic (liste blanche)
        sets = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in changes)
        done = conn.execute(sql.SQL("UPDATE users SET {} WHERE id = %s RETURNING id").format(sets),
                            (*changes.values(), user_id)).fetchone()
        if not done:
            raise HTTPException(404, "Utilisateur introuvable")
    return _get_user(conn, user_id)


# ---------- Habilitations ----------
@router.get("/habilitations", response_model=list[HabilitationOut])
def list_habilitations(_: CurrentUser = Depends(require_roles("admin", "technician")), conn=Depends(tenant_db)):
    return conn.execute("SELECT id, code, label FROM habilitations ORDER BY code").fetchall()


@router.post("/habilitations", response_model=HabilitationOut, status_code=201)
def create_habilitation(body: HabilitationIn, user: CurrentUser = Depends(require_roles("admin")),
                        conn=Depends(tenant_db)):
    try:
        return conn.execute(
            "INSERT INTO habilitations (organization_id, code, label) VALUES (%s, %s, %s) RETURNING id, code, label",
            (user.org_id, body.code.strip().upper(), body.label.strip()),
        ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "Ce code d'habilitation existe déjà")


@router.put("/users/{user_id}/habilitations/{habilitation_id}", response_model=UserOut)
def grant_habilitation(user_id: UUID, habilitation_id: UUID, body: UserHabilitationIn,
                       user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Accorde (ou met à jour la date d'expiration d') une habilitation."""
    try:
        conn.execute(
            """INSERT INTO user_habilitations (organization_id, user_id, habilitation_id, expires_on)
               VALUES (%s, %s, %s, %s)
               ON CONFLICT (user_id, habilitation_id) DO UPDATE SET expires_on = EXCLUDED.expires_on""",
            (user.org_id, user_id, habilitation_id, body.expires_on),
        )
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(404, "Utilisateur ou habilitation introuvable")
    return _get_user(conn, user_id)


@router.delete("/users/{user_id}/habilitations/{habilitation_id}", response_model=UserOut)
def revoke_habilitation(user_id: UUID, habilitation_id: UUID,
                        _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    conn.execute("DELETE FROM user_habilitations WHERE user_id = %s AND habilitation_id = %s",
                 (user_id, habilitation_id))
    return _get_user(conn, user_id)


@router.delete("/habilitations/{habilitation_id}", status_code=204)
def delete_habilitation(habilitation_id: UUID, _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Retire l'habilitation du catalogue (et de ceux qui l'avaient), sauf si un plan ou un ordre l'exige."""
    if not conn.execute("SELECT 1 FROM habilitations WHERE id = %s", (habilitation_id,)).fetchone():
        raise HTTPException(404, "Habilitation introuvable")
    plans = conn.execute("SELECT count(*) AS n FROM preventive_plans WHERE required_habilitation_id = %s", (habilitation_id,)).fetchone()["n"]
    wos = conn.execute("SELECT count(*) AS n FROM work_orders WHERE required_habilitation_id = %s", (habilitation_id,)).fetchone()["n"]
    if plans or wos:
        raise HTTPException(409, f"Cette habilitation est exigée par {plans} plan(s) préventif(s) et {wos} ordre(s) de travail. "
                                 "Changez d'abord leur exigence.")
    conn.execute("DELETE FROM habilitations WHERE id = %s", (habilitation_id,))
    return Response(status_code=204)
