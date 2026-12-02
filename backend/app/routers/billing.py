import logging
from math import ceil

from fastapi import APIRouter, Depends, HTTPException, Request

from .. import billing, config
from ..db import anon_connection
from ..deps import CurrentUser, current_user, require_roles, tenant_db

log = logging.getLogger("amdec.billing")
router = APIRouter(prefix="/billing", tags=["billing"])


def _org(conn, user: CurrentUser) -> dict:
    return conn.execute("SELECT * FROM organizations WHERE id = %s", (user.org_id,)).fetchone()


@router.get("")
def get_billing(user: CurrentUser = Depends(current_user), conn=Depends(tenant_db)):
    """État de l'abonnement (visible par tous les comptes de l'organisation : bandeau d'essai)."""
    return {**billing.compute_state(_org(conn, user)), "payments_enabled": billing.payments_enabled(),
            "price_label": config.PLAN_PRICE_LABEL or None, "trial_days": config.TRIAL_DAYS}


@router.post("/checkout")
def checkout(user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Page de paiement Stripe pour souscrire. Si l'essai court encore, le premier prélèvement est reporté à sa fin."""
    org = _org(conn, user)
    state = billing.compute_state(org)
    if state["state"] in ("active", "past_due"):
        raise HTTPException(409, "Un abonnement est déjà en cours : utilisez « Gérer mon abonnement ».")
    customer = org["stripe_customer_id"]
    if not customer:
        me = conn.execute("SELECT email FROM users WHERE id = %s", (user.id,)).fetchone()
        customer = billing.stripe_post("/customers", {"name": org["name"], "email": me["email"], "preferred_locales": ["fr"],
                                                      "metadata": {"org_id": str(user.org_id)}})["id"]
        conn.execute("UPDATE organizations SET stripe_customer_id = %s WHERE id = %s", (customer, user.org_id))
    base = config.PUBLIC_BASE_URL.rstrip("/")
    params = {
        "mode": "subscription", "customer": customer, "client_reference_id": str(user.org_id), "locale": "fr",
        "line_items": [{"price": config.STRIPE_PRICE_ID, "quantity": 1}], "allow_promotion_codes": True,
        "success_url": f"{base}/abonnement?paiement=ok", "cancel_url": f"{base}/abonnement?paiement=annule",
        "subscription_data": {"metadata": {"org_id": str(user.org_id)}},
    }
    if state["state"] == "trial" and state["trial_days_left"] >= 1:
        params["subscription_data"]["trial_period_days"] = state["trial_days_left"]
    return {"url": billing.stripe_post("/checkout/sessions", params)["url"]}


@router.post("/portal")
def portal(user: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Portail Stripe : moyen de paiement, factures, résiliation."""
    customer = _org(conn, user)["stripe_customer_id"]
    if not customer:
        raise HTTPException(409, "Aucun abonnement à gérer pour le moment.")
    return {"url": billing.stripe_post("/billing_portal/sessions", {
        "customer": customer, "locale": "fr",
        "return_url": f"{config.PUBLIC_BASE_URL.rstrip('/')}/abonnement"})["url"]}


@router.post("/webhook", include_in_schema=False)
async def webhook(request: Request):
    """Appelé par Stripe (sans connexion utilisateur) : authentifié uniquement par la signature du message."""
    if not billing.payments_enabled():
        raise HTTPException(503, "Paiement non configuré")
    payload = await request.body()
    if not billing.verify_signature(payload, request.headers.get("stripe-signature", ""), config.STRIPE_WEBHOOK_SECRET):
        raise HTTPException(400, "Signature invalide")
    try:
        etype, obj = billing.parse_event(payload)
    except ValueError:
        raise HTTPException(400, "Message illisible")
    if etype in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
        args = billing.subscription_update_args(obj)
        if args:
            try:
                with anon_connection() as conn:
                    found = conn.execute("SELECT billing_apply_subscription(%s, %s, %s, %s, %s, %s) AS id", args).fetchone()["id"]
            except Exception:  # identifiant d'organisation mal formé, base indisponible...
                log.exception("Webhook Stripe : mise à jour impossible")
                raise HTTPException(500, "Erreur de traitement")  # Stripe réessaiera
            if not found:
                log.warning("Webhook Stripe : aucune organisation pour le client %s", args[1])
    return {"received": True}
