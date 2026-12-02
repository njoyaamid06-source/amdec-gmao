"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PRIORITY_LABEL } from "@/lib/labels";
import type { Equipment, Habilitation, Priority, UserItem, WorkOrderDetail } from "@/lib/types";

export default function NewWorkOrderPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const router = useRouter();
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [habs, setHabs] = useState<Habilitation[]>([]);
  const [f, setF] = useState({ title: "", description: "", equipment_id: "", priority: "normal" as Priority, assigned_to: "", due_date: "", hab: "", checklist: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Equipment[]>("/equipments?limit=500").then(setEquipments).catch(() => {});
    api<UserItem[]>("/users").then((u) => setUsers(u.filter((x) => x.is_active && x.role !== "requester"))).catch(() => {});
    api<Habilitation[]>("/habilitations").then(setHabs).catch(() => {});
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const wo = await api<WorkOrderDetail>("/work-orders", {
        body: {
          title: f.title.trim(), description: f.description.trim() || null, equipment_id: f.equipment_id || null, priority: f.priority,
          assigned_to: isAdmin ? f.assigned_to || null : null, due_date: f.due_date || null, required_habilitation_id: f.hab || null,
          checklist: f.checklist.split("\n").map((l) => l.trim()).filter(Boolean),
        },
      });
      router.push(`/ordres/${wo.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
      setBusy(false);
    }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Nouvel ordre de travail" subtitle="Intervention corrective créée directement, sans demande préalable." />
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-5">
        <Field label="Titre" htmlFor="title"><input id="title" required value={f.title} onChange={set("title")} className={inputCls} placeholder="Remplacer la courroie du convoyeur" /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Machine" htmlFor="eq">
            <select id="eq" value={f.equipment_id} onChange={set("equipment_id")} className={inputCls}>
              <option value="">Aucune</option>
              {equipments.map((q) => <option key={q.id} value={q.id}>{q.name}{q.code ? ` (${q.code})` : ""}</option>)}
            </select>
          </Field>
          <Field label="Priorité" htmlFor="prio">
            <select id="prio" value={f.priority} onChange={set("priority")} className={inputCls}>
              {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </Field>
          {isAdmin && (
            <Field label="Assigner à" htmlFor="as">
              <select id="as" value={f.assigned_to} onChange={set("assigned_to")} className={inputCls}>
                <option value="">Non assigné</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Échéance" htmlFor="due"><input id="due" type="date" value={f.due_date} onChange={set("due_date")} className={inputCls} /></Field>
          <Field label="Habilitation requise" htmlFor="hab">
            <select id="hab" value={f.hab} onChange={set("hab")} className={inputCls}>
              <option value="">Aucune</option>
              {habs.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" htmlFor="desc"><textarea id="desc" rows={3} value={f.description} onChange={set("description")} className={`${inputCls} py-2`} /></Field>
        <Field label="Checklist" htmlFor="chk" hint="Un point par ligne. Facultatif."><textarea id="chk" rows={4} value={f.checklist} onChange={set("checklist")} className={`${inputCls} py-2`} placeholder={"Consigner l'installation\nRemplacer la pièce\nTester"} /></Field>
        <ErrorNote message={error} />
        <div className="flex gap-3">
          <Button type="submit" disabled={busy} className="min-h-12">{busy ? "Création…" : "Créer l'ordre"}</Button>
          <Link href="/ordres" className="inline-flex min-h-12 items-center rounded-md px-4 text-sm font-semibold hover:bg-black/5">Annuler</Link>
        </div>
      </form>
    </>
  );
}
