"""Abonnement : essai gratuit, état d'accès, paiement via Stripe (API REST, sans bibliothèque supplémentaire).

Règles d'accès
- Essai gratuit à la création de l'espace (TRIAL_DAYS, 14 par défaut), sans carte bancaire.
- Abonnement actif (ou en essai côté Stripe) : accès complet. Paiement en retard (past_due) : accès complet + alerte,
  le temps que Stripe réessaie. Abonnement résilié ou impayé : lecture seule.
- Fin d'essai sans abonnement : LECTURE SEULE (les données restent consultables, rien n'est supprimé).
"""
import hashlib
import hmac
import json
import logging
import time
from datetime import datetime, timezone
from math import ceil

import httpx
from fastapi import HTTPException

from . import config

log = logging.getLogger("amdec.billing")
WRITE_OK_STATUSES = ("active", "trialing", "past_due")
SIGNATURE_TOLERANCE_SECONDS = 300


def payments_enabled() -> bool:
    return bool(config.STRIPE_SECRET_KEY and config.STRIPE_WEBHOOK_SECRET and config.STRIPE_PRICE_ID)


def compute_state(org: dict, now: datetime | None = None) -> dict:
    """État d'accès d'une organisation à partir de sa ligne `organizations`."""
    now = now or datetime.now(timezone.utc)
    st = org.get("subscription_status")
    trial_end = org["trial_ends_at"]
    in_trial = now < trial_end
    if st in ("active", "trialing"):
        state = "active"
    elif st == "past_due":
        state = "past_due"
    elif in_trial:
        state = "trial"
    else:
        state = "expired"
    return {
        "state": state,
        "can_write": state != "expired",
        "trial_ends_at": trial_end,
        "trial_days_left": max(0, ceil((trial_end - now).total_seconds() / 86400)) if in_trial else 0,
        "subscription_status": st,
        "current_period_end": org.get("current_period_end"),
        "cancel_at_period_end": bool(org.get("cancel_at_period_end")),
    }


# ---------------------------------------------------------------------------- Stripe

def _flatten(data: dict, prefix: str = "") -> dict:
    """{'a': {'b': 1}, 'c': [{'d': 2}]} -> {'a[b]': 1, 'c[0][d]': 2} (format attendu par l'API Stripe)."""
    out = {}
    for k, v in data.items():
        key = f"{prefix}[{k}]" if prefix else str(k)
        if isinstance(v, dict):
            out.update(_flatten(v, key))
        elif isinstance(v, list):
            for i, item in enumerate(v):
                out.update(_flatten({str(i): item}, key))
        elif isinstance(v, bool):
            out[key] = "true" if v else "false"
        elif v is not None:
            out[key] = str(v)
    return out


def stripe_post(path: str, data: dict) -> dict:
    if not payments_enabled():
        raise HTTPException(503, "Le paiement en ligne n'est pas encore activé sur ce serveur.")
    try:
        r = httpx.post(f"https://api.stripe.com/v1{path}", auth=(config.STRIPE_SECRET_KEY, ""), data=_flatten(data),
                       timeout=httpx.Timeout(20.0, connect=10.0))
    except httpx.HTTPError as e:
        log.warning("Stripe injoignable (%s)", type(e).__name__)
        raise HTTPException(502, "Le service de paiement est injoignable pour le moment. Réessayez.")
    if r.status_code >= 400:
        log.warning("Stripe HTTP %s sur %s : %s", r.status_code, path, r.text[:300])
        raise HTTPException(502, "Le service de paiement a refusé la demande (voir les journaux du serveur).")
    return r.json()


def verify_signature(payload: bytes, header: str, secret: str, now: float | None = None) -> bool:
    """Signature Stripe : en-tête `t=<horodatage>,v1=<hmac>` ; hmac = SHA-256 de « t.payload » avec le secret du webhook."""
    try:
        parts = [p.split("=", 1) for p in header.split(",")]
        t = next(v for k, v in parts if k == "t")
        sigs = [v for k, v in parts if k == "v1"]
        ts = int(t)
    except (StopIteration, ValueError):
        return False
    if abs((now if now is not None else time.time()) - ts) > SIGNATURE_TOLERANCE_SECONDS:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, s) for s in sigs)


def _period_end(sub: dict):
    ts = sub.get("current_period_end")
    if ts is None:  # versions récentes de l'API : la période est portée par les lignes de l'abonnement
        items = (sub.get("items") or {}).get("data") or []
        ts = items[0].get("current_period_end") if items else None
    return datetime.fromtimestamp(ts, timezone.utc) if isinstance(ts, (int, float)) else None


def parse_event(payload: bytes) -> tuple[str, dict]:
    ev = json.loads(payload)
    return ev.get("type", ""), (ev.get("data") or {}).get("object") or {}


def subscription_update_args(obj: dict) -> tuple | None:
    """Arguments de billing_apply_subscription pour un objet « subscription » Stripe (None si inexploitable)."""
    customer, status = obj.get("customer"), obj.get("status")
    if not isinstance(customer, str) or not isinstance(status, str):
        return None
    org = (obj.get("metadata") or {}).get("org_id")
    return (org, customer, obj.get("id"), status, _period_end(obj), bool(obj.get("cancel_at_period_end")))
