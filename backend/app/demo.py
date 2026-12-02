"""Mode démonstration : une entreprise fictive avec des données d'exemple, remise à zéro automatiquement.

Utilisation : DEMO_MODE=on sur le serveur de démonstration. Les comptes de démo n'ont pas de mot de passe connu :
on y entre uniquement par POST /demo/login. Ils se reconnaissent à leur adresse en `@demo.amdec.invalid`.
Remise à zéro à la main : `python -m app.demo` (dans le conteneur du backend).

Les dates sont calculées par rapport à « maintenant » : le tableau de bord, le planning et les retards sont toujours
cohérents, quel que soit le jour de la remise à zéro.
"""
import datetime as dt
import logging
import random
import secrets

from psycopg.types.json import Jsonb

from . import config
from .db import anon_connection, close_pool, open_pool, tenant_connection
from .security import create_access_token, hash_password

log = logging.getLogger("amdec.demo")

DEMO_DOMAIN = "demo.amdec.invalid"
PROFILES = {  # profil proposé sur la page de connexion -> adresse du compte
    "admin": f"claire.martin@{DEMO_DOMAIN}",
    "technician": f"julien.bernard@{DEMO_DOMAIN}",
    "requester": f"marc.dupuis@{DEMO_DOMAIN}",
}
_LOCK_ID = 7_310_042  # verrou PostgreSQL : une seule remise à zéro à la fois


def is_demo_email(email: str) -> bool:
    return (email or "").lower().endswith("@" + DEMO_DOMAIN)


def forbidden_in_demo(method: str, path: str) -> bool:
    """Écritures refusées aux comptes de démo : gestion des comptes, abonnement, suppression du compte."""
    if path.startswith("/billing") or path.startswith("/users"):
        return True
    return method == "DELETE" and path == "/auth/me"


# ---------------------------------------------------------------- remise à zéro


def _lookup(email: str):
    with anon_connection() as conn:
        return conn.execute("SELECT * FROM auth_lookup_user(%s)", (email,)).fetchone()


def _age_hours() -> float | None:
    admin = _lookup(PROFILES["admin"])
    if not admin:
        return None
    with tenant_connection(admin["organization_id"]) as conn:
        row = conn.execute("SELECT extract(epoch FROM now() - created_at) / 3600.0 AS h FROM organizations WHERE id = %s",
                           (admin["organization_id"],)).fetchone()
    return float(row["h"]) if row else None


def ensure_fresh(force: bool = False) -> None:
    """Crée l'entreprise de démo si elle n'existe pas, ou la recrée si elle a plus de DEMO_RESET_HOURS heures."""
    def fresh() -> bool:
        age = _age_hours()
        return age is not None and age < config.DEMO_RESET_HOURS and not force

    if fresh():
        return
    with anon_connection() as lock:  # tenue pendant toute la remise à zéro : les autres visiteurs attendent
        lock.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK_ID,))
        if fresh():
            return
        reset()


def login_token(profile: str) -> str:
    ensure_fresh()
    user = _lookup(PROFILES[profile])
    return create_access_token(user["id"], user["organization_id"], user["role"], expire_minutes=240)


def reset() -> None:
    old = _lookup(PROFILES["admin"])
    if old:
        with tenant_connection(old["organization_id"]) as conn:
            conn.execute("DELETE FROM organizations WHERE id = %s", (old["organization_id"],))
    with anon_connection() as conn:
        row = conn.execute("SELECT * FROM register_organization(%s, %s, %s, %s)", (
            "Atelier Démo (données fictives)", PROFILES["admin"], hash_password(secrets.token_urlsafe(24)),
            "Claire Martin")).fetchone()
    with tenant_connection(row["org_id"]) as conn:
        _seed(conn, row["org_id"], row["user_id"])
    log.info("Entreprise de démonstration recréée")


# ---------------------------------------------------------------- données d'exemple

CHECKLISTS = {
    "huile": ["Contrôler le niveau d'huile", "Relever la température de l'huile", "Rechercher des fuites visibles", "Noter les valeurs relevées"],
    "graissage": ["Nettoyer les guides", "Graisser les guides et les colonnes", "Vérifier le jeu des coulisseaux"],
    "compresseur": ["Mettre la machine en sécurité (consignation)", "Remplacer l'huile et le filtre", "Contrôler l'étanchéité", "Remettre en service et relever les heures"],
    "separateur": ["Consigner le compresseur", "Remplacer le séparateur d'huile", "Contrôler la pression différentielle", "Remettre en service"],
    "pont": ["Vérifier les freins et les fins de course", "Contrôler l'état du câble et du crochet", "Tester l'arrêt d'urgence", "Consigner les observations"],
    "convoyeur": ["Contrôler la tension des courroies", "Vérifier l'alignement et les rouleaux", "Nettoyer les capteurs"],
    "four": ["Comparer les sondes à une référence", "Relever les écarts", "Ajuster ou remplacer les sondes hors tolérance"],
    "chariot": ["Contrôler l'état des fourches", "Vérifier le niveau et les connexions de la batterie", "Tester les freins et l'avertisseur"],
    "froid": ["Contrôler les pressions du circuit", "Rechercher des fuites de fluide", "Nettoyer le condenseur"],
}

# (code, nom, catégorie, site, criticité, état, parent, mise en service : années)
EQUIPMENTS = [
    ("PRS-01", "Presse hydraulique 200 t", "Presse", 0, 3, "operational", None, 9),
    ("PRS-01-GH", "Groupe hydraulique de la presse 200 t", "Presse", 0, 3, "operational", "PRS-01", 9),
    ("PRS-01-AUT", "Automate de la presse 200 t", "Presse", 0, 2, "operational", "PRS-01", 4),
    ("PRS-02", "Presse hydraulique 80 t", "Presse", 0, 2, "degraded", None, 14),
    ("CMP-01", "Compresseur d'air à vis", "Utilités", 0, 3, "operational", None, 6),
    ("CNV-01", "Convoyeur d'entrée", "Manutention", 0, 2, "operational", None, 7),
    ("CNV-02", "Convoyeur de sortie", "Manutention", 0, 2, "down", None, 7),
    ("TOUR-01", "Tour à commande numérique", "Usinage", 0, 2, "operational", None, 5),
    ("FRS-01", "Fraiseuse 5 axes", "Usinage", 0, 2, "operational", None, 3),
    ("FOUR-01", "Four de traitement thermique", "Process", 0, 3, "operational", None, 11),
    ("PMP-01", "Pompe du circuit de refroidissement", "Utilités", 0, 2, "operational", None, 8),
    ("GF-01", "Groupe froid", "Utilités", 0, 2, "operational", None, 6),
    ("PNT-01", "Pont roulant 10 t", "Levage", 0, 3, "operational", None, 12),
    ("CHR-01", "Chariot élévateur électrique", "Manutention", 1, 2, "operational", None, 3),
    ("CHR-02", "Chariot élévateur thermique", "Manutention", 1, 2, "operational", None, 8),
    ("ROB-01", "Robot de palettisation", "Logistique", 1, 2, "operational", None, 2),
]

# (équipement, panne, intervention, pièce)
FAILURES = [
    ("PRS-01", "Fuite d'huile sur le groupe hydraulique", "Remplacement d'un flexible et appoint d'huile.", ("Flexible hydraulique 3/8", 1)),
    ("PRS-01", "Défaut de pression hydraulique", "Réglage du limiteur de pression et remplacement du filtre.", ("Filtre hydraulique", 1)),
    ("PRS-02", "Vérin qui avance par à-coups", "Purge du circuit et remplacement du joint de tige.", ("Joint de tige Ø60", 1)),
    ("PRS-02", "Fuite d'huile sur le vérin", "Remplacement du joint et nettoyage.", ("Joint de vérin Ø80", 1)),
    ("CMP-01", "Surchauffe du compresseur", "Nettoyage du radiateur et remplacement du thermostat.", ("Thermostat", 1)),
    ("CMP-01", "Fuite d'air au raccord de sortie", "Remplacement du raccord rapide.", ("Raccord rapide 1/2", 2)),
    ("CNV-01", "Courroie qui patine", "Retension puis remplacement de la courroie.", ("Courroie plate", 1)),
    ("CNV-01", "Capteur de fin de course défaillant", "Remplacement du capteur inductif.", ("Capteur inductif M18", 1)),
    ("CNV-02", "Rouleau bloqué", "Remplacement de deux roulements.", ("Roulement 6204", 2)),
    ("CNV-02", "Moteur qui disjoncte", "Remplacement du relais thermique et contrôle d'isolement.", ("Relais thermique", 1)),
    ("TOUR-01", "Défaut de refroidissement de la broche", "Nettoyage du filtre d'arrosage, essai validé.", None),
    ("FRS-01", "Arrêt d'urgence intempestif", "Resserrage d'un connecteur sur la chaîne de sécurité.", None),
    ("FOUR-01", "Écart de température en zone 2", "Remplacement de la sonde de température.", ("Sonde PT100", 1)),
    ("PMP-01", "Bruit anormal de la pompe", "Remplacement de la garniture mécanique.", ("Garniture mécanique", 1)),
    ("GF-01", "Alarme basse pression", "Recherche de fuite et réglage du détendeur.", None),
    ("PNT-01", "Télécommande hors service", "Remplacement de la pile et de l'antenne.", ("Pile 9 V", 2)),
    ("CHR-01", "Batterie qui ne tient pas la charge", "Remplacement d'un élément de batterie.", ("Élément de batterie", 1)),
    ("CHR-02", "Fuite de liquide de frein", "Remplacement du flexible de frein.", ("Flexible de frein", 1)),
    ("ROB-01", "Erreur de préhension de la pince", "Réglage du capteur de pression et remplacement d'une ventouse.", ("Ventouse Ø40", 2)),
]
# pannes plus fréquentes sur les machines fragiles : donne des indicateurs différenciés (MTBF, MTTR)
FAILURE_WEIGHTS = [2, 2, 3, 3, 3, 2, 2, 1, 3, 3, 1, 1, 1, 1, 1, 1, 1, 1, 2]


def _seed(conn, org, admin_id) -> None:
    rng = random.Random(42)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    today = now.date()

    def ago(days: float, hour: int = 14) -> dt.datetime:
        return (now - dt.timedelta(days=days)).replace(hour=hour, minute=rng.randint(0, 59), second=0)

    conn.execute("UPDATE organizations SET trial_ends_at = now() + interval '3650 days' WHERE id = %s", (org,))

    # ---- équipe ----
    def user(email, name, role):
        return conn.execute(
            "INSERT INTO users (organization_id, email, password_hash, full_name, role) VALUES (%s,%s,%s,%s,%s) RETURNING id",
            (org, email, hash_password(secrets.token_urlsafe(24)), name, role)).fetchone()["id"]

    julien = user(PROFILES["technician"], "Julien Bernard", "technician")
    sofia = user(f"sofia.lambert@{DEMO_DOMAIN}", "Sofia Lambert", "technician")
    marc = user(PROFILES["requester"], "Marc Dupuis", "requester")
    techs = [julien, sofia]

    hab = {}
    for code, label in [("ELEC", "Habilitation électrique BR / B2V"), ("CACES", "CACES R489 (chariots élévateurs)"),
                        ("HAUT", "Travail en hauteur"), ("HYD", "Intervention sur circuits hydrauliques")]:
        hab[code] = conn.execute("INSERT INTO habilitations (organization_id, code, label) VALUES (%s,%s,%s) RETURNING id",
                                 (org, code, label)).fetchone()["id"]
    for uid, code, days in [(julien, "ELEC", 300), (julien, "HYD", None), (julien, "HAUT", 20),
                            (sofia, "ELEC", -15), (sofia, "CACES", 400), (sofia, "HYD", 200)]:  # une habilitation expirée
        conn.execute("INSERT INTO user_habilitations (organization_id, user_id, habilitation_id, expires_on) VALUES (%s,%s,%s,%s)",
                     (org, uid, hab[code], today + dt.timedelta(days=days) if days is not None else None))

    # ---- sites et équipements ----
    sites = [conn.execute("INSERT INTO sites (organization_id, name, address) VALUES (%s,%s,%s) RETURNING id", (org, n, a)).fetchone()["id"]
             for n, a in [("Usine : atelier principal", "Zone industrielle Nord"), ("Entrepôt logistique", "Rue de l'Expédition")]]
    eq = {}
    for code, name, cat, site, crit, status, parent, years in EQUIPMENTS:
        eq[code] = conn.execute(
            """INSERT INTO equipments (organization_id, site_id, parent_id, name, code, category, status, criticality, commissioned_on)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (org, sites[site], eq[parent] if parent else None, name, code, cat, status, crit,
             today - dt.timedelta(days=365 * years))).fetchone()["id"]

    # ---- compteur d'heures du compresseur ----
    hours = 7500
    for week in range(12, -1, -1):
        hours += rng.randint(42, 55)
        conn.execute("INSERT INTO meter_readings (organization_id, equipment_id, value, unit, read_at, read_by) VALUES (%s,%s,%s,'h',%s,%s)",
                     (org, eq["CMP-01"], hours, ago(week * 7, 8), julien))
    last_hours = hours

    # ---- plans préventifs : (clé, équipement, titre, déclencheur, intervalle, prochaine échéance (jours), dernière réalisation (jours), checklist, technicien, habilitation, minutes)
    PLANS = [
        ("P1", "PRS-01", "Contrôle de l'huile et de la température", "calendar", 30, 4, 26, "huile", julien, "HYD", 45),
        ("P2", "PRS-01", "Graissage des guides et colonnes", "calendar", 14, -2, 16, "graissage", julien, None, 30),
        ("P3", "CMP-01", "Vidange et filtre à air (toutes les 2 000 h)", "meter", 2000, None, None, "compresseur", julien, None, 90),
        ("P4", "CMP-01", "Remplacement du séparateur d'huile (toutes les 4 000 h)", "meter", 4000, None, None, "separateur", julien, None, 120),
        ("P5", "PNT-01", "Vérification périodique du pont roulant", "calendar", 180, 25, 155, "pont", julien, "ELEC", 120),
        ("P6", "CNV-01", "Contrôle des courroies et des rouleaux", "calendar", 30, 9, 21, "convoyeur", sofia, None, 40),
        ("P7", "FOUR-01", "Étalonnage des sondes de température", "calendar", 90, 40, 50, "four", julien, None, 90),
        ("P8", "CHR-01", "Contrôle de la batterie et des fourches", "calendar", 30, 0, 30, "chariot", sofia, "CACES", 30),
        ("P9", "GF-01", "Contrôle du fluide frigorigène et recherche de fuites", "calendar", 90, 60, 30, "froid", sofia, None, 60),
    ]
    plan = {}
    for key, code, title, trig, interval, due_in, done_ago, cl, tech, hab_code, minutes in PLANS:
        meter = trig == "meter"
        last_meter = {"P3": 6500, "P4": 4000}.get(key)
        plan[key] = conn.execute(
            """INSERT INTO preventive_plans (organization_id, equipment_id, title, description, trigger_type, interval_days,
                   meter_interval, meter_unit, next_due_date, last_done_at, last_done_meter, assigned_to,
                   required_habilitation_id, estimated_minutes, checklist)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (org, eq[code], title, "Plan de démonstration.", trig, None if meter else interval, interval if meter else None,
             "h" if meter else None, None if meter else today + dt.timedelta(days=due_in),
             ago(done_ago) if done_ago else None, last_meter, tech, hab[hab_code] if hab_code else None, minutes,
             Jsonb(CHECKLISTS[cl]))).fetchone()["id"]
    plan_cl = {p[0]: CHECKLISTS[p[7]] for p in PLANS}

    # ---- ordres de travail : on les prépare tous, puis on les insère du plus ancien au plus récent (numérotation) ----
    wos: list[dict] = []

    def wo(**f):
        base = dict(kind="corrective", status="closed", priority="normal", plan=None, assigned=None, creator=admin_id,
                    hab=None, scheduled=None, due=None, started=None, closed=None, downtime=None, failure=False,
                    comment=None, checklist=[], done_cl=False, time_min=None, part=None, desc=None, key=None)
        base.update(f)
        wos.append(base)

    # pannes terminées sur ~90 jours
    days_used = sorted(rng.sample(range(3, 88), 22), reverse=True)
    for d in days_used:
        code, title, fix, part = rng.choices(FAILURES, weights=FAILURE_WEIGHTS)[0]
        crit = next(e[4] for e in EQUIPMENTS if e[0] == code)
        down = rng.randint(30, 420)
        closed = ago(d)
        tech = rng.choice(techs)
        wo(title=title, desc=f"Signalé en cours de production. {fix}", equip=code, assigned=tech, failure=True,
           priority="high" if crit == 3 and rng.random() < 0.6 else "normal", downtime=down,
           closed=closed, started=closed - dt.timedelta(minutes=min(down, rng.randint(40, 240))),
           created=closed - dt.timedelta(minutes=down + rng.randint(10, 120)), comment=fix,
           time_min=min(down, rng.randint(30, 200)), part=part, due=closed.date())

    # préventifs terminés : (plan, échéance il y a X jours, retard en jours)
    for key, due_ago, late in [("P1", 56, 0), ("P1", 26, 0), ("P2", 58, 0), ("P2", 44, 0), ("P2", 30, 1), ("P2", 16, 0),
                               ("P6", 51, 0), ("P6", 22, 1), ("P7", 50, 0), ("P8", 61, 0), ("P8", 31, 1), ("P9", 30, 0)]:
        p = next(x for x in PLANS if x[0] == key)
        closed = ago(due_ago - late)
        wo(title=p[2], kind="preventive", equip=p[1], plan=key, assigned=p[8], due=(now - dt.timedelta(days=due_ago)).date(),
           scheduled=(now - dt.timedelta(days=due_ago)).date(), closed=closed, started=closed - dt.timedelta(minutes=p[10]),
           created=closed - dt.timedelta(days=7), checklist=plan_cl[key], done_cl=True, time_min=p[10],
           comment="Contrôle effectué, rien à signaler.")

    # ordres en cours ou à faire
    def future(days):
        return today + dt.timedelta(days=days)

    wo(key="en_cours", title="Convoyeur de sortie : moteur en surchauffe", desc="Le moteur s'arrête après quelques minutes. "
       "Le convoyeur de sortie est à l'arrêt.", equip="CNV-02", status="in_progress", priority="critical", assigned=julien,
       started=now - dt.timedelta(hours=2), created=now - dt.timedelta(hours=5), due=today, time_min=45)
    wo(title="Fuite d'huile sur le vérin de la presse 80 t", desc="Fuite constatée au niveau de la tige. Joint à remplacer.",
       equip="PRS-02", status="waiting_part", priority="high", assigned=sofia, hab="HYD", started=now - dt.timedelta(days=2),
       created=now - dt.timedelta(days=3), due=future(1), part=("Kit joints de vérin Ø80 (commande en cours)", 1), failure=True)
    wo(title="Frein de stationnement à régler", desc="Le chariot recule légèrement sur la rampe.", equip="CHR-02", status="open",
       priority="normal", created=now - dt.timedelta(days=6), due=future(-3))
    wo(title="Vibrations anormales à haute vitesse", desc="Vibrations au-delà de 6 000 tr/min.", equip="TOUR-01", status="open", priority="normal",
       assigned=julien, created=now - dt.timedelta(days=2), due=future(2))
    wo(title="Erreur de préhension intermittente", desc="Une palette sur dix est mal saisie.", equip="ROB-01", status="open", priority="high",
       created=now - dt.timedelta(days=1), due=future(1))
    wo(title="Éclairage de l'allée 3 défaillant", desc="Trois luminaires éteints.", equip="CHR-01", status="open", priority="low",
       created=now - dt.timedelta(days=4), due=future(10))
    for key in ["P2", "P8", "P1", "P4"]:
        p = next(x for x in PLANS if x[0] == key)
        due = future(-2) if key == "P2" else future(p[5]) if p[5] is not None else today
        wo(title=p[2], kind="preventive", equip=p[1], plan=key, status="open", assigned=p[8], hab=p[9], due=due, scheduled=due,
           created=now - dt.timedelta(days=3), checklist=plan_cl[key])

    wos.sort(key=lambda w: w.get("created") or w["closed"] or now)
    wo_id = {}
    for w in wos:
        created = w.get("created") or (w["closed"] - dt.timedelta(hours=3) if w["closed"] else now)
        wid = conn.execute(
            """INSERT INTO work_orders (organization_id, title, description, kind, status, priority, equipment_id, plan_id,
                   assigned_to, created_by, required_habilitation_id, scheduled_for, due_date, started_at, closed_at,
                   downtime_minutes, is_failure, closing_comment, created_at)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (org, w["title"], w["desc"], w["kind"], w["status"], w["priority"], eq[w["equip"]], plan[w["plan"]] if w["plan"] else None,
             w["assigned"], w["creator"], hab[w["hab"]] if w["hab"] else None, w["scheduled"], w["due"], w["started"], w["closed"],
             w["downtime"], w["failure"], w["comment"], created)).fetchone()["id"]
        if w["key"]:
            wo_id[w["key"]] = wid
        for pos, label in enumerate(w["checklist"]):
            conn.execute(
                "INSERT INTO work_order_checklist_items (organization_id, work_order_id, position, label, is_done, done_at, done_by) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s)", (org, wid, pos, label, w["done_cl"], w["closed"] if w["done_cl"] else None,
                                                   w["assigned"] if w["done_cl"] else None))
        if w["time_min"] and w["assigned"]:
            conn.execute("INSERT INTO work_order_time_entries (organization_id, work_order_id, user_id, minutes, logged_at) VALUES (%s,%s,%s,%s,%s)",
                         (org, wid, w["assigned"], w["time_min"], w["closed"] or now - dt.timedelta(minutes=30)))
        if w["part"]:
            conn.execute("INSERT INTO work_order_parts (organization_id, work_order_id, label, quantity) VALUES (%s,%s,%s,%s)",
                         (org, wid, w["part"][0], w["part"][1]))

    # ---- demandes d'intervention (dont une déjà transformée en ordre de travail) ----
    def request(equip, name, contact, text, priority, status, hours_ago, user_id=None, **extra):
        conn.execute(
            """INSERT INTO intervention_requests (organization_id, equipment_id, requester_user_id, requester_name, requester_contact,
                   description, priority, status, work_order_id, reviewed_by, reviewed_at, reject_reason, created_at)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (org, eq[equip], user_id, name, contact, text, priority, status, extra.get("wo"),
             admin_id if status != "new" else None, now - dt.timedelta(hours=hours_ago - 1) if status != "new" else None,
             extra.get("reason"), now - dt.timedelta(hours=hours_ago)))

    request("CNV-02", "Marc Dupuis", None, "Le convoyeur de sortie s'arrête tout seul depuis ce matin.", "critical", "accepted", 6,
            marc, wo=wo_id["en_cours"])
    request("PRS-01", "Opérateur ligne 1", "poste 214", "Bruit de claquement quand la presse descend.", "high", "new", 3)
    request("CMP-01", "Équipe de nuit", None, "Le compresseur chauffe plus que d'habitude.", "normal", "new", 9)
    request("FRS-01", "Marc Dupuis", None, "La porte de protection se verrouille mal.", "normal", "new", 20, marc)
    request("GF-01", "Magasinier", "magasin", "Température de la chambre froide un peu haute.", "normal", "new", 30)
    request("TOUR-01", "Marc Dupuis", None, "Rayure sur le capot de la machine.", "low", "rejected", 70, marc,
            reason="Défaut esthétique sans effet sur la production : pas d'intervention de maintenance.")


# ---------------------------------------------------------------- remise à zéro à la main


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    open_pool()
    try:
        ensure_fresh(force=True)
        print("Entreprise de démonstration recréée.")
    finally:
        close_pool()
