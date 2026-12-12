"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Button, ErrorNote, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Billing } from "@/lib/billing";

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");

function Content() {
  const { user } = useAuth();
  const params = useSearchParams();
  const back = params.get("paiement");
  const [b, setB] = useState<Billing | null>(null);
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api<Billing>("/billing").then(setB).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  // retour de la page de paiement : l'activation arrive par un message du service de paiement, quelques secondes plus tard
  useEffect(() => {
    if (back !== "ok") return;
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      load();
      if (n >= 10) clearInterval(t);
    }, 2000);
    return () => clearInterval(t);
  }, [back, load]);

  async function go(kind: "checkout" | "portal") {
    setBusy(kind);
    setError(null);
    try {
      const r = await api<{ url: string }>(`/billing/${kind}`, { method: "POST", body: {} });
      window.location.href = r.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Opération impossible");
      setBusy(null);
    }
  }

  if (!b) return <p className="text-sub">{error ?? "Chargement…"}</p>;
  const admin = user?.role === "admin";
  const subscribed = b.state === "active" || b.state === "past_due";

  const status =
    b.state === "active"
      ? { title: "Abonnement actif", text: b.cancel_at_period_end ? `Résilié : accès jusqu'au ${fmt(b.current_period_end)}.` : b.current_period_end ? `Prochaine échéance : ${fmt(b.current_period_end)}.` : "" }
      : b.state === "past_due"
        ? { title: "Paiement en échec", text: "Mettez à jour votre moyen de paiement depuis « Gérer mon abonnement »." }
        : b.state === "trial"
          ? { title: `Essai gratuit : ${b.trial_days_left} jour${b.trial_days_left > 1 ? "s" : ""} restant${b.trial_days_left > 1 ? "s" : ""}`, text: `Toutes les fonctions sont disponibles jusqu'au ${fmt(b.trial_ends_at)}, sans carte bancaire.` }
          : { title: "Essai terminé : lecture seule", text: "Vos données sont conservées et consultables. Souscrivez un abonnement pour modifier et créer à nouveau." };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Abonnement" />
      {back === "ok" && !subscribed && <p role="status" className="mb-4 rounded-xl border border-line bg-white shadow-card px-4 py-3">Merci ! Activation de votre abonnement en cours…</p>}
      {back === "ok" && subscribed && <p role="status" className="mb-4 rounded-xl border border-line bg-white shadow-card px-4 py-3">Merci ! Votre abonnement est actif.</p>}
      {back === "annule" && <p role="status" className="mb-4 rounded-xl border border-line bg-white shadow-card px-4 py-3">Paiement annulé : rien n'a été débité.</p>}

      <section className="rounded-xl border border-line bg-white shadow-card p-5">
        <h2 className="text-xl font-semibold">{status.title}</h2>
        <p className="mt-2">{status.text}</p>
        {b.price_label && !subscribed && <p className="mt-3 text-lg font-semibold">{b.price_label}</p>}

        {!admin ? (
          <p className="mt-4 text-sub">L'abonnement est géré par l'administrateur de votre entreprise.</p>
        ) : !b.payments_enabled ? (
          <p className="mt-4 rounded-md bg-paper px-3 py-2 text-sub">Le paiement en ligne n'est pas encore activé sur ce serveur (clés Stripe manquantes : voir ABONNEMENT.md).</p>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            {!subscribed && (
              <Button onClick={() => void go("checkout")} disabled={busy !== null}>
                {busy === "checkout" ? "Redirection…" : b.state === "trial" ? "Souscrire maintenant" : "Souscrire un abonnement"}
              </Button>
            )}
            {(subscribed || b.cancel_at_period_end) && (
              <Button variant="secondary" onClick={() => void go("portal")} disabled={busy !== null}>
                {busy === "portal" ? "Redirection…" : "Gérer mon abonnement"}
              </Button>
            )}
          </div>
        )}
        {b.state === "trial" && admin && b.payments_enabled && (
          <p className="mt-3 text-sm text-sub">Si vous souscrivez pendant l'essai, le premier prélèvement n'a lieu qu'à la fin de l'essai.</p>
        )}
        <div className="mt-3"><ErrorNote message={error} /></div>
      </section>
      <p className="mt-4 text-sm text-sub">Paiement sécurisé par Stripe : AMDEC ne voit ni ne conserve votre numéro de carte. Factures et résiliation dans « Gérer mon abonnement ».</p>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sub">Chargement…</p>}>
      <Content />
    </Suspense>
  );
}
