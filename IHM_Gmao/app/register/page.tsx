"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { AuthFrame, Button, ErrorNote, Field, inputCls } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ organization_name: "", full_name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(form);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inscription impossible");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Créer l'espace de mon entreprise">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Nom de l'entreprise" htmlFor="org">
          <input id="org" required minLength={2} value={form.organization_name} onChange={set("organization_name")} className={inputCls} />
        </Field>
        <Field label="Votre nom" htmlFor="name">
          <input id="name" required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} className={inputCls} />
        </Field>
        <Field label="Adresse email" htmlFor="email">
          <input id="email" type="email" required autoComplete="username" value={form.email} onChange={set("email")} className={inputCls} />
        </Field>
        <Field label="Mot de passe" htmlFor="password" hint="10 caractères minimum.">
          <input id="password" type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={set("password")} className={inputCls} />
        </Field>
        <ErrorNote message={error} />
        <Button type="submit" disabled={busy} className="min-h-12">
          {busy ? "Création…" : "Créer mon espace"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-sub">
        Déjà un compte ?{" "}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
          Se connecter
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
