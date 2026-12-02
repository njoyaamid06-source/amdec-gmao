"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PriorityBadge } from "@/components/badges";
import { PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WO_STATUS_LABEL } from "@/lib/labels";
import type { Dashboard, WoStatus } from "@/lib/types";

const PERIODS = [{ d: 7, l: "7 jours" }, { d: 30, l: "30 jours" }, { d: 90, l: "90 jours" }, { d: 365, l: "12 mois" }];
const fmt = (n: number | null, unit: string) => (n === null ? "Aucune panne" : `${n.toLocaleString("fr-FR")} ${unit}`);

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" | "good" }) {
  return (
    <div className="rounded-md border border-line bg-white p-4">
      <div className="text-sm text-sub">{label}</div>
      <div className={`mt-1.5 text-3xl font-semibold ${tone === "bad" ? "text-danger" : tone === "good" ? "text-ok" : ""}`}>{value}</div>
      {hint && <div className="mt-1 text-sm text-sub">{hint}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && user.role !== "admin") return;
    setD(null);
    api<Dashboard>(`/dashboard?days=${days}`).then((x) => { setD(x); setError(null); }).catch((e) => setError(e.message));
  }, [days, user]);

  if (user && user.role !== "admin") return <p className="text-sub">Le tableau de bord est réservé à l'administrateur.</p>;

  const maxStatus = d ? Math.max(1, ...Object.values(d.by_status)) : 1;
  const statuses = (Object.keys(WO_STATUS_LABEL) as WoStatus[]).filter((s) => d?.by_status[s]);

  return (
    <>
      <PageHeader title="Tableau de bord" subtitle={`Indicateurs sur les ${PERIODS.find((p) => p.d === days)?.l ?? days + " jours"} écoulés`}
        actions={<select aria-label="Période" value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${inputCls} w-auto`}>{PERIODS.map((p) => <option key={p.d} value={p.d}>{p.l}</option>)}</select>} />
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-danger">{error}</p>}
      {!d && !error && <p className="text-sub">Chargement…</p>}
      {d && (
        <>
          {d.pending_requests > 0 && (
            <Link href="/demandes" className="mb-5 flex items-center justify-between rounded-md bg-orange-50 px-4 py-3 text-orange-900 hover:bg-orange-100">
              <span><strong>{d.pending_requests}</strong> demande{d.pending_requests > 1 ? "s" : ""} d'intervention à traiter</span><span className="underline underline-offset-4">Voir</span>
            </Link>
          )}
          <section aria-label="Indicateurs" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile label="MTBF (temps moyen entre pannes)" value={fmt(d.mtbf_hours, "h")} hint={`${d.failures} panne${d.failures > 1 ? "s" : ""} sur la période`} />
            <Tile label="MTTR (temps moyen de réparation)" value={fmt(d.mttr_hours, "h")} hint={`${d.downtime_hours.toLocaleString("fr-FR")} h d'arrêt cumulé`} />
            <Tile label="Ordres en retard" value={String(d.overdue_total)} tone={d.overdue_total > 0 ? "bad" : "good"} hint={`${d.open_orders} ordre${d.open_orders > 1 ? "s" : ""} ouvert${d.open_orders > 1 ? "s" : ""} au total`} />
            <Tile label="Préventif réalisé à temps" value={d.preventive.rate_pct === null ? "Aucun prévu" : `${d.preventive.rate_pct.toLocaleString("fr-FR")} %`} tone={d.preventive.rate_pct !== null && d.preventive.rate_pct >= 80 ? "good" : undefined} hint={`${d.preventive.done_on_time} sur ${d.preventive.planned} échéances`} />
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-md border border-line bg-white p-4">
              <h2 className="mb-3 font-semibold">Ordres de travail en retard</h2>
              {d.overdue.length === 0 ? <p className="text-sub">Aucun retard. Tout est à jour.</p> : (
                <ul className="divide-y divide-line">
                  {d.overdue.map((o) => (
                    <li key={o.id}>
                      <Link href={`/ordres/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-paper">
                        <span><span className="font-semibold">OT-{o.number}</span> {o.title}<span className="block text-sm text-sub">{[o.equipment_name, o.assignee_name ?? "Non assigné"].filter(Boolean).join(", ")}</span></span>
                        <span className="flex items-center gap-2"><PriorityBadge priority={o.priority} /><span className="font-semibold text-danger">{o.days_overdue} j</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-md border border-line bg-white p-4">
              <h2 className="mb-3 font-semibold">Machines les plus touchées</h2>
              {d.worst_equipments.length === 0 ? <p className="text-sub">Aucune panne sur cette période.</p> : (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-sub"><th className="py-1.5 font-medium">Machine</th><th className="font-medium">Pannes</th><th className="font-medium">Arrêt</th><th className="font-medium">MTTR</th></tr></thead>
                  <tbody>{d.worst_equipments.map((e) => (
                    <tr key={e.equipment_id} className="border-t border-line"><td className="py-2.5 font-medium"><Link href={`/equipements/${e.equipment_id}`} className="underline underline-offset-4">{e.equipment_name}</Link></td><td>{e.failures}</td><td>{e.downtime_hours} h</td><td>{e.mttr_hours} h</td></tr>
                  ))}</tbody>
                </table>
              )}
            </section>

            <section className="rounded-md border border-line bg-white p-4 xl:col-span-2">
              <h2 className="mb-3 font-semibold">Ordres de travail par état</h2>
              {statuses.length === 0 ? <p className="text-sub">Aucun ordre de travail.</p> : (
                <ul className="flex flex-col gap-2.5">
                  {statuses.map((s) => (
                    <li key={s} className="grid grid-cols-[10rem_1fr_2.5rem] items-center gap-3 text-sm">
                      <span>{WO_STATUS_LABEL[s]}</span>
                      <span className="h-3 rounded-sm bg-paper"><span className="block h-3 rounded-sm bg-nav" style={{ width: `${(d.by_status[s] / maxStatus) * 100}%` }} /></span>
                      <span className="text-right font-semibold">{d.by_status[s]}</span>
                    </li>
                  ))}
                </ul>
              )}
              {d.equipments_down > 0 && <p className="mt-4 text-sm text-danger">{d.equipments_down} machine{d.equipments_down > 1 ? "s" : ""} actuellement en panne.</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
