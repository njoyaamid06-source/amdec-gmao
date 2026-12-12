"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

/** Bouton de suppression avec fenêtre de confirmation.
 *  Le serveur peut refuser (ex. équipement avec historique) : son message s'affiche dans la fenêtre. */
export function DeleteButton({
  label = "Supprimer",
  title,
  message,
  confirmLabel = "Supprimer définitivement",
  onConfirm,
  className = "",
  compact = false,
}: {
  label?: string;
  title: string;
  message?: string;
  confirmLabel?: string;
  /** Doit lever une erreur pour afficher son message ; sinon la suppression est considérée réussie. */
  onConfirm: () => Promise<void>;
  className?: string;
  /** Style discret (lien souligné) pour les lignes de liste. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false); // lu par le gestionnaire de touches sans le recréer à chaque changement

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus(); // l'option sûre est sélectionnée par défaut
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busyRef.current) setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function confirm() {
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Suppression impossible");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      {compact ? (
        <button type="button" onClick={() => setOpen(true)} className={`min-h-11 px-2 text-sm text-danger underline underline-offset-4 ${className}`}>{label}</button>
      ) : (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)} className={`border-danger text-danger hover:bg-red-50 ${className}`}>{label}</Button>
      )}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center print:hidden" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="del-title" className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h2 id="del-title" className="text-lg font-semibold">{title}</h2>
            {message && <p className="mt-2 text-sub">{message}</p>}
            {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button ref={cancelRef} type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-12 rounded-md border border-slate-300 px-4 text-sm font-semibold hover:bg-paper disabled:opacity-50">Annuler</button>
              <button type="button" disabled={busy} onClick={confirm} className="min-h-12 rounded-md bg-danger px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">{busy ? "Suppression…" : confirmLabel}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
