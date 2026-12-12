"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DeleteButton } from "@/components/DeleteButton";
import { Button, ErrorNote, StatusBadge, inputCls } from "@/components/ui";
import { api, apiBlob } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CRITICALITY_LABEL, STATUS_LABEL } from "@/lib/labels";
import type { Equipment, EquipmentStatus, Site } from "@/lib/types";

export default function EquipmentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === "admin";
  const [eq, setEq] = useState<Equipment | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    api<Equipment>(`/equipments/${id}`)
      .then(async (e) => {
        setEq(e);
        if (e.site_id) api<Site[]>("/sites").then((s) => setSite(s.find((x) => x.id === e.site_id) ?? null)).catch(() => {});
        url = URL.createObjectURL(await apiBlob(`/equipments/${id}/qr.png?base=${encodeURIComponent(window.location.origin)}`));
        setQr(url);
      })
      .catch((e) => setError(e.message));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  async function changeStatus(status: EquipmentStatus) {
    setSaving(true);
    setError(null);
    try {
      setEq(await api<Equipment>(`/equipments/${id}`, { method: "PATCH", body: { status } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Modification impossible");
    } finally {
      setSaving(false);
    }
  }

  if (error && !eq) return <ErrorNote message={error} />;
  if (!eq) return <p className="text-sub">Chargement…</p>;

  const details: [string, string | null][] = [
    ["Code", eq.code],
    ["Site", site?.name ?? null],
    ["Catégorie", eq.category],
    ["Criticité", CRITICALITY_LABEL[eq.criticality]],
    ["Fabricant", eq.manufacturer],
    ["Modèle", eq.model],
    ["Numéro de série", eq.serial_number],
    ["Mise en service", eq.commissioned_on],
  ];

  return (
    <>
      <div className="print:hidden">
        <Link href="/equipements" className="text-sm text-sub underline underline-offset-4">
          Retour aux équipements
        </Link>
        <header className="mb-6 mt-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{eq.name}</h1>
          {isAdmin ? (
            <select aria-label="État de la machine" value={eq.status} disabled={saving} onChange={(e) => changeStatus(e.target.value as EquipmentStatus)} className={`${inputCls} w-auto`}>
              {(Object.keys(STATUS_LABEL) as EquipmentStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          ) : (
            <StatusBadge status={eq.status} />
          )}
        </header>
        <ErrorNote message={error} />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <section className="print:hidden">
          <dl className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
            {details.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-sub">{k}</dt>
                <dd className="text-right font-medium">{v ?? <span className="font-normal text-sub">Non renseigné</span>}</dd>
              </div>
            ))}
          </dl>
          {eq.notes && <p className="mt-4 whitespace-pre-line rounded-xl border border-line bg-white shadow-card p-4">{eq.notes}</p>}
          {isAdmin && (
            <div className="mt-6 border-t border-line pt-4">
              <DeleteButton label="Supprimer cet équipement" title={`Supprimer « ${eq.name} » ?`}
                message="Ses plans préventifs, relevés de compteur et demandes sans suite seront supprimés avec lui. Impossible s'il a déjà des ordres de travail : passez-le alors en « Hors service »."
                onConfirm={async () => { await api(`/equipments/${id}`, { method: "DELETE" }); router.push("/equipements"); }} />
            </div>
          )}
        </section>

        {/* Étiquette à imprimer : seul élément visible à l'impression */}
        <figure className="self-start rounded-md border-2 border-ink bg-white p-6 text-center print:fixed print:inset-0 print:flex print:flex-col print:items-center print:justify-center print:border-0">
          <figcaption className="mb-4">
            <div className="text-2xl font-bold print:text-6xl">{eq.name}</div>
            {eq.code && <div className="mt-1 text-lg text-sub print:text-4xl">{eq.code}</div>}
          </figcaption>
          {qr ? <img src={qr} alt={`QR code de ${eq.name}`} className="mx-auto h-56 w-56 print:h-96 print:w-96" /> : <div className="mx-auto h-56 w-56 bg-paper" />}
          <p className="mt-4 text-base font-medium print:text-3xl">Une panne ? Scannez pour la signaler.</p>
          <Button variant="secondary" onClick={() => window.print()} className="mt-5 print:hidden">
            Imprimer l'étiquette
          </Button>
        </figure>
      </div>
    </>
  );
}
