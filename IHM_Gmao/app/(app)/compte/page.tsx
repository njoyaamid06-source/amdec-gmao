"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api, clearToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/labels";

type Mode = "anonymize" | "delete_organization" | "blocked";

export default function AccountPage() {
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode | null>(null);
  const [password, setPassword] = useState("");
  const [confirmOrg, setConfirmOrg] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ mode: Mode }>("/auth/me/deletion").then((d) => setMode(d.mode)).catch(() => {});
  }, []);

  async function remove(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/me", { method: "DELETE", body: { password, delete_organization: confirmOrg } });
      clearToken();
      window.location.href = "/login";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
      setBusy(false);
    }
  }

  if (!user) return null;
  const needsOrgConfirm = mode === "delete_organization";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Mon compte" />
      <dl className="mb-8 grid grid-cols-[auto,1fr] gap-x-6 gap-y-2 rounded-xl border border-line bg-white shadow-card p-4">
        <dt className="text-sub">Nom</dt>
        <dd>{user.full_name}</dd>
        <dt className="text-sub">Adresse e-mail</dt>
        <dd className="break-all">{user.email}</dd>
        <dt className="text-sub">Rôle</dt>
        <dd>{ROLE_LABEL[user.role]}</dd>
      </dl>
      <p className="mb-8 text-sm text-sub">
        <Link href="/confidentialite" className="underline underline-offset-4">Politique de confidentialité</Link>
        {" · "}
        <Link href="/conditions" className="underline underline-offset-4">Conditions d'utilisation</Link>
      </p>

      <section aria-labelledby="del" className="rounded-md border border-danger/40 bg-white p-4">
        <h2 id="del" className="text-lg font-semibold text-danger">Supprimer mon compte</h2>
        {mode === "blocked" ? (
          <p className="mt-2">
            Vous êtes le dernier administrateur et d'autres comptes sont actifs. Nommez d'abord un autre administrateur dans la page{" "}
            <Link href="/equipe" className="underline underline-offset-4">Équipe</Link>, puis revenez ici.
          </p>
        ) : (
          <>
            <p className="mt-2">
              {needsOrgConfirm
                ? "Vous êtes seul dans cet espace : supprimer votre compte supprime aussi tout l'espace de votre entreprise (équipements, ordres de travail, historique). Cette action est définitive."
                : "Votre compte sera désactivé et votre nom retiré. L'historique de l'entreprise (ordres de travail, temps passés) est conservé sans votre identité. Cette action est définitive."}
            </p>
            {!open ? (
              <Button variant="secondary" className="mt-4 border-danger text-danger" onClick={() => setOpen(true)}>
                Supprimer mon compte…
              </Button>
            ) : (
              <form onSubmit={remove} className="mt-4 flex flex-col gap-4">
                <Field label="Confirmez avec votre mot de passe" htmlFor="pw">
                  <input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
                </Field>
                {needsOrgConfirm && (
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={confirmOrg} onChange={(e) => setConfirmOrg(e.target.checked)} className="mt-1 h-5 w-5" />
                    <span>Je comprends que toutes les données de mon entreprise seront effacées définitivement.</span>
                  </label>
                )}
                <ErrorNote message={error} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || !password || (needsOrgConfirm && !confirmOrg)} className="bg-danger hover:bg-red-800">
                    {busy ? "Suppression…" : "Supprimer définitivement"}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => { setOpen(false); setPassword(""); setError(null); }} disabled={busy}>
                    Annuler
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
