"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader, StatusBadge, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CRITICALITY_LABEL } from "@/lib/labels";
import type { Equipment, Site } from "@/lib/types";

export default function EquipmentsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [items, setItems] = useState<Equipment[] | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [q, setQ] = useState("");
  const [siteId, setSiteId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Site[]>("/sites").then(setSites).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (siteId) params.set("site_id", siteId);
    const timer = setTimeout(() => {
      api<Equipment[]>(`/equipments?${params}`)
        .then((d) => {
          setItems(d);
          setError(null);
        })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, siteId]);

  const siteName = (id: string | null) => sites.find((s) => s.id === id)?.name;
  const filtering = q.trim() !== "" || siteId !== "";

  return (
    <>
      <PageHeader
        title="Équipements"
        subtitle={items ? `${items.length} machine${items.length > 1 ? "s" : ""}` : undefined}
        actions={
          isAdmin && (
            <Link href="/equipements/nouveau" className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-semibold text-white hover:bg-accentdark">
              Ajouter un équipement
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <input aria-label="Rechercher un équipement" placeholder="Rechercher par nom ou code" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} sm:max-w-xs`} />
        {sites.length > 0 && (
          <select aria-label="Filtrer par site" value={siteId} onChange={(e) => setSiteId(e.target.value)} className={`${inputCls} sm:max-w-xs`}>
            <option value="">Tous les sites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-danger">
          {error}
        </p>
      )}
      {!items && !error && <p className="text-sub">Chargement…</p>}

      {items && items.length === 0 && (
        <div className="rounded-md border border-dashed border-slate-300 p-8">
          <p className="font-medium">{filtering ? "Aucun équipement ne correspond à votre recherche." : "Aucun équipement pour le moment."}</p>
          {!filtering && (
            <p className="mt-1 max-w-prose text-sub">
              Chaque machine reçoit un QR code à coller dessus : vos opérateurs le scannent pour signaler une panne, sans compte.
              {isAdmin ? " Commencez par ajouter votre première machine." : " Demandez à votre administrateur d'ajouter les machines."}
            </p>
          )}
        </div>
      )}

      {items && items.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
          {items.map((e) => (
            <li key={e.id}>
              <Link href={`/equipements/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-paper">
                <div className="min-w-0">
                  <div className="font-semibold">{e.name}</div>
                  <div className="text-sm text-sub">{[e.code, siteName(e.site_id), e.category].filter(Boolean).join(", ") || "Sans détail"}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-sub">Criticité {CRITICALITY_LABEL[e.criticality]?.toLowerCase()}</span>
                  <StatusBadge status={e.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
