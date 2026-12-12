"use client";

import { FormEvent, useEffect, useState } from "react";
import { DeleteButton } from "@/components/DeleteButton";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Site } from "@/lib/types";

export default function SitesPage() {
  const { user } = useAuth();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Site[]>("/sites").then(setSites).catch((e) => setError(e.message));
  }, []);

  if (user && user.role !== "admin") return <p className="text-sub">Seul un administrateur gère les sites.</p>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api<Site>("/sites", { body: { name: name.trim(), address: address.trim() || null } });
      setSites([...(sites ?? []), s].sort((a, b) => a.name.localeCompare(b.name)));
      setName("");
      setAddress("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Sites" subtitle="Les usines ou ateliers où se trouvent vos machines." />
      <div className="grid max-w-4xl gap-8 md:grid-cols-2">
        <section>
          {!sites && !error && <p className="text-sub">Chargement…</p>}
          {sites && sites.length === 0 && <p className="rounded-md border border-dashed border-slate-300 p-6 text-sub">Aucun site pour le moment. Ajoutez le premier avec le formulaire.</p>}
          {sites && sites.length > 0 && (
            <ul className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
              {sites.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <div className="font-semibold">{s.name}</div>
                    {s.address && <div className="text-sm text-sub">{s.address}</div>}
                  </div>
                  <DeleteButton compact label="Supprimer" title={`Supprimer le site « ${s.name} » ?`}
                    message="Possible seulement si aucune machine n'y est rattachée."
                    onConfirm={async () => { await api(`/sites/${s.id}`, { method: "DELETE" }); setSites((l) => (l ?? []).filter((x) => x.id !== s.id)); }} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <form onSubmit={submit} className="flex flex-col gap-4 self-start">
          <h2 className="text-lg font-semibold">Ajouter un site</h2>
          <Field label="Nom du site" htmlFor="name">
            <input id="name" required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Atelier injection" />
          </Field>
          <Field label="Adresse" htmlFor="addr">
            <input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
          </Field>
          <ErrorNote message={error} />
          <Button type="submit" disabled={busy} className="min-h-12 self-start">
            {busy ? "Ajout…" : "Ajouter le site"}
          </Button>
        </form>
      </div>
    </>
  );
}
