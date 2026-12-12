"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/DeleteButton";
import { Button, ErrorNote, Field, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import type { Habilitation, Role, UserFull } from "@/lib/types";

export default function TeamPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserFull[] | null>(null);
  const [habs, setHabs] = useState<Habilitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    api<UserFull[]>("/users").then(setUsers).catch((e) => setError(e.message));
    api<Habilitation[]>("/habilitations").then(setHabs).catch(() => {});
  }, []);
  useEffect(() => { if (user?.role === "admin") load(); }, [user, load]);

  if (user && user.role !== "admin") return <p className="text-sub">Seul un administrateur gère l'équipe.</p>;

  async function patch(u: UserFull, body: Record<string, unknown>, msg: string) {
    setError(null);
    try { await api(`/users/${u.id}`, { method: "PATCH", body }); setNotice(msg); load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Modification impossible"); }
  }

  return (
    <>
      <PageHeader title="Équipe et habilitations" subtitle="Comptes des techniciens et demandeurs, et leurs habilitations."
        actions={<Button onClick={() => setOpen(!open)}>{open ? "Fermer" : "Ajouter une personne"}</Button>} />
      {notice && <p role="status" className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">{notice}</p>}
      <ErrorNote message={error} />
      {open && <NewUser onCreated={(n) => { setOpen(false); setNotice(`Compte créé pour ${n}. Communiquez-lui son mot de passe initial.`); load(); }} />}

      {!users && !error && <p className="text-sub">Chargement…</p>}
      {users && (
        <ul className="mb-10 divide-y divide-line rounded-xl border border-line bg-white shadow-card">
          {users.map((u) => (
            <li key={u.id} className={`px-4 py-4 ${u.is_active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{u.full_name}{u.id === user?.id && <span className="ml-2 text-sm font-normal text-sub">(vous)</span>}</div>
                  <div className="text-sm text-sub">{u.email}{!u.is_active ? ", compte désactivé" : ""}</div>
                </div>
                {u.id !== user?.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select aria-label={`Rôle de ${u.full_name}`} value={u.role} onChange={(e) => patch(u, { role: e.target.value }, "Rôle modifié.")} className={`${inputCls} w-auto`}>
                      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                    <Button variant="secondary" onClick={() => patch(u, { is_active: !u.is_active }, u.is_active ? "Compte désactivé." : "Compte réactivé.")}>{u.is_active ? "Désactiver" : "Réactiver"}</Button>
                  </div>
                )}
              </div>
              {u.role !== "requester" && <UserHabs u={u} habs={habs} onChanged={load} onError={setError} />}
            </li>
          ))}
        </ul>
      )}

      <Catalog habs={habs} onChanged={load} />
    </>
  );
}

function UserHabs({ u, habs, onChanged, onError }: { u: UserFull; habs: Habilitation[]; onChanged: () => void; onError: (m: string | null) => void }) {
  const [hid, setHid] = useState("");
  const [exp, setExp] = useState("");
  const free = habs.filter((h) => !u.habilitations.some((x) => x.habilitation_id === h.id));
  const today = new Date().toISOString().slice(0, 10);

  async function grant(e: FormEvent) {
    e.preventDefault();
    onError(null);
    try { await api(`/users/${u.id}/habilitations/${hid}`, { method: "PUT", body: { expires_on: exp || null } }); setHid(""); setExp(""); onChanged(); }
    catch (x) { onError(x instanceof Error ? x.message : "Action impossible"); }
  }
  async function revoke(id: string) {
    try { await api(`/users/${u.id}/habilitations/${id}`, { method: "DELETE" }); onChanged(); }
    catch (x) { onError(x instanceof Error ? x.message : "Action impossible"); }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        {u.habilitations.length === 0 && <span className="text-sm text-sub">Aucune habilitation</span>}
        {u.habilitations.map((h) => {
          const expired = !!h.expires_on && h.expires_on < today;
          return (
            <span key={h.habilitation_id} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-3 pr-1 text-sm ${expired ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}>
              {h.code}{h.expires_on ? `, ${expired ? "expirée le" : "jusqu'au"} ${fmtDate(h.expires_on)}` : ""}
              <button aria-label={`Retirer ${h.label}`} onClick={() => revoke(h.habilitation_id)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-black/10">×</button>
            </span>
          );
        })}
      </div>
      {free.length > 0 && (
        <form onSubmit={grant} className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Accorder une habilitation" htmlFor={`g-${u.id}`}>
            <select id={`g-${u.id}`} required value={hid} onChange={(e) => setHid(e.target.value)} className={`${inputCls} w-auto min-w-48`}>
              <option value="">Choisir</option>
              {free.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
          </Field>
          <Field label="Valable jusqu'au (facultatif)" htmlFor={`e-${u.id}`}><input id={`e-${u.id}`} type="date" value={exp} onChange={(e) => setExp(e.target.value)} className={`${inputCls} w-auto`} /></Field>
          <Button type="submit" variant="secondary">Accorder</Button>
        </form>
      )}
    </div>
  );
}

function NewUser({ onCreated }: { onCreated: (name: string) => void }) {
  const [f, setF] = useState({ full_name: "", email: "", role: "technician" as Role, password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await api("/users", { body: { ...f, full_name: f.full_name.trim() } }); onCreated(f.full_name.trim()); }
    catch (x) { setError(x instanceof Error ? x.message : "Création impossible"); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="mb-6 flex max-w-2xl flex-col gap-4 rounded-xl border border-line bg-white shadow-card p-5">
      <h2 className="text-lg font-semibold">Nouveau compte</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom complet" htmlFor="u-name"><input id="u-name" required minLength={2} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} className={inputCls} /></Field>
        <Field label="Adresse email" htmlFor="u-mail"><input id="u-mail" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Rôle" htmlFor="u-role"><select id="u-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} className={inputCls}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        <Field label="Mot de passe initial" htmlFor="u-pw" hint="10 caractères minimum."><input id="u-pw" type="text" required minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className={inputCls} autoComplete="off" /></Field>
      </div>
      <ErrorNote message={error} />
      <Button type="submit" disabled={busy} className="min-h-12 self-start">{busy ? "Création…" : "Créer le compte"}</Button>
    </form>
  );
}

function Catalog({ habs, onChanged }: { habs: Habilitation[]; onChanged: () => void }) {
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try { await api("/habilitations", { body: { code: code.trim(), label: label.trim() } }); setCode(""); setLabel(""); onChanged(); }
    catch (x) { setError(x instanceof Error ? x.message : "Création impossible"); }
  }
  return (
    <section className="max-w-2xl">
      <h2 className="mb-1 text-lg font-semibold">Catalogue des habilitations</h2>
      <p className="mb-3 text-sub">Les habilitations de votre entreprise : électrique, CACES, soudure... Elles servent à bloquer l'assignation d'un ordre à quelqu'un qui n'a pas le droit de l'effectuer.</p>
      {habs.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line bg-white shadow-card">{habs.map((h) => <li key={h.id} className="flex items-center gap-3 px-4 py-2.5"><span className="w-24 font-semibold">{h.code}</span><span className="flex-1">{h.label}</span>
        <DeleteButton compact title={`Supprimer l'habilitation ${h.code} ?`} message="Elle sera aussi retirée des personnes qui l'ont. Impossible si un plan ou un ordre l'exige encore."
          onConfirm={async () => { await api(`/habilitations/${h.id}`, { method: "DELETE" }); onChanged(); }} /></li>)}</ul>}
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="Code" htmlFor="h-code"><input id="h-code" required value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} w-32`} placeholder="ELEC" /></Field>
        <div className="min-w-48 flex-1"><Field label="Intitulé" htmlFor="h-label"><input id="h-label" required value={label} onChange={(e) => setLabel(e.target.value)} className={inputCls} placeholder="Habilitation électrique B2V" /></Field></div>
        <Button type="submit" variant="secondary">Ajouter</Button>
      </form>
      <div className="mt-3"><ErrorNote message={error} /></div>
    </section>
  );
}
