"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader, Button } from "@/components/ui";
import { api } from "@/lib/api";
import { PRIORITY_LABEL } from "@/lib/labels";
import type { UserItem, WorkOrder } from "@/lib/types";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function monday(d: Date) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const DONE = ["closed", "cancelled"];

export default function PlanningPage() {
  const [start, setStart] = useState(() => monday(new Date()));
  const [orders, setOrders] = useState<WorkOrder[] | null>(null);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const from = iso(days[0]);
  const to = iso(days[6]);

  useEffect(() => { api<UserItem[]>("/users").then((u) => setUsers(u.filter((x) => x.is_active && x.role !== "requester"))).catch(() => {}); }, []);
  useEffect(() => {
    setOrders(null);
    api<WorkOrder[]>(`/work-orders?date_from=${from}&date_to=${to}&limit=500`).then((d) => { setOrders(d); setError(null); }).catch((e) => setError(e.message));
  }, [from, to]);

  const rows = useMemo(() => {
    const list = users.map((u) => ({ id: u.id as string | null, name: u.full_name }));
    if (orders?.some((o) => !o.assigned_to)) list.push({ id: null, name: "Non assigné" });
    return list;
  }, [users, orders]);
  const cell = (uid: string | null, day: string) => (orders ?? []).filter((o) => o.assigned_to === uid && (o.scheduled_for ?? o.due_date) === day);
  const today = iso(new Date());
  const label = `${days[0].toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} au ${days[6].toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`;

  return (
    <>
      <PageHeader title="Planning" subtitle={`Semaine du ${label}`}
        actions={<><Button variant="secondary" onClick={() => setStart(addDays(start, -7))}>Semaine précédente</Button><Button variant="secondary" onClick={() => setStart(monday(new Date()))}>Aujourd'hui</Button><Button variant="secondary" onClick={() => setStart(addDays(start, 7))}>Semaine suivante</Button></>} />
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-danger">{error}</p>}
      {!orders && !error && <p className="text-sub">Chargement…</p>}
      {orders && (
        <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-card">
          <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
            <caption className="sr-only">Ordres de travail de la semaine, par technicien et par jour</caption>
            <thead>
              <tr className="bg-paper">
                <th scope="col" className="w-40 p-2 text-left font-medium">Technicien</th>
                {days.map((d) => <th key={iso(d)} scope="col" className={`p-2 text-left font-medium ${iso(d) === today ? "bg-orange-50 text-accentdark" : ""}`}>{d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id ?? "none"} className="border-t border-line align-top">
                  <th scope="row" className="p-2 text-left font-medium">{r.name}</th>
                  {days.map((d) => (
                    <td key={iso(d)} className={`p-1.5 ${iso(d) === today ? "bg-orange-50/50" : ""}`}>
                      <ul className="flex flex-col gap-1.5">
                        {cell(r.id, iso(d)).map((o) => (
                          <li key={o.id}>
                            <Link href={`/ordres/${o.id}`} className={`block rounded px-2 py-1.5 leading-snug hover:underline ${DONE.includes(o.status) ? "bg-slate-100 text-sub line-through" : o.is_overdue || o.priority === "critical" ? "bg-red-50 text-red-900" : o.kind === "preventive" ? "bg-emerald-50 text-emerald-900" : "bg-blue-50 text-blue-900"}`}>
                              <span className="font-semibold">OT-{o.number}</span> {o.title}
                              <span className="block text-xs opacity-80">{[o.equipment_name, o.priority === "critical" || o.priority === "high" ? PRIORITY_LABEL[o.priority] : null].filter(Boolean).join(", ")}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-sub">Aucun technicien. Créez des comptes dans « Équipe et habilitations ».</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-sub">
        <span><span className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-blue-100 align-middle" />Correctif</span>
        <span><span className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-emerald-100 align-middle" />Préventif</span>
        <span><span className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-red-100 align-middle" />En retard ou critique</span>
        <span>Un ordre apparaît à sa date « Prévu le », sinon à son échéance. Ouvrez-le pour changer le technicien ou la date.</span>
      </p>
    </>
  );
}
