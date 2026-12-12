"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/DeleteButton";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Equipment, Habilitation, Plan, PlanTemplate, UserItem } from "@/lib/types";

export default function PreventivePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Plan[]>("/preventive-plans").then((d) => { setPlans(d); setError(null); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function generate() {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ created: number }>("/preventive-plans/generate?lead_days=7", { method: "POST" });
      setNotice(r.created ? `${r.created} ordre${r.created > 1 ? "s" : ""} de travail préventif${r.created > 1 ? "s" : ""} créé${r.created > 1 ? "s" : ""}.` : "Aucun plan à échéance dans les 7 prochains jours.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Génération impossible");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(p: Plan) {
    try { await api(`/preventive-plans/${p.id}`, { method: "PATCH", body: { is_active: !p.is_active } }); load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Modification impossible"); }
  }

  return (
    <>
      <PageHeader title="Maintenance préventive" subtitle="Plans récurrents qui génèrent automatiquement des ordres de travail."
        actions={isAdmin && (<><Button variant="secondary" disabled={busy} onClick={generate}>Générer les ordres à venir</Button><Button onClick={() => setCreating(!creating)}>{creating ? "Fermer" : "Nouveau plan"}</Button></>)} />
      {notice && <p role="status" className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">{notice}</p>}
      <ErrorNote message={error} />
      {creating && isAdmin && <NewPlan onCreated={() => { setCreating(false); setNotice("Plan créé."); load(); }} />}

      {!plans && !error && <p className="text-sub">Chargement…</p>}
      {plans && plans.length === 0 && (
        <div className="rounded-md border border-dashed border-slate-300 p-8">
          <p className="font-medium">Aucun plan préventif pour le moment.</p>
          <p className="mt-1 max-w-prose text-sub">Un plan décrit une opération qui revient : graissage tous les 30 jours, vidange toutes les 500 heures de marche. {isAdmin ? "Créez le premier avec « Nouveau plan »." : ""}</p>
        </div>
      )}
      {plans && plans.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
          {plans.map((p) => (
            <li key={p.id} className={`px-4 py-4 ${p.is_active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-sm text-sub"><Link href={`/equipements/${p.equipment_id}`} className="underline underline-offset-4">{p.equipment_name}</Link>{p.assignee_name ? `, ${p.assignee_name}` : ""}</div>
                  <div className="mt-1.5 text-sm">
                    {p.trigger_type === "calendar"
                      ? <>Tous les {p.interval_days} jours, prochaine échéance <strong>{fmtDate(p.next_due_date)}</strong></>
                      : <>Toutes les {p.meter_interval} {p.meter_unit}, compteur actuel <strong>{p.current_meter ?? "non relevé"}{p.current_meter != null ? ` ${p.meter_unit}` : ""}</strong>, dernier entretien à {p.last_done_meter ?? 0} {p.meter_unit}</>}
                  </div>
                  {p.has_open_order && <div className="mt-1 text-sm font-medium text-ok">Un ordre de travail est en cours pour ce plan</div>}
                  {!p.is_active && <div className="mt-1 text-sm text-sub">Plan désactivé</div>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {p.trigger_type === "meter" && p.is_active && <MeterForm plan={p} onSaved={load} />}
                  {isAdmin && <Button variant="quiet" onClick={() => toggle(p)}>{p.is_active ? "Désactiver" : "Réactiver"}</Button>}
                  {isAdmin && <DeleteButton compact title={`Supprimer le plan « ${p.title} » ?`} message="Les ordres de travail déjà générés par ce plan sont conservés. Pour seulement l'arrêter, utilisez « Désactiver »."
                    onConfirm={async () => { await api(`/preventive-plans/${p.id}`, { method: "DELETE" }); setNotice("Plan supprimé."); load(); }} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MeterForm({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    try { await api(`/equipments/${plan.equipment_id}/meter-readings`, { body: { value: Number(v), unit: plan.meter_unit } }); setV(""); onSaved(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Relevé impossible"); }
  }
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <input aria-label={`Relevé compteur (${plan.meter_unit})`} type="number" min={0} step="any" required placeholder={`Relevé (${plan.meter_unit})`} value={v} onChange={(e) => setV(e.target.value)} className={`${inputCls} w-36`} />
      <Button type="submit" variant="secondary">Relever</Button>
      {err && <span role="alert" className="text-sm text-danger">{err}</span>}
    </form>
  );
}

function NewPlan({ onCreated }: { onCreated: () => void }) {
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [habs, setHabs] = useState<Habilitation[]>([]);
  const [templates, setTemplates] = useState<PlanTemplate[]>([]);
  const [f, setF] = useState({ equipment_id: "", title: "", trigger_type: "calendar", interval_days: "30", meter_interval: "500", meter_unit: "h", assigned_to: "", hab: "", checklist: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Equipment[]>("/equipments?limit=500").then(setEquipments).catch(() => {});
    api<UserItem[]>("/users").then((u) => setUsers(u.filter((x) => x.is_active && x.role !== "requester"))).catch(() => {});
    api<Habilitation[]>("/habilitations").then(setHabs).catch(() => {});
    api<PlanTemplate[]>("/plan-templates").then(setTemplates).catch(() => {});
  }, []);

  function applyTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setF({ ...f, title: t.title, trigger_type: t.trigger_type, interval_days: String(t.interval_days ?? 30), meter_interval: String(t.meter_interval ?? 500), meter_unit: t.meter_unit ?? "h", checklist: t.checklist.join("\n") });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const cal = f.trigger_type === "calendar";
    try {
      await api("/preventive-plans", { body: {
        equipment_id: f.equipment_id, title: f.title.trim(), trigger_type: f.trigger_type,
        interval_days: cal ? Number(f.interval_days) : null, meter_interval: cal ? null : Number(f.meter_interval), meter_unit: cal ? null : f.meter_unit.trim(),
        assigned_to: f.assigned_to || null, required_habilitation_id: f.hab || null, checklist: f.checklist.split("\n").map((l) => l.trim()).filter(Boolean),
      } });
      onCreated();
    } catch (err) { setError(err instanceof Error ? err.message : "Création impossible"); setBusy(false); }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form onSubmit={submit} className="mb-6 flex max-w-2xl flex-col gap-4 rounded-xl border border-line bg-white shadow-card p-5">
      <h2 className="text-lg font-semibold">Nouveau plan préventif</h2>
      {templates.length > 0 && (
        <Field label="Partir d'un modèle" htmlFor="tpl" hint="Facultatif. Remplit le formulaire, que vous pouvez ensuite adapter.">
          <select id="tpl" defaultValue="" onChange={(e) => applyTemplate(e.target.value)} className={inputCls}>
            <option value="">Aucun</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="Machine" htmlFor="p-eq"><select id="p-eq" required value={f.equipment_id} onChange={set("equipment_id")} className={inputCls}><option value="">Choisir une machine</option>{equipments.map((q) => <option key={q.id} value={q.id}>{q.name}{q.code ? ` (${q.code})` : ""}</option>)}</select></Field>
      <Field label="Titre" htmlFor="p-title"><input id="p-title" required value={f.title} onChange={set("title")} className={inputCls} placeholder="Graissage mensuel" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Déclenchement" htmlFor="p-trig"><select id="p-trig" value={f.trigger_type} onChange={set("trigger_type")} className={inputCls}><option value="calendar">Calendrier (tous les N jours)</option><option value="meter">Compteur (heures, cycles...)</option></select></Field>
        {f.trigger_type === "calendar"
          ? <Field label="Périodicité (jours)" htmlFor="p-int"><input id="p-int" type="number" min={1} required value={f.interval_days} onChange={set("interval_days")} className={inputCls} /></Field>
          : <div className="grid grid-cols-2 gap-3"><Field label="Tous les" htmlFor="p-mi"><input id="p-mi" type="number" min={1} step="any" required value={f.meter_interval} onChange={set("meter_interval")} className={inputCls} /></Field><Field label="Unité" htmlFor="p-mu"><input id="p-mu" required value={f.meter_unit} onChange={set("meter_unit")} className={inputCls} placeholder="h" /></Field></div>}
        <Field label="Assigner à" htmlFor="p-as"><select id="p-as" value={f.assigned_to} onChange={set("assigned_to")} className={inputCls}><option value="">Non assigné</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></Field>
        <Field label="Habilitation requise" htmlFor="p-hab"><select id="p-hab" value={f.hab} onChange={set("hab")} className={inputCls}><option value="">Aucune</option>{habs.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}</select></Field>
      </div>
      <Field label="Checklist" htmlFor="p-chk" hint="Un point par ligne. Le technicien devra tout cocher pour clôturer."><textarea id="p-chk" rows={4} value={f.checklist} onChange={set("checklist")} className={`${inputCls} py-2`} /></Field>
      <ErrorNote message={error} />
      <Button type="submit" disabled={busy} className="min-h-12 self-start">{busy ? "Création…" : "Créer le plan"}</Button>
    </form>
  );
}
