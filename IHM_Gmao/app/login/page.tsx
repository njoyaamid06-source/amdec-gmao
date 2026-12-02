"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { AuthFrame, Button, ErrorNote, Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { DemoProfile, useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { login, demoLogin, user, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    api<{ enabled: boolean }>("/demo/status", { auth: false }).then((d) => setDemo(d.enabled)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible");
    } finally {
      setBusy(false);
    }
  }

  async function tryDemo(profile: DemoProfile) {
    setBusy(true);
    setError(null);
    try {
      await demoLogin(profile);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "La démonstration est indisponible pour le moment");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Se connecter">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Adresse email" htmlFor="email">
          <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Mot de passe" htmlFor="password">
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        <ErrorNote message={error} />
        <Button type="submit" disabled={busy} className="min-h-12">
          {busy ? "Connexion…" : "Se connecter"}
        </Button>
      </form>
      {demo && (
        <section aria-labelledby="demo-title" className="mt-6 rounded-md border border-line bg-paper p-4">
          <h2 id="demo-title" className="text-base font-semibold">Essayer la démo, sans compte</h2>
          <p className="mt-1 text-sm text-sub">Une entreprise fictive avec ses machines, ses ordres de travail et ses indicateurs. Remise à zéro chaque jour.</p>
          <div className="mt-3 flex flex-col gap-2">
            <Button variant="secondary" type="button" disabled={busy} onClick={() => tryDemo("admin")} className="min-h-12">
              Responsable maintenance (vue complète)
            </Button>
            <Button variant="secondary" type="button" disabled={busy} onClick={() => tryDemo("technician")} className="min-h-12">
              Technicien (ordres de travail, mobile)
            </Button>
            <Button variant="secondary" type="button" disabled={busy} onClick={() => tryDemo("requester")} className="min-h-12">
              Opérateur (demandes d'intervention)
            </Button>
          </div>
        </section>
      )}
      <p className="mt-6 text-sm text-sub">
        Pas encore de compte ?{" "}
        <Link href="/register" className="font-medium text-ink underline underline-offset-4">
          Créer l'espace de mon entreprise
        </Link>
      </p>
      <p className="mt-4 text-sm text-sub">
        <Link href="/confidentialite" className="underline underline-offset-4">Confidentialité</Link>
        {" · "}
        <Link href="/conditions" className="underline underline-offset-4">Conditions d'utilisation</Link>
      </p>
    </AuthFrame>
  );
}
