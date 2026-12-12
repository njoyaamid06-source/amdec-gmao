"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PriorityBadge } from "@/components/badges";
import { Icon, type IconName } from "@/components/Icon";
import { PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WO_STATUS_LABEL } from "@/lib/labels";
import type { Dashboard, WoStatus } from "@/lib/types";

const PERIODS = [{ d: 7, l: "7 jours" }, { d: 30, l: "30 jours" }, { d: 90, l: "90 jours" }, { d: 365, l: "12 mois" }];
const fmt = (n: number | null, unit: string) => (n === null ? "Aucune panne" : `${n.toLocaleString("fr-FR")} ${unit}`);

// une couleur par état, la même dans la barre, la légende et le graphique
const STATUS_COLOR: Record<string, string> = {
  open: "#3B82F6",
  in_progress: "#6366F1",
  waiting_part: "#F59E0B",
  closed: "#10B981",
  cancelled: "#CBD5E1",
};

const TONES = {
  neutral: { chip: "bg-leafsoft text-emerald-700", value: "" },
  bad: { chip: "bg-red-50 text-danger", value: "text-danger" },
  good: { chip: "bg-emerald-50 text-ok", value: "text-ok" },
  info: { chip: "bg-accentsoft text-accent", value: "" },
};

function Tile({ label, value, hint, icon, tone = "neutral" }: { label: string; value: string; hint?: string; icon: IconName; tone?: keyof typeof TONES }) {
  return (
    <div className="rounded-xl border border-line bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm font-medium text-sub">{label}</div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[tone].chip}`}><Icon name={icon} size={18} /></span>
      </div>
      <div className={`mt-3 text-[2rem] font-semibold leading-none tracking-tight tabular-nums ${TONES[tone].value}`}>{value}</div>
      {hint && <div className="mt-2.5 text-sm text-sub">{hint}</div>}
    </div>
  );
}

function Panel({ title, action, className = "", children }: { title: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-line bg-white shadow-card ${className}`}>
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** Anneau : répartition des ordres par état. */
function Donut({ parts, total }: { parts: { key: string; value: number }[]; total: number }) {
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="h-40 w-40 shrink-0" role="img" aria-label={`${total} ordres de travail au total`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="#F1F5F9" strokeWidth="16" />
      {parts.map((p) => {
        const len = (p.value / total) * c;
        const el = <circle key={p.key} cx="70" cy="70" r={r} fill="none" stroke={STATUS_COLOR[p.key] ?? "#94A3B8"} strokeWidth="16" strokeDasharray={`${Math.max(len - 2, 0)} ${c}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />;
        offset += len;
        return el;
      })}
      <text x="70" y="68" textAnchor="middle" className="fill-ink text-[26px] font-semibold">{total}</text>
      <text x="70" y="86" textAnchor="middle" className="fill-slate-500 text-[10px]">ordres</text>
    </svg>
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

  const statuses = (Object.keys(WO_STATUS_LABEL) as WoStatus[]).filter((s) => d?.by_status[s]);
  const total = d ? statuses.reduce((n, s) => n + d.by_status[s], 0) : 0;
  const firstName = user?.full_name?.split(" ")[0];
  const maxFail = d ? Math.max(1, ...d.worst_equipments.map((e) => e.failures)) : 1;

  return (
    <>
      <PageHeader title={firstName ? `Bonjour ${firstName}` : "Tableau de bord"} subtitle={`Indicateurs sur les ${PERIODS.find((p) => p.d === days)?.l ?? days + " jours"} écoulés`}
        actions={<select aria-label="Période" value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${inputCls} w-auto`}>{PERIODS.map((p) => <option key={p.d} value={p.d}>{p.l}</option>)}</select>} />
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-danger">{error}</p>}
      {!d && !error && <p className="text-sub">Chargement…</p>}
      {d && (
        <>
          {d.pending_requests > 0 && (
            <Link href="/demandes" className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-orange-200 bg-accentsoft px-4 py-3 text-orange-950 transition-colors hover:bg-orange-100">
              <span className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-accent shadow-sm"><Icon name="inbox" size={17} /></span><span><strong>{d.pending_requests}</strong> demande{d.pending_requests > 1 ? "s" : ""} d'intervention à traiter</span></span>
              <span className="flex items-center gap-1 text-sm font-semibold text-accent">Voir <Icon name="arrow" size={16} /></span>
            </Link>
          )}
          <section aria-label="Indicateurs" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile icon="trend" label="MTBF" value={fmt(d.mtbf_hours, "h")} hint={`Entre pannes · ${d.failures} panne${d.failures > 1 ? "s" : ""}`} />
            <Tile icon="clock" label="MTTR" value={fmt(d.mttr_hours, "h")} hint={`Réparation · ${d.downtime_hours.toLocaleString("fr-FR")} h d'arrêt`} />
            <Tile icon="alert" label="Ordres en retard" value={String(d.overdue_total)} tone={d.overdue_total > 0 ? "bad" : "good"} hint={`${d.open_orders} ordre${d.open_orders > 1 ? "s" : ""} ouvert${d.open_orders > 1 ? "s" : ""} au total`} />
            <Tile icon="check" label="Préventif à temps" value={d.preventive.rate_pct === null ? "Aucun prévu" : `${d.preventive.rate_pct.toLocaleString("fr-FR")} %`} tone={d.preventive.rate_pct !== null && d.preventive.rate_pct >= 80 ? "good" : "info"} hint={`${d.preventive.done_on_time} sur ${d.preventive.planned} échéances`} />
          </section>

          <div className="grid gap-6 xl:grid-cols-5">
            <Panel title="Ordres de travail en retard" className="xl:col-span-3" action={d.overdue_total > 0 ? <Link href="/ordres" className="text-sm font-medium text-accent hover:underline">Tout voir</Link> : undefined}>
              {d.overdue.length === 0 ? <p className="text-sub">Aucun retard. Tout est à jour.</p> : (
                <ul className="-my-2 divide-y divide-line">
                  {d.overdue.map((o) => (
                    <li key={o.id}>
                      <Link href={`/ordres/${o.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-mist">
                        <span><span className="font-semibold">OT-{o.number}</span> <span className="font-medium">{o.title}</span><span className="block text-sm text-sub">{[o.equipment_name, o.assignee_name ?? "Non assigné"].filter(Boolean).join(" · ")}</span></span>
                        <span className="flex items-center gap-3"><PriorityBadge priority={o.priority} /><span className="min-w-8 text-right text-sm font-semibold text-danger">{o.days_overdue} j</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Ordres de travail par état" className="xl:col-span-2">
              {statuses.length === 0 ? <p className="text-sub">Aucun ordre de travail.</p> : (
                <div className="flex flex-wrap items-center gap-6">
                  <Donut parts={statuses.map((s) => ({ key: s, value: d.by_status[s] }))} total={total} />
                  <ul className="flex min-w-40 flex-1 flex-col gap-2.5 text-sm">
                    {statuses.map((s) => (
                      <li key={s} className="flex items-center gap-2.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s] }} aria-hidden="true" />
                        <span className="flex-1 text-sub">{WO_STATUS_LABEL[s]}</span>
                        <span className="font-semibold">{d.by_status[s]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {d.equipments_down > 0 && <p className="mt-5 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-danger"><Icon name="alert" size={16} /> {d.equipments_down} machine{d.equipments_down > 1 ? "s" : ""} actuellement en panne</p>}
            </Panel>

            <Panel title="Machines les plus touchées" className="xl:col-span-5">
              {d.worst_equipments.length === 0 ? <p className="text-sub">Aucune panne sur cette période.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] text-sm">
                    <thead><tr className="text-left text-xs uppercase tracking-wide text-sub"><th className="pb-2.5 font-medium">Machine</th><th className="pb-2.5 font-medium">Pannes</th><th className="pb-2.5 text-right font-medium">Arrêt cumulé</th><th className="pb-2.5 text-right font-medium">MTTR</th><th className="pb-2.5 text-right font-medium">MTBF</th></tr></thead>
                    <tbody>{d.worst_equipments.map((e) => (
                      <tr key={e.equipment_id} className="border-t border-line">
                        <td className="py-3 font-medium"><Link href={`/equipements/${e.equipment_id}`} className="hover:text-accent hover:underline">{e.equipment_name}</Link></td>
                        <td className="w-56"><span className="flex items-center gap-3"><span className="h-2 flex-1 rounded-full bg-slate-100"><span className="block h-2 rounded-full bg-accent" style={{ width: `${(e.failures / maxFail) * 100}%` }} /></span><span className="w-4 font-semibold">{e.failures}</span></span></td>
                        <td className="text-right">{e.downtime_hours} h</td><td className="text-right">{e.mttr_hours} h</td><td className="text-right">{e.mtbf_hours} h</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
