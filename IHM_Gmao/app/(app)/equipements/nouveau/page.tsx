"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CRITICALITY_LABEL } from "@/lib/labels";
import type { Equipment, Site } from "@/lib/types";

const EMPTY = { name: "", code: "", site_id: "", category: "", manufacturer: "", model: "", serial_number: "", criticality: "2", commissioned_on: "", notes: "" };

export default function NewEquipmentPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [sites, setSites] = useState<Site[]>([]);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    api<Site[]>("/sites").then(setSites).catch(() => {});
  }, []);

  if (user && user.role !== "admin") {
    return <p className="text-sub">Seul un administrateur peut ajouter des équipements.</p>;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      name: f.name.trim(),
      code: f.code.trim() || null,
      site_id: f.site_id || null,
      category: f.category.trim() || null,
      manufacturer: f.manufacturer.trim() || null,
      model: f.model.trim() || null,
      serial_number: f.serial_number.trim() || null,
      criticality: Number(f.criticality),
      commissioned_on: f.commissioned_on || null,
      notes: f.notes.trim() || null,
    };
    try {
      const created = await api<Equipment>("/equipments", { body });
      router.push(`/equipements/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Ajouter un équipement" subtitle="Un QR code est généré automatiquement pour cette machine." />
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-5">
        <Field label="Nom de la machine" htmlFor="name">
          <input id="name" required value={f.name} onChange={set("name")} className={inputCls} placeholder="Presse à injecter 1" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Code" htmlFor="code" hint="Doit être unique dans votre entreprise.">
            <input id="code" value={f.code} onChange={set("code")} className={inputCls} placeholder="P1" />
          </Field>
          <Field label="Site" htmlFor="site">
            <select id="site" value={f.site_id} onChange={set("site_id")} className={inputCls}>
              <option value="">Aucun site</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Catégorie" htmlFor="cat">
            <input id="cat" value={f.category} onChange={set("category")} className={inputCls} placeholder="Presse, convoyeur, four..." />
          </Field>
          <Field label="Criticité" htmlFor="crit" hint="Impact d'un arrêt sur la production.">
            <select id="crit" value={f.criticality} onChange={set("criticality")} className={inputCls}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {CRITICALITY_LABEL[n]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fabricant" htmlFor="manu">
            <input id="manu" value={f.manufacturer} onChange={set("manufacturer")} className={inputCls} />
          </Field>
          <Field label="Modèle" htmlFor="model">
            <input id="model" value={f.model} onChange={set("model")} className={inputCls} />
          </Field>
          <Field label="Numéro de série" htmlFor="serial">
            <input id="serial" value={f.serial_number} onChange={set("serial_number")} className={inputCls} />
          </Field>
          <Field label="Mise en service" htmlFor="date">
            <input id="date" type="date" value={f.commissioned_on} onChange={set("commissioned_on")} className={inputCls} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes">
          <textarea id="notes" rows={3} value={f.notes} onChange={set("notes")} className={`${inputCls} py-2`} />
        </Field>
        <ErrorNote message={error} />
        <div className="flex gap-3">
          <Button type="submit" disabled={busy} className="min-h-12">
            {busy ? "Création…" : "Créer l'équipement"}
          </Button>
          <Link href="/equipements" className="inline-flex min-h-12 items-center rounded-md px-4 text-sm font-semibold hover:bg-black/5">
            Annuler
          </Link>
        </div>
      </form>
    </>
  );
}
