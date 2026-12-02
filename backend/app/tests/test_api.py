"""Tests d'intégration. Nécessitent la base du docker-compose :
    docker compose exec backend pip install pytest httpx
    docker compose exec backend pytest -q app/tests
"""
from datetime import date, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.main import app

PWD = "motdepasse-long"


@pytest.fixture(scope="module")
def c():
    with TestClient(app) as client:
        yield client


def h(token):
    return {"Authorization": f"Bearer {token}"}


def email(tag):
    return f"{tag}-{uuid4().hex[:8]}@test.fr"


def register(c, org="Acme"):
    em = email("admin")
    r = c.post("/auth/register", json={"organization_name": org, "full_name": "Ada Admin", "email": em, "password": PWD})
    assert r.status_code == 201, r.text
    return h(r.json()["access_token"]), em


def make_user(c, admin, role, name):
    em = email(role)
    r = c.post("/users", headers=admin, json={"email": em, "full_name": name, "role": role, "password": PWD})
    assert r.status_code == 201, r.text
    tok = c.post("/auth/login", json={"email": em, "password": PWD}).json()["access_token"]
    return r.json()["id"], h(tok)


def test_full_flow(c):
    admin, _ = register(c)
    tech_id, tech = make_user(c, admin, "technician", "Tom Tech")
    tech2_id, tech2 = make_user(c, admin, "technician", "Tina Tech")
    req_id, requester = make_user(c, admin, "requester", "Rita Op")

    site = c.post("/sites", headers=admin, json={"name": "Usine 1"}).json()
    eq = c.post("/equipments", headers=admin, json={"name": "Presse 1", "code": "P1", "site_id": site["id"]}).json()
    elec = c.post("/habilitations", headers=admin, json={"code": "elec", "label": "Habilitation électrique"}).json()
    assert elec["code"] == "ELEC"

    # --- rôles ---
    assert c.post("/sites", headers=tech, json={"name": "x"}).status_code == 403
    assert c.get("/work-orders", headers=requester).status_code == 403

    # --- demandes ---
    r1 = c.post("/requests", headers=requester, json={"equipment_id": eq["id"], "description": "Bruit anormal"})
    assert r1.status_code == 201 and r1.json()["requester_name"] == "Rita Op"
    pub = c.post(f"/public/qr/{eq['qr_token']}/requests", json={"requester_name": "Op Anonyme", "description": "Fuite d'huile"})
    assert pub.status_code == 201
    assert len(c.get("/requests", headers=requester).json()) == 1           # le demandeur ne voit que les siennes
    assert len(c.get("/requests", headers=admin).json()) == 2
    assert c.post(f"/requests/{r1.json()['id']}/accept", headers=requester, json={}).status_code == 403

    # --- habilitation requise : refus puis acceptation ---
    body = {"assigned_to": tech_id, "required_habilitation_id": elec["id"], "due_date": str(date.today() + timedelta(days=2))}
    assert c.post(f"/requests/{r1.json()['id']}/accept", headers=admin, json=body).status_code == 409
    g = c.put(f"/users/{tech_id}/habilitations/{elec['id']}", headers=admin, json={"expires_on": str(date.today() + timedelta(days=30))})
    assert g.status_code == 200 and g.json()["habilitations"][0]["code"] == "ELEC"
    acc = c.post(f"/requests/{r1.json()['id']}/accept", headers=admin, json=body)
    assert acc.status_code == 200, acc.text
    wo_id = acc.json()["work_order_id"]
    assert c.post(f"/requests/{r1.json()['id']}/accept", headers=admin, json={}).status_code == 409
    assert c.get(f"/requests/{r1.json()['id']}", headers=admin).json()["status"] == "accepted"

    # --- cycle de vie de l'OT par le technicien assigné ---
    assert c.post(f"/work-orders/{wo_id}/status", headers=tech2, json={"status": "in_progress"}).status_code == 403
    assert c.post(f"/work-orders/{wo_id}/status", headers=tech, json={"status": "closed"}).status_code == 409  # pas démarré
    assert c.post(f"/work-orders/{wo_id}/status", headers=tech, json={"status": "in_progress"}).json()["started_at"]
    assert c.post(f"/work-orders/{wo_id}/time", headers=tech, json={"minutes": 45}).status_code == 201
    assert c.post(f"/work-orders/{wo_id}/parts", headers=tech, json={"label": "Courroie A42", "quantity": 1}).status_code == 201
    done = c.post(f"/work-orders/{wo_id}/status", headers=tech,
                  json={"status": "closed", "downtime_minutes": 90, "closing_comment": "Courroie remplacée"})
    assert done.status_code == 200
    d = done.json()
    assert d["status"] == "closed" and d["closed_at"] and d["total_minutes"] == 45 and len(d["parts"]) == 1
    assert c.post(f"/work-orders/{wo_id}/time", headers=tech, json={"minutes": 5}).status_code == 409  # clôturé
    assert c.post(f"/work-orders/{wo_id}/status", headers=tech, json={"status": "open"}).status_code == 403  # réouverture = admin
    assert c.post(f"/work-orders/{wo_id}/status", headers=admin, json={"status": "open"}).status_code == 200

    # --- rejet ---
    rj = c.post(f"/requests/{pub.json()['id']}/reject", headers=admin, json={"reason": "Doublon"})
    assert rj.status_code == 200 and rj.json()["status"] == "rejected"

    # --- OT non assigné : prise en charge + habilitation ---
    w2 = c.post("/work-orders", headers=admin, json={
        "title": "Remplacer variateur", "equipment_id": eq["id"], "priority": "high",
        "required_habilitation_id": elec["id"], "checklist": ["Consigner", "Remplacer", "Tester"]})
    assert w2.status_code == 201 and w2.json()["is_failure"] is True and len(w2.json()["checklist"]) == 3
    w2id = w2.json()["id"]
    assert c.post(f"/work-orders/{w2id}/status", headers=tech2, json={"status": "in_progress"}).status_code == 409  # pas d'habilitation
    started = c.post(f"/work-orders/{w2id}/status", headers=tech, json={"status": "in_progress"})
    assert started.status_code == 200 and started.json()["assigned_to"] == tech_id                       # auto-assignation
    item = started.json()["checklist"][0]["id"]
    assert c.patch(f"/work-orders/{w2id}/checklist/{item}", headers=tech, json={"is_done": True}).json()["checklist"][0]["is_done"]

    # --- habilitation expirée ---
    c.put(f"/users/{tech_id}/habilitations/{elec['id']}", headers=admin, json={"expires_on": str(date.today() - timedelta(days=1))})
    w3 = c.post("/work-orders", headers=admin, json={"title": "Autre", "required_habilitation_id": elec["id"]}).json()
    assert c.post(f"/work-orders/{w3['id']}/status", headers=tech, json={"status": "in_progress"}).status_code == 409

    # --- listes & filtres ---
    assert {w["number"] for w in c.get("/work-orders", headers=admin).json()} == {1, 2, 3}
    assert len(c.get("/work-orders?mine=true", headers=tech).json()) == 2
    late = c.post("/work-orders", headers=admin, json={"title": "En retard", "due_date": str(date.today() - timedelta(days=3))}).json()
    assert [w["id"] for w in c.get("/work-orders?overdue=true", headers=admin).json()] == [late["id"]]

    # --- sécurité des comptes ---
    me_id = c.get("/auth/me", headers=admin).json()["id"]
    assert c.patch(f"/users/{me_id}", headers=admin, json={"is_active": False}).status_code == 409
    assert c.patch(f"/users/{tech_id}", headers=admin, json={"is_active": False}).status_code == 200
    assert c.get("/work-orders", headers=tech).status_code == 401           # jeton encore valide, compte désactivé


def test_tenant_isolation(c):
    a, _ = register(c, "Alpha")
    b, _ = register(c, "Beta")
    site = c.post("/sites", headers=a, json={"name": "S"}).json()
    eq = c.post("/equipments", headers=a, json={"name": "M", "site_id": site["id"]}).json()
    tech_id, _ = make_user(c, a, "technician", "Tech Alpha")
    wo = c.post("/work-orders", headers=a, json={"title": "OT A", "equipment_id": eq["id"]}).json()

    assert c.get("/work-orders", headers=b).json() == []
    assert c.get(f"/work-orders/{wo['id']}", headers=b).status_code == 404
    assert c.patch(f"/work-orders/{wo['id']}", headers=b, json={"title": "pwn"}).status_code == 404
    assert c.post("/work-orders", headers=b, json={"title": "x", "equipment_id": eq["id"]}).status_code == 422
    assert c.post("/work-orders", headers=b, json={"title": "x", "assigned_to": tech_id}).status_code == 422
    assert c.post("/requests", headers=b, json={"equipment_id": eq["id"], "description": "intrus"}).status_code == 422
    assert c.get("/users", headers=b).json()[0]["full_name"] == "Ada Admin"
    assert len(c.get("/users", headers=b).json()) == 1


def test_preventive_dashboard_planning(c):
    admin, _ = register(c, "Prev")
    tech_id, tech = make_user(c, admin, "technician", "Tom Tech")
    eq = c.post("/equipments", headers=admin, json={"name": "Presse", "code": "PR1"}).json()

    # plan calendaire : échéance par défaut = aujourd'hui + périodicité
    p = c.post("/preventive-plans", headers=admin, json={
        "equipment_id": eq["id"], "title": "Graissage", "trigger_type": "calendar", "interval_days": 30,
        "assigned_to": tech_id, "checklist": ["Graisser", "Nettoyer"]})
    assert p.status_code == 201, p.text
    assert p.json()["next_due_date"] == str(date.today() + timedelta(days=30))
    assert c.post("/preventive-plans", headers=admin, json={"equipment_id": eq["id"], "title": "x", "trigger_type": "calendar"}).status_code == 422
    assert c.post("/preventive-plans", headers=tech, json={"equipment_id": eq["id"], "title": "x", "trigger_type": "calendar", "interval_days": 5}).status_code == 403

    # rien à générer tant que l'échéance n'est pas atteinte, sauf avec un délai d'anticipation
    assert c.post("/preventive-plans/generate", headers=admin).json() == {"created": 0}
    assert c.post("/preventive-plans/generate?lead_days=30", headers=admin).json() == {"created": 1}
    assert c.post("/preventive-plans/generate?lead_days=30", headers=admin).json() == {"created": 0}  # un seul OT ouvert par plan
    wos = c.get("/work-orders?kind=preventive", headers=admin).json()
    assert len(wos) == 1 and wos[0]["assigned_to"] == tech_id and wos[0]["is_failure"] is False

    # plan sur compteur
    m = c.post("/preventive-plans", headers=admin, json={
        "equipment_id": eq["id"], "title": "Vidange", "trigger_type": "meter", "meter_interval": 500, "meter_unit": "h"})
    assert m.status_code == 201 and m.json()["next_due_date"] is None
    assert c.post(f"/equipments/{eq['id']}/meter-readings", headers=tech, json={"value": 300, "unit": "h"}).status_code == 201
    assert c.post("/preventive-plans/generate", headers=admin).json() == {"created": 0}
    c.post(f"/equipments/{eq['id']}/meter-readings", headers=tech, json={"value": 520, "unit": "h"})
    assert c.post("/preventive-plans/generate", headers=admin).json() == {"created": 1}
    assert len(c.get(f"/equipments/{eq['id']}/meter-readings", headers=tech).json()) == 2
    plans = c.get("/preventive-plans", headers=admin).json()
    assert {x["title"]: x["current_meter"] for x in plans}["Vidange"] == 520

    # désactivation
    pid = p.json()["id"]
    assert c.patch(f"/preventive-plans/{pid}", headers=admin, json={"is_active": False}).json()["is_active"] is False
    assert any(t["is_global"] for t in c.get("/plan-templates", headers=admin).json())

    # panne + tableau de bord
    f = c.post("/work-orders", headers=admin, json={"title": "Panne", "equipment_id": eq["id"], "assigned_to": tech_id}).json()
    c.post(f"/work-orders/{f['id']}/status", headers=tech, json={"status": "in_progress"})
    c.post(f"/work-orders/{f['id']}/status", headers=tech, json={"status": "closed", "downtime_minutes": 120})
    d = c.get("/dashboard?days=30", headers=admin).json()
    assert d["failures"] == 1 and d["mttr_hours"] == 2.0 and d["mtbf_hours"] == 718.0
    assert d["worst_equipments"][0]["equipment_name"] == "Presse"
    assert d["open_orders"] == 2 and "open" in d["by_status"]
    assert c.get("/dashboard", headers=tech).status_code == 403

    # filtre de dates pour le planning
    today = date.today()
    c.post("/work-orders", headers=admin, json={"title": "Demain", "due_date": str(today + timedelta(days=1))})
    got = c.get(f"/work-orders?date_from={today + timedelta(days=1)}&date_to={today + timedelta(days=1)}", headers=admin).json()
    assert [w["title"] for w in got] == ["Demain"]


def test_deletions(c):
    admin, _ = register(c, "Suppr")
    tech_id, tech = make_user(c, admin, "technician", "Tom Tech")
    tina_id, tina = make_user(c, admin, "technician", "Tina Tech")

    # --- site : refusé s'il contient une machine, puis accepté une fois vide ---
    site = c.post("/sites", headers=admin, json={"name": "Atelier"}).json()
    eq = c.post("/equipments", headers=admin, json={"name": "Presse", "code": "PR", "site_id": site["id"]}).json()
    assert c.delete(f"/sites/{site['id']}", headers=tech).status_code == 403
    r = c.delete(f"/sites/{site['id']}", headers=admin)
    assert r.status_code == 409 and "1 équipement" in r.json()["detail"]
    c.patch(f"/equipments/{eq['id']}", headers=admin, json={"site_id": None})
    assert c.delete(f"/sites/{site['id']}", headers=admin).status_code == 204
    assert c.delete(f"/sites/{site['id']}", headers=admin).status_code == 404

    # --- ordre : suppression d'un ordre ouvert ; la demande d'origine redevient « à traiter » ---
    rq = c.post("/requests", headers=admin, json={"equipment_id": eq["id"], "description": "Fuite d'huile"}).json()
    acc = c.post(f"/requests/{rq['id']}/accept", headers=admin, json={}).json()
    wo_id = acc["work_order_id"]
    r = c.delete(f"/requests/{rq['id']}", headers=admin)
    assert r.status_code == 409  # acceptée : liée à l'ordre
    assert c.delete(f"/work-orders/{wo_id}", headers=tech).status_code == 403
    assert c.delete(f"/work-orders/{wo_id}", headers=admin).status_code == 204
    assert c.get(f"/requests/{rq['id']}", headers=admin).json()["status"] == "new"
    assert c.get(f"/work-orders/{wo_id}", headers=admin).status_code == 404
    assert c.delete(f"/requests/{rq['id']}", headers=admin).status_code == 204  # non traitée : supprimable

    # --- ordre en cours / avec temps / clôturé : refus ; annulé sans temps : ok ---
    wo = c.post("/work-orders", headers=admin, json={"title": "Réparer", "equipment_id": eq["id"], "assigned_to": tech_id,
                                                      "checklist": ["A", "B"]}).json()
    wid = wo["id"]
    c.post(f"/work-orders/{wid}/status", headers=tech, json={"status": "in_progress"})
    assert c.delete(f"/work-orders/{wid}", headers=admin).status_code == 409  # en cours

    # checklist : le technicien assigné retire un point ; un autre technicien n'a pas le droit
    items = c.get(f"/work-orders/{wid}", headers=admin).json()["checklist"]
    assert c.delete(f"/work-orders/{wid}/checklist/{items[0]['id']}", headers=tina).status_code == 403
    d = c.delete(f"/work-orders/{wid}/checklist/{items[0]['id']}", headers=tech)
    assert d.status_code == 200 and len(d.json()["checklist"]) == 1
    assert c.delete(f"/work-orders/{wid}/checklist/{items[0]['id']}", headers=tech).status_code == 404

    # temps : on retire le sien, mais pas celui d'un autre
    c.post(f"/work-orders/{wid}/time", headers=tech, json={"minutes": 30})
    c.post(f"/work-orders/{wid}/time", headers=admin, json={"minutes": 10})
    te = c.get(f"/work-orders/{wid}", headers=admin).json()["time_entries"]
    mine = next(t for t in te if t["user_id"] == tech_id); other = next(t for t in te if t["user_id"] != tech_id)
    assert c.delete(f"/work-orders/{wid}/time/{other['id']}", headers=tech).status_code == 403
    d = c.delete(f"/work-orders/{wid}/time/{mine['id']}", headers=tech)
    assert d.status_code == 200 and d.json()["total_minutes"] == 10

    c.post(f"/work-orders/{wid}/status", headers=admin, json={"status": "cancelled"})
    r = c.delete(f"/work-orders/{wid}", headers=admin)
    assert r.status_code == 409 and "temps" in r.json()["detail"]  # du temps reste saisi
    done = c.post("/work-orders", headers=admin, json={"title": "Fini", "equipment_id": eq["id"], "assigned_to": tech_id}).json()
    c.post(f"/work-orders/{done['id']}/status", headers=tech, json={"status": "in_progress"})
    c.post(f"/work-orders/{done['id']}/status", headers=tech, json={"status": "closed", "downtime_minutes": 20})
    assert c.delete(f"/work-orders/{done['id']}", headers=admin).status_code == 409  # clôturé = historique

    # --- équipement : refusé s'il a un historique ; accepté sinon (plans et relevés partent avec) ---
    r = c.delete(f"/equipments/{eq['id']}", headers=admin)
    assert r.status_code == 409 and "historique" in r.json()["detail"]
    spare = c.post("/equipments", headers=admin, json={"name": "Convoyeur", "code": "CV"}).json()
    child = c.post("/equipments", headers=admin, json={"name": "Moteur", "code": "CV-M", "parent_id": spare["id"]}).json()
    assert c.delete(f"/equipments/{spare['id']}", headers=admin).status_code == 409  # a un sous-équipement
    plan = c.post("/preventive-plans", headers=admin, json={"equipment_id": child["id"], "title": "Graisser",
                                                             "trigger_type": "calendar", "interval_days": 30}).json()
    c.post(f"/equipments/{child['id']}/meter-readings", headers=admin, json={"value": 10, "unit": "h"})
    assert c.delete(f"/equipments/{child['id']}", headers=tech).status_code == 403
    assert c.delete(f"/equipments/{child['id']}", headers=admin).status_code == 204
    assert c.get("/preventive-plans", headers=admin).json() == []  # le plan a disparu avec la machine
    assert c.delete(f"/equipments/{spare['id']}", headers=admin).status_code == 204

    # --- plan : suppression, les ordres générés restent ---
    eq2 = c.post("/equipments", headers=admin, json={"name": "Four", "code": "FO"}).json()
    p2 = c.post("/preventive-plans", headers=admin, json={"equipment_id": eq2["id"], "title": "Contrôle",
                                                           "trigger_type": "calendar", "interval_days": 7}).json()
    c.post("/preventive-plans/generate?lead_days=30", headers=admin)
    n_before = len(c.get("/work-orders?kind=preventive", headers=admin).json())
    assert c.delete(f"/preventive-plans/{p2['id']}", headers=tech).status_code == 403
    assert c.delete(f"/preventive-plans/{p2['id']}", headers=admin).status_code == 204
    assert c.delete(f"/preventive-plans/{p2['id']}", headers=admin).status_code == 404
    assert len(c.get("/work-orders?kind=preventive", headers=admin).json()) == n_before

    # --- habilitation : refusée si exigée, retirée aux personnes sinon ---
    used = c.post("/habilitations", headers=admin, json={"code": "habi1", "label": "Utilisée"}).json()
    free = c.post("/habilitations", headers=admin, json={"code": "habi2", "label": "Libre"}).json()
    c.put(f"/users/{tech_id}/habilitations/{free['id']}", headers=admin, json={})
    c.post("/work-orders", headers=admin, json={"title": "Habilité", "required_habilitation_id": used["id"]})
    r = c.delete(f"/habilitations/{used['id']}", headers=admin)
    assert r.status_code == 409 and "1 ordre" in r.json()["detail"]
    assert c.delete(f"/habilitations/{free['id']}", headers=tech).status_code == 403
    assert c.delete(f"/habilitations/{free['id']}", headers=admin).status_code == 204
    me = next(u for u in c.get("/users", headers=admin).json() if u["id"] == tech_id)
    assert me["habilitations"] == []

    # --- isolation entre organisations ---
    other, _ = register(c, "Autre société")
    assert c.delete(f"/equipments/{eq2['id']}", headers=other).status_code == 404
    assert c.get(f"/equipments/{eq2['id']}", headers=admin).status_code == 200


def test_rate_limit_and_production_checks(c):
    from app import config
    from app.ratelimit import limiter

    limiter.reset(); limiter.enabled = True
    try:
        # connexion : 10 essais par adresse email sur 15 minutes, puis refus (même avec le bon mot de passe)
        for _ in range(10):
            assert c.post("/auth/login", json={"email": "cible@x.fr", "password": "mauvais-mot-de-passe"}).status_code == 401
        r = c.post("/auth/login", json={"email": "cible@x.fr", "password": "mauvais-mot-de-passe"})
        assert r.status_code == 429 and "Retry-After" in r.headers and "minute" in r.json()["detail"]
        # une autre adresse n'est pas touchée
        assert c.post("/auth/login", json={"email": "autre@x.fr", "password": "mauvais-mot-de-passe"}).status_code == 401

        # signalements publics : 10 par adresse IP sur 10 minutes
        limiter.reset()
        for _ in range(10):
            assert c.post("/public/qr/inconnu12345/requests",
                          json={"requester_name": "Zoé", "description": "Test de limite"}).status_code == 404
        assert c.post("/public/qr/inconnu12345/requests",
                      json={"requester_name": "Zoé", "description": "Test de limite"}).status_code == 429

        # inscription : 5 espaces par heure et par adresse IP
        limiter.reset()
        for i in range(5):
            register(c, f"Limite {i}")
        r = c.post("/auth/register", json={"organization_name": "Limite 6", "full_name": "A B", "email": "l6@x.fr", "password": "motdepasse-long"})
        assert r.status_code == 429
    finally:
        limiter.enabled = config.RATE_LIMIT_ENABLED
        limiter.reset()

    # réglages de production dangereux : refusés
    ok = ("x" * 40 + "Ab3", "https://amdec.example.fr", "postgresql://gmao_app:longMotDePasse@db:5432/gmao")
    assert config.production_problems(*ok) == []
    assert len(config.production_problems("change-me-with-a-long-random-string", ok[1], ok[2])) == 1
    assert len(config.production_problems("court", ok[1], ok[2])) == 1
    assert len(config.production_problems(ok[0], "http://amdec.example.fr", ok[2])) == 1
    assert len(config.production_problems(ok[0], ok[1], "postgresql://gmao_app:gmao_app_dev@db:5432/gmao")) == 1


def test_assistant(c, monkeypatch):
    """Assistant IA avec le faux fournisseur : outils en lecture seule, propositions, isolation, plafonds."""
    from app import config
    from app.routers import assistant as ar

    admin, _ = register(c, "Acme IA")
    other, _ = register(c, "Autre IA")
    tech_id, tech = make_user(c, admin, "technician", "Tom Tech")
    _, req = make_user(c, admin, "requester", "Rita Demande")

    # désactivé sans clé
    monkeypatch.setattr(config, "LLM_PROVIDER", "mistral")
    monkeypatch.setattr(config, "LLM_API_KEY", "")
    assert c.get("/assistant/status", headers=admin).json()["enabled"] is False
    r = c.post("/assistant/chat", headers=admin, json={"messages": [{"role": "user", "content": "bonjour"}]})
    assert r.status_code == 503

    monkeypatch.setattr(config, "LLM_PROVIDER", "mock")
    ar.ai_limiter.reset()
    ask = lambda hdr, txt: c.post("/assistant/chat", headers=hdr, json={"messages": [{"role": "user", "content": txt}]})

    # droits : demandeur refusé, sans jeton refusé
    assert ask(req, "bonjour").status_code == 403
    assert c.post("/assistant/chat", json={"messages": [{"role": "user", "content": "x"}]}).status_code in (401, 403)

    # conversation simple
    r = ask(admin, "bonjour")
    assert r.status_code == 200 and "AMDEC" in r.json()["reply"] and r.json()["proposals"] == []

    # un OT en retard de l'organisation Acme est lu via l'outil ; l'autre organisation ne le voit pas
    eq = c.post("/equipments", headers=admin, json={"name": "Pompe P1", "code": "P1"}).json()
    c.post("/work-orders", headers=admin, json={"title": "OT secret Acme", "equipment_id": eq["id"],
                                                "due_date": str(date.today() - timedelta(days=3))})
    r = ask(admin, "quels OT sont en retard ?").json()
    assert "list_work_orders" in r["tools"] and "OT secret Acme" in r["reply"]
    r = ask(other, "quels OT sont en retard ?").json()
    assert "OT secret Acme" not in r["reply"]

    # proposition : résolue côté serveur, RIEN n'est créé
    before = len(c.get("/work-orders", headers=admin).json())
    r = ask(admin, "propose un OT").json()
    assert len(r["proposals"]) == 1
    p = r["proposals"][0]
    assert p["equipment_id"] == eq["id"] and p["priority"] == "high" and p["equipment_name"] == "Pompe P1"
    assert len(c.get("/work-orders", headers=admin).json()) == before
    # proposition sur l'autre organisation : équipement introuvable, donc pas de proposition
    assert ask(other, "propose un OT").json()["proposals"] == []

    # outil inexistant demandé par le modèle : toléré, rien ne casse
    r = ask(tech, "injection")
    assert r.status_code == 200

    # outils réservés à l'admin : refusés au technicien
    from app.assistant import run_tool
    tech_me = c.get("/auth/me", headers=tech).json()
    u = {"id": tech_id, "org_id": tech_me["organization_id"], "role": "technician", "name": "Tom"}
    assert "Réservé" in run_tool(u, "get_kpis", "{}", [])
    assert "inconnu" in run_tool(u, "drop_all_tables", "{}", [])
    assert "invalides" in run_tool(u, "list_work_orders", "pas du json", [])

    # plafond par minute (10) puis message d'erreur lisible
    ar.ai_limiter.reset()
    codes = [ask(admin, "bonjour").status_code for _ in range(11)]
    assert codes[:10] == [200] * 10 and codes[10] == 429

    # plafond journalier configurable
    ar.ai_limiter.reset()
    monkeypatch.setattr(config, "AI_USER_DAILY_LIMIT", 2)
    assert [ask(admin, "bonjour").status_code for _ in range(3)] == [200, 200, 429]

    # validation des entrées
    ar.ai_limiter.reset()
    assert c.post("/assistant/chat", headers=admin, json={"messages": []}).status_code == 422
    assert c.post("/assistant/chat", headers=admin, json={"messages": [{"role": "system", "content": "x"}]}).status_code == 422
    assert c.post("/assistant/chat", headers=admin,
                  json={"messages": [{"role": "assistant", "content": "x"}]}).status_code == 422


def test_account_deletion(c):
    """Suppression de compte : mot de passe exigé, anonymisation, dernier admin, suppression de l'espace."""
    admin, admin_email = register(c, "Del Corp")
    admin2_id, admin2 = make_user(c, admin, "admin", "Second Admin")
    tech_id, tech = make_user(c, admin, "technician", "Tom Tech")
    eq = c.post("/equipments", headers=admin, json={"name": "Presse"}).json()
    wo = c.post("/work-orders", headers=admin, json={"title": "Graissage", "equipment_id": eq["id"], "assigned_to": tech_id}).json()

    # technicien : mauvais mot de passe refusé, bon mot de passe accepté
    assert c.get("/auth/me/deletion", headers=tech).json() == {"mode": "anonymize"}
    assert c.request("DELETE", "/auth/me", headers=tech, json={"password": "faux-faux-faux"}).status_code == 403
    assert c.request("DELETE", "/auth/me", headers=tech, json={"password": PWD}).status_code == 204
    # le jeton ne marche plus, l'ancien e-mail non plus, l'historique est conservé et anonymisé
    assert c.get("/auth/me", headers=tech).status_code == 401
    assert c.get("/work-orders", headers=tech).status_code == 401
    kept = c.get(f"/work-orders/{wo['id']}", headers=admin).json()
    assert kept["title"] == "Graissage"
    users = c.get("/users", headers=admin).json()
    gone = [u for u in users if u["id"] == tech_id]
    assert not gone or gone[0]["full_name"] == "Compte supprimé"

    # il y a un second admin : le premier peut partir (anonymisé)
    assert c.get("/auth/me/deletion", headers=admin).json() == {"mode": "anonymize"}
    assert c.request("DELETE", "/auth/me", headers=admin, json={"password": PWD}).status_code == 204
    assert c.get("/auth/me", headers=admin).status_code == 401

    # le second admin est maintenant le dernier admin, seul actif : suppression de l'espace uniquement si confirmée
    assert c.get("/auth/me/deletion", headers=admin2).json() == {"mode": "delete_organization"}
    r = c.request("DELETE", "/auth/me", headers=admin2, json={"password": PWD})
    assert r.status_code == 409
    assert c.get(f"/work-orders/{wo['id']}", headers=admin2).status_code == 200  # rien n'a été effacé
    assert c.request("DELETE", "/auth/me", headers=admin2, json={"password": PWD, "delete_organization": True}).status_code == 204
    assert c.get("/auth/me", headers=admin2).status_code == 401

    # dernier admin avec d'autres comptes actifs : bloqué
    a, _ = register(c, "Bloque SA")
    make_user(c, a, "technician", "Collègue")
    assert c.get("/auth/me/deletion", headers=a).json() == {"mode": "blocked"}
    assert c.request("DELETE", "/auth/me", headers=a, json={"password": PWD}).status_code == 409


def _sign(payload: bytes, secret: str, ts=None) -> dict:
    import hashlib, hmac, time
    ts = int(ts if ts is not None else time.time())
    sig = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return {"Stripe-Signature": f"t={ts},v1={sig}", "Content-Type": "application/json"}


def test_subscription_and_trial(c, monkeypatch):
    """Essai gratuit, lecture seule après expiration, webhook Stripe signé, paiement (Stripe simulé)."""
    import json, time
    from datetime import datetime, timedelta, timezone
    from app import billing, config
    from app.db import tenant_connection

    # --- état d'accès (fonction pure)
    now = datetime(2026, 12, 1, tzinfo=timezone.utc)
    org = {"trial_ends_at": now + timedelta(days=3, hours=1), "subscription_status": None}
    assert billing.compute_state(org, now)["state"] == "trial" and billing.compute_state(org, now)["trial_days_left"] == 4
    assert billing.compute_state({**org, "trial_ends_at": now - timedelta(seconds=1)}, now)["state"] == "expired"
    for st, expect in (("active", "active"), ("trialing", "active"), ("past_due", "past_due"),
                       ("canceled", "expired"), ("unpaid", "expired"), ("incomplete", "expired")):
        assert billing.compute_state({"trial_ends_at": now - timedelta(days=9), "subscription_status": st}, now)["state"] == expect

    # --- nouvelle organisation : essai de TRIAL_DAYS jours, tout est permis
    assert config.TRIAL_DAYS == 30  # essai par défaut : 30 jours
    monkeypatch.setattr(config, "TRIAL_DAYS", 5)
    admin, _ = register(c, "Essai SA")
    _, tech = make_user(c, admin, "technician", "Tom")
    b = c.get("/billing", headers=admin).json()
    assert b["state"] == "trial" and b["trial_days_left"] == 5 and b["can_write"] and b["payments_enabled"] is False
    assert c.get("/billing", headers=tech).status_code == 200  # tous les comptes voient le bandeau d'essai
    assert c.post("/equipments", headers=admin, json={"name": "Four"}).status_code == 201
    org_id = c.get("/auth/me", headers=admin).json()["organization_id"]

    def sql(query, *args):
        with tenant_connection(org_id) as conn:
            conn.execute(query, args)

    # --- paiement non configuré : message clair, pas d'erreur serveur
    assert c.post("/billing/checkout", headers=admin).status_code == 503
    assert c.post("/billing/checkout", headers=tech).status_code == 403  # réservé aux administrateurs

    # --- fin d'essai : lecture seule
    sql("UPDATE organizations SET trial_ends_at = now() - interval '1 day' WHERE id = %s", org_id)
    assert c.get("/billing", headers=admin).json()["state"] == "expired"
    assert c.get("/equipments", headers=admin).status_code == 200          # lecture toujours possible
    r = c.post("/equipments", headers=admin, json={"name": "Presse"})
    assert r.status_code == 402 and "lecture seule" in r.json()["detail"]
    assert c.post("/work-orders", headers=tech, json={"title": "x"}).status_code == 402
    assert c.post("/billing/portal", headers=admin).status_code != 402     # payer reste possible

    # --- paiement simulé : Checkout reporte le prélèvement à la fin de l'essai quand il reste des jours
    monkeypatch.setattr(config, "STRIPE_SECRET_KEY", "sk_test_x")
    monkeypatch.setattr(config, "STRIPE_WEBHOOK_SECRET", "whsec_test")
    monkeypatch.setattr(config, "STRIPE_PRICE_ID", "price_123")
    calls = []
    cus = f"cus_{uuid4().hex[:12]}"  # unique par exécution : l'index sur stripe_customer_id est unique

    def fake_stripe(path, data):
        calls.append((path, data))
        return {"id": cus} if path == "/customers" else {"url": "https://checkout.stripe.test/s/1"}

    monkeypatch.setattr(billing, "stripe_post", fake_stripe)
    r = c.post("/billing/checkout", headers=admin)
    assert r.status_code == 200 and r.json()["url"].startswith("https://checkout.stripe.test")
    assert [p for p, _ in calls] == ["/customers", "/checkout/sessions"]
    assert calls[0][1]["preferred_locales"] == ["fr"]  # e-mails et factures Stripe en français
    sess = calls[1][1]
    assert sess["locale"] == "fr"
    assert sess["customer"] == cus and sess["line_items"][0]["price"] == "price_123"
    assert "trial_period_days" not in sess["subscription_data"]  # essai déjà terminé : prélèvement immédiat
    sql("UPDATE organizations SET trial_ends_at = now() + interval '9 days' WHERE id = %s", org_id)
    calls.clear()
    c.post("/billing/checkout", headers=admin)
    assert [p for p, _ in calls] == ["/checkout/sessions"]  # le client Stripe existe déjà : réutilisé
    assert calls[0][1]["subscription_data"]["trial_period_days"] in (8, 9)
    sql("UPDATE organizations SET trial_ends_at = now() - interval '1 day' WHERE id = %s", org_id)

    # --- webhook : signature obligatoire
    def event(etype, status, cust=cus, **extra):
        sub = {"id": "sub_1", "customer": cust, "status": status, "current_period_end": int(time.time()) + 86400 * 30,
               "cancel_at_period_end": False, "metadata": {"org_id": org_id}, **extra}
        return json.dumps({"type": etype, "data": {"object": sub}}).encode()

    body = event("customer.subscription.updated", "active")
    assert c.post("/billing/webhook", content=body).status_code == 400                               # sans signature
    assert c.post("/billing/webhook", content=body, headers=_sign(body, "mauvais-secret")).status_code == 400
    assert c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test", time.time() - 3600)).status_code == 400  # rejeu
    assert c.get("/billing", headers=admin).json()["state"] == "expired"                              # rien n'a changé

    assert c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test")).status_code == 200
    b = c.get("/billing", headers=admin).json()
    assert b["state"] == "active" and b["subscription_status"] == "active" and b["can_write"]
    assert c.post("/equipments", headers=admin, json={"name": "Presse"}).status_code == 201           # écriture rétablie
    assert c.post("/billing/checkout", headers=admin).status_code == 409                              # déjà abonné

    # impayé : accès conservé avec alerte, puis résiliation : lecture seule
    body = event("customer.subscription.updated", "past_due")
    c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test"))
    b = c.get("/billing", headers=admin).json()
    assert b["state"] == "past_due" and b["can_write"]
    body = event("customer.subscription.updated", "active", cancel_at_period_end=True)
    c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test"))
    assert c.get("/billing", headers=admin).json()["cancel_at_period_end"] is True
    body = event("customer.subscription.deleted", "canceled")
    assert c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test")).status_code == 200
    assert c.get("/billing", headers=admin).json()["state"] == "expired"
    assert c.post("/equipments", headers=admin, json={"name": "Autre"}).status_code == 402

    # événement d'un client inconnu ou d'un autre type : accepté sans effet ni erreur
    body = event("customer.subscription.updated", "active", cust="cus_INCONNU", metadata={})
    assert c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test")).status_code == 200
    body = json.dumps({"type": "invoice.paid", "data": {"object": {}}}).encode()
    assert c.post("/billing/webhook", content=body, headers=_sign(body, "whsec_test")).status_code == 200
    assert c.get("/billing", headers=admin).json()["state"] == "expired"

    # même en lecture seule, on peut supprimer son compte
    monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", False)
    assert c.request("DELETE", "/auth/me", headers=tech, json={"password": PWD}).status_code == 204

    # isolation : l'abonnement d'une organisation n'affecte pas les autres
    other, _ = register(c, "Autre SA")
    assert c.get("/billing", headers=other).json()["state"] == "trial"
    assert c.post("/equipments", headers=other, json={"name": "Four"}).status_code == 201


def test_stripe_helpers():
    from app import billing
    assert billing._flatten({"a": {"b": 1}, "l": [{"p": "x", "q": 2}], "f": True, "n": None}) == {
        "a[b]": "1", "l[0][p]": "x", "l[0][q]": "2", "f": "true"}
    # période portée par les lignes de l'abonnement (API récentes)
    sub = {"customer": "c", "status": "active", "id": "s", "items": {"data": [{"current_period_end": 1900000000}]}}
    args = billing.subscription_update_args(sub)
    assert args[1] == "c" and args[4] is not None and args[4].year == 2030
    assert billing.subscription_update_args({"status": "active"}) is None
    assert billing.verify_signature(b"{}", "t=abc,v1=00", "s") is False
    assert billing.verify_signature(b"{}", "", "s") is False


def test_demo_mode(c, monkeypatch):
    from app import config

    assert c.get("/demo/status").json() == {"enabled": False}
    assert c.post("/demo/login", json={"profile": "admin"}).status_code == 404  # désactivé par défaut

    monkeypatch.setattr(config, "DEMO_MODE", True)
    from app import demo
    demo.ensure_fresh(force=True)  # repart d'une démo neuve (le test y ajoute une machine)
    assert c.get("/demo/status").json() == {"enabled": True}
    assert c.post("/demo/login", json={"profile": "root"}).status_code == 422

    tokens = {p: h(c.post("/demo/login", json={"profile": p}).json()["access_token"]) for p in ("admin", "technician", "requester")}
    admin, tech, requester = tokens["admin"], tokens["technician"], tokens["requester"]
    me = c.get("/auth/me", headers=admin).json()
    assert me["is_demo"] and me["role"] == "admin"
    assert c.get("/auth/me", headers=tech).json()["role"] == "technician"

    # données d'exemple : ordres, équipements, demandes, indicateurs
    assert len(c.get("/work-orders", headers=admin).json()) >= 30
    assert len(c.get("/equipments", headers=admin).json()) == 16
    assert len(c.get("/requests", headers=admin).json()) == 6
    assert c.get("/requests", headers=requester).status_code == 200
    dash = c.get("/dashboard?days=90", headers=admin)
    assert dash.status_code == 200
    d = dash.json()
    assert d["failures"] >= 15 and d["mttr_hours"] > 0 and d["overdue_total"] >= 1 and d["pending_requests"] == 4
    assert d["equipments_down"] == 1 and d["preventive"]["planned"] > 0

    # on peut travailler normalement dans la démo...
    site = c.get("/sites", headers=admin).json()[0]
    assert c.post("/equipments", headers=admin, json={"name": "Machine test", "code": "TEST-1", "site_id": site["id"]}).status_code == 201
    # ...mais pas toucher aux comptes, à l'abonnement, ni supprimer le compte
    assert c.post("/users", headers=admin, json={"email": "x@test.fr", "full_name": "X", "role": "technician", "password": PWD}).status_code == 403
    assert c.post("/billing/portal", headers=admin).status_code == 403
    assert c.request("DELETE", "/auth/me", headers=admin, json={"password": PWD, "delete_organization": True}).status_code == 403
    assert c.get("/billing", headers=admin).json()["state"] == "trial"  # jamais en lecture seule

    # l'entreprise n'est pas recréée à chaque connexion
    again = h(c.post("/demo/login", json={"profile": "admin"}).json()["access_token"])
    assert c.get("/auth/me", headers=again).json()["organization_id"] == me["organization_id"]
    # un compte ordinaire n'est pas un compte de démo
    other, _ = register(c)
    assert c.get("/auth/me", headers=other).json()["is_demo"] is False
