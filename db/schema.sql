-- =====================================================================
-- GMAO SaaS - schéma v1 (PostgreSQL 15+)
-- Multi-tenant : une base partagée, isolation par organization_id
-- + Row-Level Security (RLS). L'application se connecte avec le rôle
-- non-superuser "gmao_app" : c'est ce qui rend la RLS effective.
-- =====================================================================

-- Rôle applicatif (CHANGER le mot de passe en production)
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gmao_app') THEN
    CREATE ROLE gmao_app LOGIN PASSWORD 'gmao_app_dev' NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

-- ---------- Types ----------
CREATE TYPE user_role        AS ENUM ('admin', 'technician', 'requester');
CREATE TYPE equipment_status AS ENUM ('operational', 'degraded', 'down', 'retired');
CREATE TYPE wo_kind          AS ENUM ('corrective', 'preventive');
CREATE TYPE wo_status        AS ENUM ('open', 'in_progress', 'waiting_part', 'closed', 'cancelled');
CREATE TYPE priority_level   AS ENUM ('low', 'normal', 'high', 'critical');
CREATE TYPE request_status   AS ENUM ('new', 'accepted', 'rejected');
CREATE TYPE plan_trigger     AS ENUM ('calendar', 'meter');

-- Organisation courante (posée par l'API à chaque transaction)
CREATE FUNCTION current_org_id() RETURNS uuid
  LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.current_org', true), '')::uuid $$;

-- ---------- Organisations & utilisateurs ----------
CREATE TABLE organizations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- abonnement : essai gratuit de 30 jours à la création, puis abonnement via le service de paiement (Stripe)
  trial_ends_at           timestamptz NOT NULL DEFAULT now() + interval '30 days',
  subscription_status     text,          -- statut Stripe : active, trialing, past_due, canceled, unpaid...
  stripe_customer_id      text,
  stripe_subscription_id  text,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX organizations_stripe_customer_uq ON organizations (stripe_customer_id) WHERE stripe_customer_id IS NOT NULL;

-- Compteur de numéros d'OT par organisation (OT-1, OT-2...)
CREATE TABLE org_counters (
  organization_id uuid PRIMARY KEY REFERENCES organizations ON DELETE CASCADE,
  wo_number       bigint NOT NULL DEFAULT 0
);

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  email           text NOT NULL,
  password_hash   text NOT NULL,
  full_name       text NOT NULL,
  role            user_role NOT NULL DEFAULT 'technician',
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

-- Habilitations (électrique, CACES, ...)
CREATE TABLE habilitations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  code            text NOT NULL,
  label           text NOT NULL,
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, code)
);

CREATE TABLE user_habilitations (
  organization_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  habilitation_id uuid NOT NULL,
  expires_on      date,
  PRIMARY KEY (user_id, habilitation_id),
  FOREIGN KEY (user_id, organization_id)         REFERENCES users (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (habilitation_id, organization_id) REFERENCES habilitations (id, organization_id) ON DELETE CASCADE
);

-- ---------- Sites & équipements ----------
CREATE TABLE sites (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  name            text NOT NULL,
  address         text,
  UNIQUE (id, organization_id)
);

CREATE TABLE equipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  site_id         uuid,
  parent_id       uuid,                 -- arborescence atelier > machine > sous-ensemble
  name            text NOT NULL,
  code            text,
  category        text,
  manufacturer    text,
  model           text,
  serial_number   text,
  status          equipment_status NOT NULL DEFAULT 'operational',
  criticality     smallint NOT NULL DEFAULT 2 CHECK (criticality BETWEEN 1 AND 3),
  commissioned_on date,
  notes           text,
  qr_token        text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (site_id, organization_id)   REFERENCES sites (id, organization_id),
  FOREIGN KEY (parent_id, organization_id) REFERENCES equipments (id, organization_id)
);
CREATE INDEX equipments_site_idx ON equipments (site_id);

-- Relevés de compteur (heures de marche, cycles...) pour le préventif conditionnel
CREATE TABLE meter_readings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  equipment_id    uuid NOT NULL,
  value           numeric NOT NULL,
  unit            text NOT NULL,        -- 'h', 'cycles', ...
  read_at         timestamptz NOT NULL DEFAULT now(),
  read_by         uuid,
  FOREIGN KEY (equipment_id, organization_id) REFERENCES equipments (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (read_by, organization_id)      REFERENCES users (id, organization_id)
);
CREATE INDEX meter_readings_lookup ON meter_readings (equipment_id, unit, read_at DESC);

-- ---------- Préventif ----------
-- Modèles de plans (organization_id NULL = bibliothèque globale)
CREATE TABLE plan_templates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations ON DELETE CASCADE,
  title           text NOT NULL,
  description     text,
  category        text,
  trigger_type    plan_trigger NOT NULL DEFAULT 'calendar',
  interval_days   int,
  meter_interval  numeric,
  meter_unit      text,
  checklist       jsonb NOT NULL DEFAULT '[]',
  is_regulatory   boolean NOT NULL DEFAULT false,
  source_note     text
);

CREATE TABLE preventive_plans (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id         uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  equipment_id            uuid NOT NULL,
  title                   text NOT NULL,
  description             text,
  trigger_type            plan_trigger NOT NULL,
  interval_days           int,
  meter_interval          numeric,
  meter_unit              text,
  next_due_date           date,          -- calendrier
  last_done_at            timestamptz,
  last_done_meter         numeric,       -- compteur
  assigned_to             uuid,
  required_habilitation_id uuid,
  estimated_minutes       int,
  checklist               jsonb NOT NULL DEFAULT '[]',
  is_active               boolean NOT NULL DEFAULT true,
  template_id             uuid REFERENCES plan_templates,
  created_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (equipment_id, organization_id) REFERENCES equipments (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_to, organization_id)  REFERENCES users (id, organization_id),
  FOREIGN KEY (required_habilitation_id, organization_id) REFERENCES habilitations (id, organization_id),
  CHECK (
    (trigger_type = 'calendar' AND interval_days > 0)
    OR (trigger_type = 'meter' AND meter_interval > 0 AND meter_unit IS NOT NULL)
  )
);
CREATE INDEX preventive_plans_due_idx ON preventive_plans (organization_id, next_due_date) WHERE is_active;

-- ---------- Ordres de travail ----------
CREATE TABLE work_orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  number          bigint NOT NULL,                 -- posé par trigger
  title           text NOT NULL,
  description     text,
  kind            wo_kind NOT NULL DEFAULT 'corrective',
  status          wo_status NOT NULL DEFAULT 'open',
  priority        priority_level NOT NULL DEFAULT 'normal',
  equipment_id    uuid,
  plan_id         uuid,
  assigned_to     uuid,
  created_by      uuid,
  required_habilitation_id uuid,
  scheduled_for   date,
  due_date        date,
  started_at      timestamptz,
  closed_at       timestamptz,
  downtime_minutes int CHECK (downtime_minutes >= 0),
  is_failure      boolean NOT NULL DEFAULT false,  -- compte pour MTBF/MTTR
  closing_comment text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, number),
  CHECK (status <> 'closed' OR closed_at IS NOT NULL),
  FOREIGN KEY (equipment_id, organization_id) REFERENCES equipments (id, organization_id),
  FOREIGN KEY (plan_id, organization_id)      REFERENCES preventive_plans (id, organization_id) ON DELETE SET NULL (plan_id),
  FOREIGN KEY (assigned_to, organization_id)  REFERENCES users (id, organization_id),
  FOREIGN KEY (created_by, organization_id)   REFERENCES users (id, organization_id),
  FOREIGN KEY (required_habilitation_id, organization_id) REFERENCES habilitations (id, organization_id)
);
CREATE INDEX work_orders_status_idx   ON work_orders (organization_id, status);
CREATE INDEX work_orders_assignee_idx ON work_orders (assigned_to, status);
CREATE INDEX work_orders_equipment_idx ON work_orders (equipment_id);
CREATE INDEX work_orders_due_idx      ON work_orders (due_date) WHERE status NOT IN ('closed', 'cancelled');

CREATE TABLE work_order_checklist_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  work_order_id   uuid NOT NULL,
  position        int NOT NULL DEFAULT 0,
  label           text NOT NULL,
  is_done         boolean NOT NULL DEFAULT false,
  done_at         timestamptz,
  done_by         uuid,
  note            text,
  FOREIGN KEY (work_order_id, organization_id) REFERENCES work_orders (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (done_by, organization_id)       REFERENCES users (id, organization_id)
);

CREATE TABLE work_order_time_entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  work_order_id   uuid NOT NULL,
  user_id         uuid NOT NULL,
  minutes         int NOT NULL CHECK (minutes > 0),
  note            text,
  logged_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (work_order_id, organization_id) REFERENCES work_orders (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, organization_id)       REFERENCES users (id, organization_id)
);

-- Pièces utilisées (texte libre au MVP ; le vrai stock viendra plus tard)
CREATE TABLE work_order_parts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  work_order_id   uuid NOT NULL,
  label           text NOT NULL,
  quantity        numeric NOT NULL DEFAULT 1,
  unit            text,
  FOREIGN KEY (work_order_id, organization_id) REFERENCES work_orders (id, organization_id) ON DELETE CASCADE
);

CREATE TABLE work_order_attachments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  work_order_id   uuid NOT NULL,
  url             text NOT NULL,
  filename        text,
  uploaded_by     uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (work_order_id, organization_id) REFERENCES work_orders (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by, organization_id)   REFERENCES users (id, organization_id)
);

-- ---------- Demandes d'intervention (créées via QR, sans compte) ----------
CREATE TABLE intervention_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  equipment_id      uuid NOT NULL,
  requester_user_id uuid,
  requester_name    text NOT NULL,
  requester_contact text,
  description       text NOT NULL,
  photo_url         text,
  priority          priority_level NOT NULL DEFAULT 'normal',
  status            request_status NOT NULL DEFAULT 'new',
  work_order_id     uuid,
  reviewed_by       uuid,
  reviewed_at       timestamptz,
  reject_reason     text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (equipment_id, organization_id)      REFERENCES equipments (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (requester_user_id, organization_id) REFERENCES users (id, organization_id),
  FOREIGN KEY (work_order_id, organization_id)     REFERENCES work_orders (id, organization_id) ON DELETE SET NULL (work_order_id),
  FOREIGN KEY (reviewed_by, organization_id)       REFERENCES users (id, organization_id)
);
CREATE INDEX intervention_requests_status_idx ON intervention_requests (organization_id, status);

-- ---------- Triggers ----------
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER equipments_touch BEFORE UPDATE ON equipments FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Numérotation + horodatages automatiques des OT
CREATE FUNCTION work_orders_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO org_counters (organization_id, wo_number) VALUES (NEW.organization_id, 1)
    ON CONFLICT (organization_id) DO UPDATE SET wo_number = org_counters.wo_number + 1
    RETURNING wo_number INTO NEW.number;
  END IF;
  IF NEW.status = 'in_progress' AND NEW.started_at IS NULL THEN NEW.started_at := now(); END IF;
  IF NEW.status = 'closed' AND NEW.closed_at IS NULL THEN NEW.closed_at := now(); END IF;
  IF NEW.status <> 'closed' THEN NEW.closed_at := NULL; END IF;  -- réouverture
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER work_orders_before_trg BEFORE INSERT OR UPDATE ON work_orders
  FOR EACH ROW EXECUTE FUNCTION work_orders_before();

-- À la clôture d'un OT préventif : on replanifie le plan
-- (prochaine échéance calculée depuis la date de clôture)
CREATE FUNCTION work_orders_after_close() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE preventive_plans p SET
    last_done_at = NEW.closed_at,
    next_due_date = CASE WHEN p.trigger_type = 'calendar'
                         THEN NEW.closed_at::date + p.interval_days ELSE p.next_due_date END,
    last_done_meter = CASE WHEN p.trigger_type = 'meter'
                           THEN (SELECT m.value FROM meter_readings m
                                 WHERE m.equipment_id = p.equipment_id AND m.unit = p.meter_unit
                                 ORDER BY m.read_at DESC LIMIT 1)
                           ELSE p.last_done_meter END
  WHERE p.id = NEW.plan_id;
  RETURN NEW;
END $$;
CREATE TRIGGER work_orders_after_close_trg AFTER UPDATE OF status ON work_orders
  FOR EACH ROW WHEN (NEW.status = 'closed' AND OLD.status <> 'closed' AND NEW.plan_id IS NOT NULL)
  EXECUTE FUNCTION work_orders_after_close();

-- ---------- Génération des OT préventifs ----------
-- À appeler dans le contexte d'une organisation (RLS). Retourne le nombre d'OT créés.
CREATE FUNCTION generate_preventive_work_orders(p_lead_days int DEFAULT 0) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE
  p RECORD; v_meter numeric; v_due date; v_wo uuid; v_created int := 0;
BEGIN
  FOR p IN
    SELECT * FROM preventive_plans pl
    WHERE pl.is_active
      AND NOT EXISTS (SELECT 1 FROM work_orders w
                      WHERE w.plan_id = pl.id AND w.status NOT IN ('closed', 'cancelled'))
  LOOP
    IF p.trigger_type = 'calendar' THEN
      CONTINUE WHEN p.next_due_date IS NULL OR p.next_due_date > current_date + p_lead_days;
      v_due := p.next_due_date;
    ELSE
      SELECT m.value INTO v_meter FROM meter_readings m
       WHERE m.equipment_id = p.equipment_id AND m.unit = p.meter_unit
       ORDER BY m.read_at DESC LIMIT 1;
      CONTINUE WHEN v_meter IS NULL
                 OR v_meter - coalesce(p.last_done_meter, 0) < p.meter_interval;
      v_due := current_date;
    END IF;

    INSERT INTO work_orders (organization_id, title, description, kind, priority,
                             equipment_id, plan_id, assigned_to, required_habilitation_id, scheduled_for, due_date)
    VALUES (p.organization_id, p.title, p.description, 'preventive', 'normal',
            p.equipment_id, p.id, p.assigned_to, p.required_habilitation_id, v_due, v_due)
    RETURNING id INTO v_wo;

    INSERT INTO work_order_checklist_items (organization_id, work_order_id, position, label)
    SELECT p.organization_id, v_wo, (t.ord - 1)::int, t.label
    FROM jsonb_array_elements_text(p.checklist) WITH ORDINALITY AS t(label, ord);

    v_created := v_created + 1;
  END LOOP;
  RETURN v_created;
END $$;

-- Un utilisateur détient-il une habilitation valide (non expirée) ?
CREATE FUNCTION user_has_habilitation(p_user uuid, p_hab uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_habilitations uh
                 WHERE uh.user_id = p_user AND uh.habilitation_id = p_hab
                   AND (uh.expires_on IS NULL OR uh.expires_on >= current_date))
$$;

-- ---------- KPI ----------
-- MTTR = temps d'arrêt moyen par panne.
-- MTBF = (durée de la période - arrêts) / nb de pannes. Hypothèse MVP : machine
-- disponible 24h/24 ; à raffiner plus tard avec des calendriers de production.
CREATE FUNCTION kpi_equipment(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (equipment_id uuid, failures int, downtime_hours numeric, mttr_hours numeric, mtbf_hours numeric)
LANGUAGE sql STABLE AS $$
  WITH f AS (
    SELECT w.equipment_id AS eq,
           coalesce(w.downtime_minutes,
                    extract(epoch FROM (w.closed_at - coalesce(w.started_at, w.created_at))) / 60.0) AS minutes
    FROM work_orders w
    WHERE w.is_failure AND w.status = 'closed' AND w.equipment_id IS NOT NULL
      AND w.closed_at >= p_from AND w.closed_at < p_to
  ), agg AS (
    SELECT eq, count(*)::int AS n, round(sum(minutes) / 60.0, 2) AS dh FROM f GROUP BY eq
  )
  SELECT eq, n, dh,
         round(dh / n, 2),
         round(((extract(epoch FROM (p_to - p_from)) / 3600.0) - dh) / n, 2)
  FROM agg
$$;

-- Taux de réalisation du préventif sur une période (échéances comprises dans [from, to[)
CREATE FUNCTION kpi_preventive_compliance(p_from date, p_to date)
RETURNS TABLE (planned int, done int, done_on_time int, rate_pct numeric)
LANGUAGE sql STABLE AS $$
  SELECT count(*)::int,
         count(*) FILTER (WHERE status = 'closed')::int,
         count(*) FILTER (WHERE status = 'closed' AND closed_at::date <= due_date)::int,
         CASE WHEN count(*) = 0 THEN NULL
              ELSE round(100.0 * count(*) FILTER (WHERE status = 'closed' AND closed_at::date <= due_date) / count(*), 1) END
  FROM work_orders
  WHERE kind = 'preventive' AND status <> 'cancelled'
    AND due_date >= p_from AND due_date < p_to
$$;

CREATE VIEW v_overdue_work_orders WITH (security_invoker = true) AS
  SELECT id, organization_id, number, title, priority, status, equipment_id, assigned_to, due_date,
         current_date - due_date AS days_overdue
  FROM work_orders
  WHERE status NOT IN ('closed', 'cancelled') AND due_date < current_date;

-- ---------- Row-Level Security ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'org_counters','users','habilitations','user_habilitations','sites','equipments',
    'meter_readings','preventive_plans','work_orders','work_order_checklist_items',
    'work_order_time_entries','work_order_parts','work_order_attachments','intervention_requests'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (organization_id = current_org_id()) WITH CHECK (organization_id = current_org_id())', t);
  END LOOP;
END $$;

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations
  USING (id = current_org_id()) WITH CHECK (id = current_org_id());

ALTER TABLE plan_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY read_global_or_own ON plan_templates FOR SELECT
  USING (organization_id IS NULL OR organization_id = current_org_id());
CREATE POLICY write_own ON plan_templates FOR ALL
  USING (organization_id = current_org_id()) WITH CHECK (organization_id = current_org_id());

-- ---------- Fonctions hors contexte tenant (SECURITY DEFINER) ----------
-- Inscription : crée l'organisation + son premier admin.
CREATE FUNCTION register_organization(p_org_name text, p_email text, p_password_hash text, p_full_name text)
RETURNS TABLE (org_id uuid, user_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_org uuid; v_user uuid;
BEGIN
  INSERT INTO organizations (name) VALUES (p_org_name) RETURNING id INTO v_org;
  INSERT INTO users (organization_id, email, password_hash, full_name, role)
  VALUES (v_org, lower(trim(p_email)), p_password_hash, p_full_name, 'admin')
  RETURNING id INTO v_user;
  org_id := v_org; user_id := v_user;
  RETURN NEXT;
END $$;

-- Connexion : retrouver un utilisateur par email avant de connaître son organisation.
CREATE FUNCTION auth_lookup_user(p_email text)
RETURNS TABLE (id uuid, organization_id uuid, password_hash text, role user_role, full_name text, is_active boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.organization_id, u.password_hash, u.role, u.full_name, u.is_active
  FROM users u WHERE lower(u.email) = lower(trim(p_email))
$$;

-- Page publique du QR code : nom de la machine (rien d'autre n'est exposé).
CREATE FUNCTION public_equipment_by_qr(p_token text)
RETURNS TABLE (name text, code text)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT e.name, e.code FROM equipments e WHERE e.qr_token = p_token AND e.status <> 'retired'
$$;

-- Demande d'intervention sans compte, via le QR code.
CREATE FUNCTION create_public_request(p_token text, p_name text, p_contact text, p_description text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_eq RECORD; v_id uuid;
BEGIN
  SELECT e.id, e.organization_id INTO v_eq FROM equipments e
   WHERE e.qr_token = p_token AND e.status <> 'retired';
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO intervention_requests (organization_id, equipment_id, requester_name, requester_contact, description)
  VALUES (v_eq.organization_id, v_eq.id, left(trim(p_name), 120), left(trim(p_contact), 200), left(trim(p_description), 2000))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Appelée par le webhook du service de paiement (aucun contexte d'organisation) : met à jour l'abonnement.
CREATE OR REPLACE FUNCTION billing_apply_subscription(p_org uuid, p_customer text, p_subscription text, p_status text,
                                                      p_period_end timestamptz, p_cancel boolean)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  UPDATE organizations
     SET stripe_customer_id = coalesce(stripe_customer_id, p_customer),
         stripe_subscription_id = p_subscription, subscription_status = p_status,
         current_period_end = p_period_end, cancel_at_period_end = coalesce(p_cancel, false)
   WHERE stripe_customer_id = p_customer OR (p_org IS NOT NULL AND id = p_org)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION register_organization(text, text, text, text),
                       auth_lookup_user(text),
                       public_equipment_by_qr(text),
                       create_public_request(text, text, text, text),
                       billing_apply_subscription(uuid, text, text, text, timestamptz, boolean) FROM PUBLIC;

-- ---------- Droits du rôle applicatif ----------
GRANT USAGE ON SCHEMA public TO gmao_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gmao_app;
GRANT EXECUTE ON FUNCTION register_organization(text, text, text, text),
                          auth_lookup_user(text),
                          public_equipment_by_qr(text),
                          create_public_request(text, text, text, text),
                          billing_apply_subscription(uuid, text, text, text, timestamptz, boolean) TO gmao_app;

-- ---------- Bibliothèque globale de modèles (indicatifs) ----------
-- Les modèles RÉGLEMENTAIRES (is_regulatory = true) sont à ajouter après vérification
-- des périodicités exactes dans les textes applicables : aucun n'est pré-rempli ici.
INSERT INTO plan_templates (organization_id, title, description, category, trigger_type, interval_days, checklist, source_note) VALUES
 (NULL, 'Graissage / lubrification', 'Lubrification des points de graissage', 'mécanique', 'calendar', 30,
  '["Identifier les points de graissage","Appliquer le lubrifiant préconisé","Nettoyer les excès","Noter les anomalies"]',
  'Modèle indicatif : adapter à la préconisation du constructeur'),
 (NULL, 'Inspection visuelle générale', 'Ronde de contrôle visuel', 'général', 'calendar', 7,
  '["Fuites (huile, air, eau)","Bruits ou vibrations anormaux","État des protecteurs et carters","Propreté du poste"]',
  'Modèle indicatif'),
 (NULL, 'Contrôle serrage des fixations', 'Vérification du couple de serrage', 'mécanique', 'calendar', 90,
  '["Contrôler les fixations principales","Resserrer au couple préconisé","Repérer les fixations endommagées"]',
  'Modèle indicatif : adapter à la préconisation du constructeur');
