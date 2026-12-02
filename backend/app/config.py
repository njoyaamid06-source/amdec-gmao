import os

DATABASE_URL = os.environ["DATABASE_URL"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "720"))
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://localhost:3000")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")]

# "production" sur le serveur : active les protections (voir production_problems) et coupe /docs.
APP_ENV = os.getenv("APP_ENV", "development")
IS_PRODUCTION = APP_ENV == "production"

# Développement : autorise les pages ouvertes depuis le réseau local (téléphone sur le Wi-Fi).
# En production : aucune origine générique, seulement CORS_ORIGINS (et en pratique l'API est derrière /api, même origine).
_DEV_CORS_REGEX = r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"
CORS_ORIGIN_REGEX = os.getenv("CORS_ORIGIN_REGEX", "" if IS_PRODUCTION else _DEV_CORS_REGEX) or None

# Limitation du nombre de tentatives (connexion, inscription, signalements publics) : active en production.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT", "on" if IS_PRODUCTION else "off").lower() == "on"


def production_problems(jwt_secret: str, public_base_url: str, database_url: str) -> list[str]:
    """Réglages dangereux pour un serveur public. Le démarrage est refusé s'il y en a (APP_ENV=production)."""
    problems = []
    if len(jwt_secret) < 32 or "change-me" in jwt_secret.lower() or jwt_secret.lower() in {"secret", "testsecret"}:
        problems.append("JWT_SECRET trop faible : au moins 32 caractères aléatoires (ex. `openssl rand -base64 48`).")
    if not public_base_url.startswith("https://"):
        problems.append("PUBLIC_BASE_URL doit commencer par https:// (les QR codes et le hors ligne l'exigent).")
    if "_dev@" in database_url or ":gmao_app@" in database_url:
        problems.append("Le mot de passe de la base est celui de développement : définissez GMAO_APP_PASSWORD.")
    return problems

# ---------- Assistant IA ----------
# Fournisseur compatible « OpenAI chat completions » (Mistral par défaut ; "mock" = faux fournisseur pour les tests).
# Sans LLM_API_KEY, l'assistant est désactivé : le reste de l'application n'est pas affecté.
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "mistral").lower()
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "mistral-small-latest")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.mistral.ai/v1").rstrip("/")
# Plafonds de messages par jour (maîtrise des coûts et des abus)
AI_USER_DAILY_LIMIT = int(os.getenv("AI_USER_DAILY_LIMIT", "60"))
AI_ORG_DAILY_LIMIT = int(os.getenv("AI_ORG_DAILY_LIMIT", "300"))
AI_RATE_LIMIT = os.getenv("AI_RATE_LIMIT", "on").lower() == "on"

# ---------- Abonnement (essai gratuit + paiement Stripe) ----------
# Sans clés Stripe, l'essai gratuit fonctionne quand même ; seul le paiement en ligne est indisponible.
TRIAL_DAYS = int(os.getenv("TRIAL_DAYS", "30"))
STRIPE_SECRET_KEY = os.getenv("STRIPE_SECRET_KEY", "")
STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET", "")
STRIPE_PRICE_ID = os.getenv("STRIPE_PRICE_ID", "")
PLAN_PRICE_LABEL = os.getenv("PLAN_PRICE_LABEL", "")  # texte affiché, ex. « 29 € HT / mois » (le vrai prix est dans Stripe)

# ---------- Mode démonstration ----------
# DEMO_MODE=on : la page de connexion propose « Essayer la démo » (comptes fictifs, données d'exemple, remises à zéro
# automatiquement toutes les DEMO_RESET_HOURS heures). À réserver à un serveur de démonstration.
DEMO_MODE = os.getenv("DEMO_MODE", "off").lower() == "on"
DEMO_RESET_HOURS = float(os.getenv("DEMO_RESET_HOURS", "24"))
