"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Billing } from "@/lib/billing";

/** Bandeau d'état de l'abonnement : essai en cours, paiement en retard, lecture seule. Invisible si tout va bien. */
export function BillingBanner() {
  const { user } = useAuth();
  const path = usePathname();
  const [b, setB] = useState<Billing | null>(null);

  useEffect(() => {
    if (user?.is_demo) return;
    api<Billing>("/billing").then(setB).catch(() => {});
  }, [path, user?.is_demo]);

  if (!b || path === "/abonnement") return null;
  const admin = user?.role === "admin";
  const link = admin ? (
    <Link href="/abonnement" className="font-semibold underline underline-offset-4">Voir l'abonnement</Link>
  ) : (
    <span>Contactez votre administrateur.</span>
  );

  let tone: string | null = null;
  let text = "";
  if (b.state === "expired") {
    tone = "bg-red-50 text-danger border-danger/40";
    text = "Votre période d'essai est terminée : AMDEC est en lecture seule (vos données sont conservées).";
  } else if (b.state === "past_due") {
    tone = "bg-amber-50 text-ink border-amber-400";
    text = "Le dernier paiement de l'abonnement a échoué. Mettez à jour le moyen de paiement pour éviter une interruption.";
  } else if (b.state === "trial") {
    tone = b.trial_days_left <= 3 ? "bg-amber-50 text-ink border-amber-400" : "bg-white text-ink border-line";
    text = `Essai gratuit : ${b.trial_days_left} jour${b.trial_days_left > 1 ? "s" : ""} restant${b.trial_days_left > 1 ? "s" : ""}.`;
  } else if (b.cancel_at_period_end && b.current_period_end) {
    tone = "bg-white text-ink border-line";
    text = `Abonnement résilié : accès jusqu'au ${new Date(b.current_period_end).toLocaleDateString("fr-FR")}.`;
  }
  if (!tone) return null;

  return (
    <p role="status" className={`mb-4 rounded-md border px-4 py-2.5 text-sm print:hidden ${tone}`}>
      {text} {link}
    </p>
  );
}
