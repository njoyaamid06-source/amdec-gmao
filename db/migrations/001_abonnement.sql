-- Migration 001 : abonnement et essai gratuit. Idempotente (peut être rejouée sans risque).
-- À lancer UNE fois sur une base existante :
--   Windows PowerShell :  Get-Content db\migrations\001_abonnement.sql | docker compose exec -T db psql -U postgres -d gmao
--   Linux (serveur)    :  docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d gmao < db/migrations/001_abonnement.sql
-- (Une base créée à neuf par db/schema.sql contient déjà tout cela.)
BEGIN;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS trial_ends_at           timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_status    text,
  ADD COLUMN IF NOT EXISTS stripe_customer_id     text,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id text,
  ADD COLUMN IF NOT EXISTS current_period_end     timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end   boolean NOT NULL DEFAULT false;

-- les organisations déjà créées reçoivent 30 jours d'essai à partir de maintenant
UPDATE organizations SET trial_ends_at = now() + interval '30 days' WHERE trial_ends_at IS NULL;
ALTER TABLE organizations ALTER COLUMN trial_ends_at SET DEFAULT now() + interval '30 days';
ALTER TABLE organizations ALTER COLUMN trial_ends_at SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS organizations_stripe_customer_uq ON organizations (stripe_customer_id) WHERE stripe_customer_id IS NOT NULL;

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

REVOKE ALL ON FUNCTION billing_apply_subscription(uuid, text, text, text, timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_apply_subscription(uuid, text, text, text, timestamptz, boolean) TO gmao_app;

COMMIT;
