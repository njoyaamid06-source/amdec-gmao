"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PriorityBadge, WoStatusBadge } from "@/components/badges";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { KIND_LABEL } from "@/lib/labels";
import type { WorkOrder } from "@/lib/types";

const FILTERS = [
  { key: "", label: "Tous" },
  { key: "open", label: "Ouverts" },
  { key: "in_progress", label: "En cours" },
  { key: "waiting_part", label: "En attente de pièce" },
  { key: "closed", label: "Clôturés" },
];

const COLS = "md:grid-cols-[5rem_minmax(0,1fr)_9.5rem_7rem_9rem_11rem]";
const EDGE: Record<string, string> = { critical: "border-l-red-500", high: "border-l-orange-400", normal: "border-l-transparent", low: "border-l-transparent" };

export default function WorkOrdersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [overdue, setOverdue] = useState(false);
  const [items, setItems] = useState<WorkOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && !isAdmin) setMine(true); // un technicien démarre sur sa propre liste
  }, [user, isAdmin]);

  const [reload, setReload] = useState(0);
  useEffect(() => {
    const again = () => setReload((n) => n + 1);
    window.addEventListener("offline-synced", again);
    return () => window.removeEventListener("offline-synced", again);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams({ limit: "200" });
    if (status) p.set("status", status);
    if (mine) p.set("mine", "true");
    if (overdue) p.set("overdue", "true");
    api<WorkOrder[]>(`/work-orders?${p}`).then((d) => { setItems(d); setError(null); }).catch((e) => setError(e.message));
  }, [status, mine, overdue, reload]);

  const open = (items ?? []).filter((w) => w.status !== "closed" && w.status !== "cancelled");
  const chip = (active: boolean) => `min-h-10 rounded-full px-4 text-sm font-medium transition-colors ${active ? "bg-ink text-white shadow-sm" : "border border-slate-300 bg-white text-ink hover:bg-mist"}`;

  return (
    <>
      <PageHeader
        title="Ordres de travail"
        subtitle={items ? `${items.length} ordre${items.length > 1 ? "s" : ""}` : undefined}
        actions={<Link href="/ordres/nouveau" className="hidden min-h-11 md:inline-flex items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm hover:bg-accentdark"><Icon name="plus" size={17} />Nouvel ordre</Link>}
      />
      {items && (
        <section aria-label="Synthèse" className="mb-4 rounded-2xl bg-gradient-to-br from-nav via-[#12304A] to-[#0F3D3A] p-4 text-white shadow-pop md:hidden">
          <div className="text-sm font-medium text-slate-300">{mine ? "Mes interventions" : "Interventions"}</div>
          <div className="mt-1 text-4xl font-bold tracking-tight">{open.length}<span className="ml-2 text-sm font-medium text-slate-300">ordre{open.length > 1 ? "s" : ""} ouvert{open.length > 1 ? "s" : ""}</span></div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-slate-300">
            <div className="rounded-xl bg-white/10 px-3 py-2"><b className="block text-xl text-white">{items.filter((w) => w.status === "open").length}</b>À faire</div>
            <div className="rounded-xl bg-white/10 px-3 py-2"><b className="block text-xl text-white">{items.filter((w) => w.status === "in_progress").length}</b>En cours</div>
            <div className="rounded-xl bg-red-400/20 px-3 py-2"><b className="block text-xl text-red-200">{items.filter((w) => w.is_overdue).length}</b>En retard</div>
          </div>
        </section>
      )}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&>button]:shrink-0 [&>button]:whitespace-nowrap" role="group" aria-label="Filtres">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setStatus(f.key)} aria-pressed={status === f.key} className={chip(status === f.key)}>{f.label}</button>
        ))}
        <span className="mx-1 hidden w-px bg-line sm:block" />
        <button onClick={() => setMine(!mine)} aria-pressed={mine} className={chip(mine)}>Mes ordres</button>
        <button onClick={() => setOverdue(!overdue)} aria-pressed={overdue} className={chip(overdue)}>En retard</button>
      </div>

      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-danger">{error}</p>}
      {!items && !error && <p className="text-sub">Chargement…</p>}
      {items && items.length === 0 && (
        <div className="rounded-md border border-dashed border-slate-300 p-8">
          <p className="font-medium">Aucun ordre de travail dans cette liste.</p>
          <p className="mt-1 max-w-prose text-sub">Ils se créent depuis une demande d'intervention acceptée, depuis un plan préventif, ou avec le bouton « Nouvel ordre ».</p>
        </div>
      )}
      {items && items.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
          <div className={`hidden ${COLS} items-center gap-4 border-b border-line bg-mist px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-sub md:grid`}>
            <span>N°</span><span>Intervention</span><span>État</span><span>Priorité</span><span>Assigné à</span><span>Échéance</span>
          </div>
          <ul className="divide-y divide-line">
            {items.map((w) => (
              <li key={w.id}>
                <Link href={`/ordres/${w.id}`} className={`relative block border-l-4 px-5 py-3.5 transition-colors hover:bg-mist md:grid ${COLS} md:items-center md:gap-4 ${EDGE[w.priority]}`}>
                  <span className="font-semibold text-sub md:text-ink">OT-{w.number}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{w.title}</span>
                    <span className="block truncate text-sm text-sub">{KIND_LABEL[w.kind]}{w.equipment_name ? ` · ${w.equipment_name}` : ""}</span>
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-2 md:mt-0 md:contents">
                    <span><WoStatusBadge status={w.status} /></span>
                    <span><PriorityBadge priority={w.priority} /></span>
                    <span className="text-sm text-sub md:text-ink">{w.assignee_name ?? "Non assigné"}</span>
                    {w.due_date ? <span className={`text-sm ${w.is_overdue ? "font-semibold text-danger" : "text-sub md:text-ink"}`}>{w.is_overdue ? "En retard · " : ""}{fmtDate(w.due_date)}</span> : <span className="text-sm text-sub">·</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link href="/ordres/nouveau" aria-label="Nouvel ordre" className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-pop active:bg-accentdark md:hidden print:hidden">
        <Icon name="plus" size={26} />
      </Link>
    </>
  );
}
