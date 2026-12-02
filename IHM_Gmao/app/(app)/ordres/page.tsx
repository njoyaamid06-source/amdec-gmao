"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PriorityBadge, WoStatusBadge } from "@/components/badges";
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

  const chip = (active: boolean) => `min-h-11 rounded-md px-4 text-sm font-medium ${active ? "bg-nav text-white" : "border border-[#8A948B] bg-white hover:bg-paper"}`;

  return (
    <>
      <PageHeader
        title="Ordres de travail"
        subtitle={items ? `${items.length} ordre${items.length > 1 ? "s" : ""}` : undefined}
        actions={<Link href="/ordres/nouveau" className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-semibold text-white hover:bg-accentdark">Nouvel ordre</Link>}
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtres">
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
        <div className="rounded-md border border-dashed border-[#8A948B] p-8">
          <p className="font-medium">Aucun ordre de travail dans cette liste.</p>
          <p className="mt-1 max-w-prose text-sub">Ils se créent depuis une demande d'intervention acceptée, depuis un plan préventif, ou avec le bouton « Nouvel ordre ».</p>
        </div>
      )}
      {items && items.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line bg-white">
          {items.map((w) => (
            <li key={w.id}>
              <Link href={`/ordres/${w.id}`} className="block px-4 py-3.5 hover:bg-paper">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">OT-{w.number}</span>
                  <span className="font-medium">{w.title}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-sub">
                  <WoStatusBadge status={w.status} />
                  <PriorityBadge priority={w.priority} />
                  <span>{KIND_LABEL[w.kind]}</span>
                  {w.equipment_name && <span>{w.equipment_name}</span>}
                  <span>{w.assignee_name ?? "Non assigné"}</span>
                  {w.due_date && <span className={w.is_overdue ? "font-semibold text-danger" : ""}>{w.is_overdue ? "En retard, " : "Échéance "}{fmtDate(w.due_date)}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
