"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { PriorityBadge } from "@/components/badges";
import { Button, ErrorNote, PageHeader, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { KIND_LABEL } from "@/lib/labels";
import type { Priority, WoKind } from "@/lib/types";

interface Proposal {
  id: string;
  title: string;
  description: string | null;
  kind: WoKind;
  priority: Priority;
  equipment_id: string | null;
  equipment_name: string | null;
  due_date: string | null;
}
interface ChatReply {
  reply: string;
  proposals: Proposal[];
  tools: string[];
}
interface Turn {
  role: "user" | "assistant";
  content: string;
  proposals?: Proposal[];
}
type ProposalState = { kind: "creating" } | { kind: "created"; id: string; number: number } | { kind: "dismissed" } | { kind: "error"; message: string };

const SUGGESTIONS_ADMIN = ["Quels ordres de travail sont en retard ?", "Fais-moi un point sur les 30 derniers jours", "Qui est le plus chargé dans l'équipe ?", "Quels équipements sont en panne ?"];
const SUGGESTIONS_TECH = ["Quels sont mes ordres de travail ?", "Quels ordres de travail sont en retard ?", "Quels équipements sont en panne ?"];

export default function AssistantPage() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [states, setStates] = useState<Record<string, ProposalState>>({});
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<{ enabled: boolean }>("/assistant/status")
      .then((s) => setEnabled(s.enabled))
      .catch((e) => {
        setEnabled(false);
        setError(e.message);
      });
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(content: string) {
    const msg = content.trim();
    if (!msg || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: msg }];
    setTurns(next);
    setText("");
    setBusy(true);
    setError(null);
    try {
      // le serveur ne reçoit que le texte de la conversation (pas les cartes de proposition)
      const res = await api<ChatReply>("/assistant/chat", {
        body: { messages: next.slice(-20).map((t) => ({ role: t.role, content: t.content.slice(0, 2000) })) },
      });
      setTurns([...next, { role: "assistant", content: res.reply, proposals: res.proposals }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'assistant n'a pas pu répondre");
    } finally {
      setBusy(false);
    }
  }

  async function validate(p: Proposal) {
    setStates((s) => ({ ...s, [p.id]: { kind: "creating" } }));
    try {
      const wo = await api<{ id: string; number: number }>("/work-orders", {
        body: { title: p.title, description: p.description, kind: p.kind, priority: p.priority, equipment_id: p.equipment_id, due_date: p.due_date },
      });
      setStates((s) => ({ ...s, [p.id]: { kind: "created", id: wo.id, number: wo.number } }));
    } catch (e) {
      setStates((s) => ({ ...s, [p.id]: { kind: "error", message: e instanceof Error ? e.message : "Création impossible" } }));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(text);
    }
  }

  if (user && user.role === "requester") return <p className="text-sub">L'assistant est réservé aux administrateurs et aux techniciens.</p>;

  const suggestions = user?.role === "admin" ? SUGGESTIONS_ADMIN : SUGGESTIONS_TECH;

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <PageHeader
        title="Assistant IA"
        subtitle="Posez vos questions sur vos équipements et ordres de travail. L'assistant ne modifie rien sans votre validation."
        actions={turns.length > 0 ? <Button variant="secondary" onClick={() => { setTurns([]); setStates({}); setError(null); }}>Nouvelle conversation</Button> : undefined}
      />

      {enabled === false && (
        <p role="status" className="rounded-xl border border-line bg-white shadow-card px-4 py-3 text-sub">
          L'assistant n'est pas activé sur ce serveur : l'administrateur technique doit renseigner la clé du service d'IA (<code>LLM_API_KEY</code>).
        </p>
      )}

      <div className="flex flex-col gap-4" aria-live="polite">
        {turns.length === 0 && enabled && (
          <div className="rounded-xl border border-line bg-white shadow-card p-4">
            <p className="mb-3 text-sub">Par exemple :</p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => void send(s)} className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-sm hover:bg-paper">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[90%] ${t.role === "user" ? "rounded-2xl bg-accent px-4 py-2.5 text-white" : "rounded-2xl border border-line bg-white px-4 py-2.5"}`}>
              <span className="sr-only">{t.role === "user" ? "Vous : " : "Assistant : "}</span>
              <p className="whitespace-pre-wrap break-words">{t.content}</p>
              {t.proposals?.map((p) => (
                <ProposalCard key={p.id} p={p} state={states[p.id]} onValidate={() => void validate(p)} onDismiss={() => setStates((s) => ({ ...s, [p.id]: { kind: "dismissed" } }))} />
              ))}
            </div>
          </div>
        ))}

        {busy && <p className="text-sub" role="status">L'assistant réfléchit…</p>}
        <ErrorNote message={error} />
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="sticky bottom-16 mt-4 flex items-end gap-2 bg-paper py-2 md:bottom-0">
        <label htmlFor="msg" className="sr-only">Votre message</label>
        <textarea
          id="msg"
          rows={2}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          disabled={enabled === false}
          placeholder="Votre question…"
          className={`${inputCls} py-2`}
        />
        <Button type="submit" disabled={busy || !text.trim() || enabled === false}>Envoyer</Button>
      </form>
      <p className="text-sm text-sub">Les réponses de l'IA peuvent contenir des erreurs : vérifiez les informations importantes.</p>
    </div>
  );
}

function ProposalCard({ p, state, onValidate, onDismiss }: { p: Proposal; state?: ProposalState; onValidate: () => void; onDismiss: () => void }) {
  if (state?.kind === "dismissed") return <p className="mt-3 text-sm text-sub">Proposition ignorée : « {p.title} ».</p>;
  return (
    <div className="mt-3 rounded-md border border-slate-300 bg-paper p-3 text-ink">
      <p className="text-sm font-semibold text-sub">Proposition d'ordre de travail</p>
      <p className="mt-1 font-semibold">{p.title}</p>
      {p.description && <p className="mt-1 whitespace-pre-wrap text-sm">{p.description}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <PriorityBadge priority={p.priority} />
        <span>{KIND_LABEL[p.kind]}</span>
        {p.equipment_name && <span>· {p.equipment_name}</span>}
        {p.due_date && <span>· échéance {new Date(p.due_date).toLocaleDateString("fr-FR")}</span>}
      </div>
      {state?.kind === "created" ? (
        <p className="mt-3 text-sm" role="status">
          ✔ OT n°{state.number} créé. <Link href={`/ordres/${state.id}`} className="underline underline-offset-4">Ouvrir</Link>
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={onValidate} disabled={state?.kind === "creating"}>{state?.kind === "creating" ? "Création…" : "Valider et créer"}</Button>
          <Button variant="secondary" onClick={onDismiss} disabled={state?.kind === "creating"}>Ignorer</Button>
        </div>
      )}
      {state?.kind === "error" && <div className="mt-2"><ErrorNote message={state.message} /></div>}
    </div>
  );
}
