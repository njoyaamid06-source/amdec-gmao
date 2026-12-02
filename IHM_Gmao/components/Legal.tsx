import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Logo";

/** Page de texte public (confidentialité, conditions) : accessible sans connexion. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Link href="/login" aria-label="Retour à AMDEC" className="text-xl"><Logo size={32} /></Link>
        <h1 className="mt-8 text-3xl font-semibold">{title}</h1>
        <p className="mt-1 text-sub">Dernière mise à jour : {updated}</p>
        <div className="mt-6 flex flex-col gap-5 leading-relaxed [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">{children}</div>
        <p className="mt-10 text-sm text-sub">
          <Link href="/confidentialite" className="underline underline-offset-4">Confidentialité</Link>
          {" · "}
          <Link href="/conditions" className="underline underline-offset-4">Conditions d'utilisation</Link>
        </p>
      </div>
    </div>
  );
}
