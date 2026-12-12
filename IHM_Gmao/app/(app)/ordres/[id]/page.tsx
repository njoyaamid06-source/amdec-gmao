"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { PriorityBadge, WoStatusBadge } from "@/components/badges";
import { DeleteButton } from "@/components/DeleteButton";
import { Fold } from "@/components/Fold";
import { Icon } from "@/components/Icon";
import { Button, ErrorNote, Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtMinutes } from "@/lib/format";
import { KIND_LABEL, PRIORITY_LABEL } from "@/lib/labels";
import type { Priority, UserItem, WoStatus, WorkOrderDetail } from "@/lib/types";

interface Action { to: WoStatus; label: string; adminOnly?: boolean; primary?: boolean }
const ACTIONS: Record<WoStatus, Action[]> = {
  open: [{ to: "in_progress", label: "Démarrer", primary: true }, { to: "waiting_part", label: "En attente de pièce" }, { to: "cancelled", label: "Annuler l'ordre", adminOnly: true }],
  in_progress: [{ to: "closed", label: "Clôturer", primary: true }, { to: "waiting_part", label: "En attente de pièce" }, { to: "cancelled", label: "Annuler l'ordre", adminOnly: true }],
  waiting_part: [{ to: "in_progress", label: "Reprendre", primary: true }, { to: "cancelled", label: "Annuler l'ordre", adminOnly: true }],
  closed: [{ to: "open", label: "Rouvrir", adminOnly: true }],
  cancelled: [{ to: "open", label: "Rouvrir", adminOnly: true }],
};

export default function WorkOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === "admin";
  const [wo, setWo] = useState<WorkOrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [users, setUsers] = useState<UserItem[]>([]);

  const load = useCallback(() => api<WorkOrderDetail>(`/work-orders/${id}`).then(setWo).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { window.addEventListener("offline-synced", load); return () => window.removeEventListener("offline-synced", load); }, [load]);
  useEffect(() => {
    if (isAdmin) api<UserItem[]>("/users").then((u) => setUsers(u.filter((x) => x.is_active && x.role !== "requester"))).catch(() => {});
  }, [isAdmin]);

  /** Exécute un appel qui renvoie l'ordre mis à jour. */
  async function run(fn: () => Promise<WorkOrderDetail>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      setWo(await fn());
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const post = (path: string, body: unknown) => run(() => api<WorkOrderDetail>(`/work-orders/${id}${path}`, { body }));

  if (!wo) return error ? <ErrorNote message={error} /> : <p className="text-sub">Chargement…</p>;

  const locked = wo.status === "closed" || wo.status === "cancelled";
  const notMine = !isAdmin && wo.assigned_to !== null && wo.assigned_to !== user?.id;
  const canWork = !locked && !notMine;
  const actions = ACTIONS[wo.status].filter((a) => isAdmin || !a.adminOnly);

  return (
    <>
      <Link href="/ordres" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-sub underline underline-offset-4"><Icon name="back" size={16} />Retour aux ordres de travail</Link>
      <header className="mb-5 mt-1 rounded-2xl bg-gradient-to-br from-nav via-[#12304A] to-[#0F3D3A] p-4 text-white shadow-pop md:mt-3 md:rounded-none md:bg-none md:p-0 md:text-ink md:shadow-none">
        <div className="text-sm text-slate-300 md:text-sub">OT-{wo.number} · {KIND_LABEL[wo.kind]}</div>
        <h1 className="mt-1 text-xl font-semibold leading-snug md:text-2xl">{wo.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-2">
          <WoStatusBadge status={wo.status} />
          <PriorityBadge priority={wo.priority} />
          {wo.is_overdue && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-sm text-danger">En retard</span>}
        </div>
        <div className="mt-3 flex flex-col gap-1.5 text-sm text-slate-300 md:hidden">
          {wo.equipment_name && <span className="flex items-center gap-2"><Icon name="cog" size={16} />{wo.equipment_name}</span>}
          {wo.due_date && <span className="flex items-center gap-2"><Icon name="clock" size={16} />Échéance {fmtDate(wo.due_date)}</span>}
        </div>
      </header>

      {notMine && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-amber-900">Cet ordre est assigné à {wo.assignee_name}. Vous pouvez le consulter, pas le modifier.</p>}
      <ErrorNote message={error} />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        {/* Sur téléphone : les actions d'abord, puis le contenu, puis la fiche. Sur ordinateur : contenu à gauche, actions et fiche à droite. */}
        <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
          {!notMine && actions.length > 0 && !closing && (
            <div className="flex flex-col gap-2">
              {actions.map((a) => (
                <Button key={a.to} variant={a.primary ? "primary" : "secondary"} disabled={busy} className="min-h-12"
                  onClick={() => (a.to === "closed" ? setClosing(true) : post("/status", { status: a.to }))}>{a.label}</Button>
              ))}
            </div>
          )}
          {closing && (
            <CloseForm failure={wo.is_failure} busy={busy} onCancel={() => setClosing(false)}
              onClose={async (downtime, comment) => { if (await post("/status", { status: "closed", downtime_minutes: downtime, closing_comment: comment || null })) setClosing(false); }} />
          )}

        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {wo.description && <p className="whitespace-pre-line rounded-xl border border-line bg-white shadow-card p-4">{wo.description}</p>}

          <Fold icon="check" title="Checklist" meta={wo.checklist.length ? `${wo.checklist.filter((c) => c.is_done).length}/${wo.checklist.length}` : undefined} defaultOpen>
            {wo.checklist.length === 0 && <p className="text-sub">Aucun point.</p>}
            <ul>
              {wo.checklist.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-12 items-center gap-3">
                    <input type="checkbox" checked={c.is_done} disabled={!canWork || busy} className="h-6 w-6 accent-[#C2410C]"
                      onChange={(e) => {
                        const v = e.target.checked;
                        // affichage immédiat, puis confirmation par le serveur (retour en arrière si refus)
                        setWo((w) => (w ? { ...w, checklist: w.checklist.map((x) => (x.id === c.id ? { ...x, is_done: v } : x)) } : w));
                        run(() => api<WorkOrderDetail>(`/work-orders/${id}/checklist/${c.id}`, { method: "PATCH", body: { is_done: v } })).then((ok) => { if (!ok) load(); });
                      }} />
                    <span className={`flex-1 ${c.is_done ? "text-sub line-through" : ""}`}>{c.label}</span>
                    {canWork && <button type="button" disabled={busy} className="min-h-11 px-2 text-sm text-sub underline underline-offset-4"
                      onClick={(ev) => { ev.preventDefault(); run(() => api<WorkOrderDetail>(`/work-orders/${id}/checklist/${c.id}`, { method: "DELETE" })); }}>Retirer</button>}
                  </label>
                </li>
              ))}
            </ul>
            {canWork && <AddLine label="Ajouter un point" placeholder="Nouveau point de checklist" onAdd={(v) => post("/checklist", { label: v })} />}
          </Fold>

          <Fold icon="clock" title="Temps passé" meta={fmtMinutes(wo.total_minutes)}>
            <ul className="divide-y divide-line">
              {wo.time_entries.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{t.user_name}{t.note ? `, ${t.note}` : ""}</span>
                  <span className="flex items-center gap-2"><span className="font-medium">{fmtMinutes(t.minutes)}</span>
                    {canWork && (isAdmin || t.user_id === user?.id) && <button type="button" disabled={busy} className="min-h-11 px-2 text-sub underline underline-offset-4"
                      onClick={() => run(() => api<WorkOrderDetail>(`/work-orders/${id}/time/${t.id}`, { method: "DELETE" }))}>Retirer</button>}</span></li>
              ))}
            </ul>
            {canWork && <TimeForm busy={busy} onAdd={(minutes, note) => post("/time", { minutes, note: note || null })} />}
          </Fold>

          <Fold icon="cog" title="Pièces utilisées" meta={wo.parts.length || undefined}>
            {wo.parts.length === 0 && <p className="text-sub">Aucune pièce.</p>}
            <ul className="divide-y divide-line">
              {wo.parts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>{p.label} <span className="text-sub">× {p.quantity}{p.unit ? ` ${p.unit}` : ""}</span></span>
                  {canWork && <button className="min-h-11 px-2 text-sub underline underline-offset-4" onClick={() => run(() => api<WorkOrderDetail>(`/work-orders/${id}/parts/${p.id}`, { method: "DELETE" }))}>Retirer</button>}
                </li>
              ))}
            </ul>
            {canWork && <AddLine label="Ajouter une pièce" placeholder="Joint torique 40 mm" onAdd={(v) => post("/parts", { label: v, quantity: 1 })} />}
          </Fold>

          {locked && wo.closing_comment && (
            <section className="rounded-xl border border-line bg-white shadow-card p-4"><h2 className="mb-1 font-semibold">Commentaire de clôture</h2><p className="whitespace-pre-line">{wo.closing_comment}</p></section>
          )}
        </div>

        <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-2">
          <Fold icon="user" title="Informations" defaultOpen={false}>
          <dl className="-mx-1 divide-y divide-line text-sm">
            {([
              ["Machine", wo.equipment_name],
              ["Assigné à", wo.assignee_name ?? "Non assigné"],
              ["Échéance", fmtDate(wo.due_date) || null],
              ["Prévu le", fmtDate(wo.scheduled_for) || null],
              ["Démarré", wo.started_at ? new Date(wo.started_at).toLocaleString("fr-FR") : null],
              ["Clôturé", wo.closed_at ? new Date(wo.closed_at).toLocaleString("fr-FR") : null],
              ["Arrêt machine", wo.downtime_minutes != null ? fmtMinutes(wo.downtime_minutes) : null],
              ["Compte comme panne", wo.is_failure ? "Oui" : "Non"],
            ] as [string, string | null][]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 px-3 py-2.5"><dt className="text-sub">{k}</dt><dd className="text-right font-medium">{v ?? <span className="font-normal text-sub">-</span>}</dd></div>
            ))}
          </dl>
          </Fold>

          {isAdmin && !locked && (
            editing ? (
              <EditForm wo={wo} users={users} busy={busy} onCancel={() => setEditing(false)}
                onSave={async (body) => { if (await run(() => api<WorkOrderDetail>(`/work-orders/${id}`, { method: "PATCH", body }))) setEditing(false); }} />
            ) : (
              <Button variant="secondary" onClick={() => setEditing(true)}>Modifier l'assignation et les dates</Button>
            )
          )}
          {isAdmin && (wo.status === "open" || wo.status === "cancelled") && wo.total_minutes === 0 && (
            <DeleteButton label="Supprimer l'ordre" title={`Supprimer l'ordre OT-${wo.number} ?`}
              message="À réserver à un ordre créé par erreur. Si une demande d'intervention en est à l'origine, elle redevient « à traiter ». Un ordre démarré ou clôturé fait partie de l'historique et ne se supprime pas : annulez-le."
              onConfirm={async () => { await api(`/work-orders/${id}`, { method: "DELETE" }); window.dispatchEvent(new Event("requests-changed")); router.push("/ordres"); }} />
          )}
        </div>
      </div>
    </>
  );
}

function AddLine({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (v.trim() && (await onAdd(v.trim()))) setV("");
  }
  return (
    <form onSubmit={submit} className="mt-3 flex gap-2">
      <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className={inputCls} />
      <Button type="submit" variant="secondary" className="shrink-0">Ajouter</Button>
    </form>
  );
}

function TimeForm({ busy, onAdd }: { busy: boolean; onAdd: (minutes: number, note: string) => Promise<boolean> }) {
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await onAdd(Number(minutes), note.trim())) { setMinutes(""); setNote(""); }
  }
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
      <Field label="Minutes" htmlFor="min"><input id="min" type="number" min={1} max={1440} required value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${inputCls} w-28`} /></Field>
      <div className="min-w-40 flex-1"><Field label="Note (facultatif)" htmlFor="tnote"><input id="tnote" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field></div>
      <Button type="submit" variant="secondary" disabled={busy}>Ajouter du temps</Button>
    </form>
  );
}

function CloseForm({ failure, busy, onClose, onCancel }: { failure: boolean; busy: boolean; onClose: (downtime: number | null, comment: string) => void; onCancel: () => void }) {
  const [downtime, setDowntime] = useState("");
  const [comment, setComment] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onClose(downtime === "" ? null : Number(downtime), comment.trim()); }} className="flex flex-col gap-4 rounded-md border-2 border-ink bg-white p-4">
      <h2 className="font-semibold">Clôturer l'ordre</h2>
      {failure && <Field label="Durée d'arrêt de la machine (minutes)" htmlFor="down" hint="Sert au calcul du MTTR et du MTBF."><input id="down" type="number" min={0} value={downtime} onChange={(e) => setDowntime(e.target.value)} className={inputCls} /></Field>}
      <Field label="Commentaire" htmlFor="cc"><textarea id="cc" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} className={`${inputCls} py-2`} placeholder="Ce qui a été fait, cause trouvée..." /></Field>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>Clôturer</Button><Button type="button" variant="quiet" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}

function EditForm({ wo, users, busy, onSave, onCancel }: { wo: WorkOrderDetail; users: UserItem[]; busy: boolean; onSave: (b: Record<string, unknown>) => void; onCancel: () => void }) {
  const [f, setF] = useState({ assigned_to: wo.assigned_to ?? "", due_date: wo.due_date ?? "", scheduled_for: wo.scheduled_for ?? "", priority: wo.priority });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ assigned_to: f.assigned_to || null, due_date: f.due_date || null, scheduled_for: f.scheduled_for || null, priority: f.priority }); }} className="flex flex-col gap-4 rounded-xl border border-line bg-white shadow-card p-4">
      <Field label="Assigner à" htmlFor="e-as">
        <select id="e-as" value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })} className={inputCls}>
          <option value="">Non assigné</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
      </Field>
      <Field label="Échéance" htmlFor="e-due"><input id="e-due" type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} className={inputCls} /></Field>
      <Field label="Prévu le" htmlFor="e-sch"><input id="e-sch" type="date" value={f.scheduled_for} onChange={(e) => setF({ ...f, scheduled_for: e.target.value })} className={inputCls} /></Field>
      <Field label="Priorité" htmlFor="e-pr">
        <select id="e-pr" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} className={inputCls}>
          {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
      </Field>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>Enregistrer</Button><Button type="button" variant="quiet" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}
