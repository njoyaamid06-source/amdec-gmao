"use client";

import { useParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Button, ErrorNote, Field, inputCls } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { PublicEquipment } from "@/lib/types";

/** Page publique ouverte par le QR code d'une machine : aucun compte requis. */
export default function ScanPage() {
  const { token } = useParams<{ token: string }>();
  const [eq, setEq] = useState<PublicEquipment | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    setName(window.localStorage.getItem("gmao_reporter") ?? "");
    api<PublicEquipment>(`/public/qr/${token}`, { auth: false })
      .then(setEq)
      .catch((e) => (e instanceof ApiError && e.status === 404 ? setUnknown(true) : setError(e.message)));
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ queued?: boolean } | undefined>(`/public/qr/${token}/requests`, { auth: false, body: { requester_name: name.trim(), requester_contact: contact.trim() || null, description: description.trim() } });
      window.localStorage.setItem("gmao_reporter", name.trim());
      setQueued(!!r?.queued);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-paper">
      <header className="bg-nav px-5 py-5 text-white">
        <Logo size={28} />
        <h1 className="mt-3 text-2xl font-semibold">Signaler un problème</h1>
      </header>

      <main className="flex flex-1 flex-col gap-5 px-5 py-6">
        {unknown && (
          <div role="alert">
            <p className="text-lg font-semibold">Ce QR code n'est pas reconnu.</p>
            <p className="mt-1 text-sub">L'étiquette est peut-être périmée. Prévenez directement le responsable maintenance.</p>
          </div>
        )}

        {!unknown && !eq && !error && <p className="text-sub">Chargement…</p>}
        {!unknown && !eq && error && <ErrorNote message={error} />}

        {eq && sent && (
          <div role="status">
            {queued ? (
              <>
                <p className="text-xl font-semibold">Signalement enregistré sur ce téléphone.</p>
                <p className="mt-2 text-sub">Pas de réseau pour l'instant : il sera envoyé automatiquement dès que la connexion revient (gardez cette page ouverte ou rouvrez-la plus tard).</p>
              </>
            ) : (
              <>
                <p className="text-xl font-semibold">Merci, votre signalement est transmis.</p>
                <p className="mt-2 text-sub">Le responsable maintenance a été prévenu pour {eq.name}.</p>
              </>
            )}
            <Button
              variant="secondary"
              className="mt-6 min-h-12 w-full"
              onClick={() => {
                setSent(false);
                setDescription("");
              }}
            >
              Signaler autre chose
            </Button>
          </div>
        )}

        {eq && !sent && (
          <>
            <div className="border-b border-line pb-4">
              <div className="text-sm text-sub">Machine concernée</div>
              <div className="text-xl font-semibold">{eq.name}</div>
              {eq.code && <div className="text-sub">{eq.code}</div>}
            </div>
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label="Votre nom" htmlFor="name">
                <input id="name" required minLength={2} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Téléphone ou email" htmlFor="contact" hint="Facultatif, pour vous recontacter.">
                <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Que se passe-t-il ?" htmlFor="desc">
                <textarea id="desc" required minLength={5} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} className={`${inputCls} py-3`} placeholder="Décrivez le problème : bruit, fuite, arrêt..." />
              </Field>
              <ErrorNote message={error} />
              <Button type="submit" disabled={busy} className="min-h-14 text-base">
                {busy ? "Envoi…" : "Envoyer le signalement"}
              </Button>
              <p className="text-center text-sm text-sub">Aucun compte nécessaire.</p>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
