"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/DeleteButton";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { PRIORITY_LABEL, PRIORITY_STYLE, REQUEST_STATUS_LABEL, REQUEST_STATUS_STYLE } from "@/lib/labels";
import type { AcceptResult, Equipment, Habilitation, InterventionRequest, Priority, UserItem } from "@/lib/types";

const FILTERS = [
  { key: "new", label: "À traiter" },
  { key: "accepted", label: "Acceptées" },
  { key: "rejected", label: "Rejetées" },
  { key: "", label: "Toutes" },
];
const PRIORITIES = Object.keys(PRIORITY_LABEL) as Priority[];
const notifyChanged = () => window.dispatchEvent(new Event("requests-changed"));

export default function RequestsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [filter, setFilter] = useState(isAdmin ? "new" : "");
  const [items, setItems] = useState<InterventionRequest[] | null>(null);
  const [assignees, setAssignees] = useState<UserItem[]>([]);
  const [habilitations, setHabilitations] = useState<Habilitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    () =>
      api<InterventionRequest[]>(`/requests${filter ? `?status=${filter}` : ""}`)
        .then((d) => {
          setItems(d);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [filter],
  );

  useEffect(() => {
    setItems(null);
    load();
  }, [load]);

  useEffect(() => {
    if (!isAdmin) return;
    api<UserItem[]>("/users").then((u) => setAssignees(u.filter((x) => x.is_active && x.role !== "requester"))).catch(() => {});
    api<Habilitation[]>("/habilitations").then(setHabilitations).catch(() => {});
  }, [isAdmin]);

  function done(message: string) {
    setNotice(message);
    notifyChanged();
    load();
  }

  return (
    <>
      <PageHeader
        title="Demandes d'intervention"
        subtitle={isAdmin ? "Les signalements des opérateurs (par QR code) et des demandeurs." : "Vos demandes et leur suite."}
        actions={!isAdmin && <Button onClick={() => setCreating(!creating)}>{creating ? "Fermer" : "Nouvelle demande"}</Button>}
      />

      {notice && (
        <p role="status" className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
          {notice}
        </p>
      )}

      {creating && !isAdmin && (
        <NewRequestForm
          onCreated={() => {
            setCreating(false);
            done("Votre demande est envoyée.");
          }}
        />
      )}

      <div role="group" aria-label="Filtrer par état" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`min-h-11 rounded-md px-4 text-sm font-medium ${filter === f.key ? "bg-nav text-white" : "border border-[#8A948B] bg-white hover:bg-paper"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <ErrorNote message={error} />
      {!items && !error && <p className="text-sub">Chargement…</p>}

      {items && items.length === 0 && (
        <div className="rounded-md border border-dashed border-[#8A948B] p-8">
          <p className="font-medium">{filter === "new" ? "Rien à traiter pour le moment." : "Aucune demande dans cette liste."}</p>
          <p className="mt-1 max-w-prose text-sub">Les signalements arrivent ici dès qu'un opérateur scanne le QR code d'une machine.</p>
        </div>
      )}

      {items && items.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line bg-white">
          {items.map((r) => (
            <RequestRow key={r.id} r={r} isAdmin={!!isAdmin} assignees={assignees} habilitations={habilitations} onDone={done} />
          ))}
        </ul>
      )}
    </>
  );
}

function RequestRow({
  r,
  isAdmin,
  assignees,
  habilitations,
  onDone,
}: {
  r: InterventionRequest;
  isAdmin: boolean;
  assignees: UserItem[];
  habilitations: Habilitation[];
  onDone: (message: string) => void;
}) {
  const [mode, setMode] = useState<null | "accept" | "reject">(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState({ title: `${r.equipment_name} - ${r.description.slice(0, 80)}`, assignee: "", priority: r.priority, due: "", hab: "" });
  const [reason, setReason] = useState("");

  async function accept(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<AcceptResult>(`/requests/${r.id}/accept`, {
        body: { title: a.title.trim() || null, assigned_to: a.assignee || null, priority: a.priority, due_date: a.due || null, required_habilitation_id: a.hab || null },
      });
      onDone(`Ordre de travail OT-${res.work_order_number} créé pour ${r.equipment_name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
      setBusy(false);
    }
  }

  async function removeRequest() {
    await api(`/requests/${r.id}`, { method: "DELETE" });
    onDone("Demande supprimée.");
  }

  async function reject(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/requests/${r.id}/reject`, { body: { reason: reason.trim() } });
      onDone("Demande rejetée.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
      setBusy(false);
    }
  }

  return (
    <li className="px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{r.equipment_name}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-sm ${PRIORITY_STYLE[r.priority]}`}>{PRIORITY_LABEL[r.priority]}</span>
        {r.status !== "new" && <span className={`rounded-full px-2.5 py-0.5 text-sm ${REQUEST_STATUS_STYLE[r.status]}`}>{REQUEST_STATUS_LABEL[r.status]}</span>}
      </div>
      <p className="mt-1.5 whitespace-pre-line">{r.description}</p>
      <p className="mt-1.5 text-sm text-sub">{[r.requester_name, r.requester_contact, timeAgo(r.created_at)].filter(Boolean).join(", ")}</p>
      {r.status === "accepted" && r.work_order_number && <p className="mt-1.5 text-sm font-medium text-ok">Ordre de travail OT-{r.work_order_number} créé</p>}
      {r.status === "rejected" && r.reject_reason && <p className="mt-1.5 text-sm text-sub">Motif : {r.reject_reason}</p>}

      {isAdmin && r.status === "new" && !mode && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={() => setMode("accept")}>Accepter</Button>
          <Button variant="secondary" onClick={() => setMode("reject")}>
            Rejeter
          </Button>
          <DeleteButton compact title="Supprimer cette demande ?" message="Utile pour un doublon ou un signalement fait par erreur. Pour un vrai refus, préférez « Rejeter » : le demandeur voit le motif."
            onConfirm={removeRequest} />
        </div>
      )}
      {isAdmin && r.status === "rejected" && !mode && (
        <div className="mt-2"><DeleteButton compact title="Supprimer cette demande ?" message="Elle disparaîtra aussi de l'historique du demandeur." onConfirm={removeRequest} /></div>
      )}

      {mode === "accept" && (
        <form onSubmit={accept} className="mt-4 flex max-w-2xl flex-col gap-4 rounded-md bg-paper p-4">
          <p className="font-semibold">Créer l'ordre de travail</p>
          <Field label="Titre" htmlFor={`t-${r.id}`}>
            <input id={`t-${r.id}`} value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assigner à" htmlFor={`as-${r.id}`}>
              <select id={`as-${r.id}`} value={a.assignee} onChange={(e) => setA({ ...a, assignee: e.target.value })} className={inputCls}>
                <option value="">Non assigné</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Priorité" htmlFor={`p-${r.id}`}>
              <select id={`p-${r.id}`} value={a.priority} onChange={(e) => setA({ ...a, priority: e.target.value as Priority })} className={inputCls}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Échéance" htmlFor={`d-${r.id}`}>
              <input id={`d-${r.id}`} type="date" value={a.due} onChange={(e) => setA({ ...a, due: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Habilitation requise" htmlFor={`h-${r.id}`}>
              <select id={`h-${r.id}`} value={a.hab} onChange={(e) => setA({ ...a, hab: e.target.value })} className={inputCls}>
                <option value="">Aucune</option>
                {habilitations.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <ErrorNote message={error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Création…" : "Créer l'ordre de travail"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setMode(null)}>
              Annuler
            </Button>
          </div>
        </form>
      )}

      {mode === "reject" && (
        <form onSubmit={reject} className="mt-4 flex max-w-2xl flex-col gap-4 rounded-md bg-paper p-4">
          <Field label="Motif du rejet" htmlFor={`r-${r.id}`} hint="Visible dans l'historique.">
            <textarea id={`r-${r.id}`} required minLength={3} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputCls} py-2`} placeholder="Doublon, hors périmètre..." />
          </Field>
          <ErrorNote message={error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Envoi…" : "Rejeter la demande"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setMode(null)}>
              Annuler
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

function NewRequestForm({ onCreated }: { onCreated: () => void }) {
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [f, setF] = useState({ equipment_id: "", description: "", priority: "normal" as Priority });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Equipment[]>("/equipments?limit=500").then(setEquipments).catch((e) => setError(e.message));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/requests", { body: { equipment_id: f.equipment_id, description: f.description.trim(), priority: f.priority } });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-6 flex max-w-2xl flex-col gap-4 rounded-md border border-line bg-white p-5">
      <h2 className="text-lg font-semibold">Nouvelle demande</h2>
      <Field label="Machine concernée" htmlFor="eq">
        <select id="eq" required value={f.equipment_id} onChange={(e) => setF({ ...f, equipment_id: e.target.value })} className={inputCls}>
          <option value="">Choisir une machine</option>
          {equipments.map((q) => (
            <option key={q.id} value={q.id}>
              {q.name}
              {q.code ? ` (${q.code})` : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Que se passe-t-il ?" htmlFor="desc">
        <textarea id="desc" required minLength={5} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={`${inputCls} py-2`} />
      </Field>
      <Field label="Urgence" htmlFor="prio">
        <select id="prio" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} className={inputCls}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </Field>
      <ErrorNote message={error} />
      <Button type="submit" disabled={busy} className="min-h-12 self-start">
        {busy ? "Envoi…" : "Envoyer la demande"}
      </Button>
    </form>
  );
}
