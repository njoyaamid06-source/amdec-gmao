"use client";

import { dismissFailed, useOfflineState } from "@/lib/offline";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Bandeau d'état : hors ligne, synchronisation en cours, actions refusées par le serveur. */
export function OfflineBar() {
  const s = useOfflineState();
  return (
    <div className="print:hidden">
      {!s.reachable && (
        <div role="status" className="mb-4 rounded-md bg-amber-50 px-4 py-3 text-amber-900">
          <p className="font-semibold">Pas de réseau</p>
          <p className="text-sm">
            Vos modifications sont gardées sur cet appareil et partiront toutes seules au retour du réseau.
            {s.pending > 0 && <> <strong>{s.pending} en attente.</strong></>}
          </p>
        </div>
      )}
      {s.reachable && (s.syncing || s.pending > 0) && (
        <div role="status" className="mb-4 rounded-md bg-sky-50 px-4 py-3 text-sm text-sky-900">Synchronisation en cours… ({s.pending} action{s.pending > 1 ? "s" : ""})</div>
      )}
      {s.failed.length > 0 && (
        <div role="alert" className="mb-4 rounded-md bg-red-50 px-4 py-3 text-danger">
          <p className="font-semibold">{s.failed.length} action{s.failed.length > 1 ? "s" : ""} refusée{s.failed.length > 1 ? "s" : ""} par le serveur</p>
          <ul className="mt-1 divide-y divide-red-100 text-sm">
            {s.failed.map((o) => (
              <li key={o.seq} className="flex items-center justify-between gap-3 py-2">
                <span>{o.label} ({hhmm(o.at)}) : {o.error}</span>
                <button onClick={() => dismissFailed(o.seq!)} className="min-h-11 shrink-0 px-2 underline underline-offset-4">Ignorer</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Petit indicateur : l'appareil est-il prêt à fonctionner sans réseau ? */
export function OfflineBadge({ dark = true }: { dark?: boolean }) {
  const s = useOfflineState();
  const sub = dark ? "text-slate-300" : "text-sub";
  if (!s.reachable) return <span className="text-sm font-semibold text-amber-300">● Hors ligne</span>;
  if (s.serviceWorker === "unsupported")
    return <span className={`text-xs ${sub}`} title="Les pages ne peuvent pas être gardées sans HTTPS (ou localhost). Les données, elles, le sont.">Hors ligne partiel (HTTPS requis)</span>;
  if (s.preparedAt) return <span className={`text-xs ${sub}`}>● Prêt hors ligne · {hhmm(s.preparedAt)}</span>;
  return <span className={`text-xs ${sub}`}>Préparation hors ligne…</span>;
}

/** Pastille compacte « En ligne / Hors ligne » pour le bandeau du téléphone. */
export function OnlinePill() {
  const s = useOfflineState();
  const on = s.reachable;
  return (
    <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${on ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/20 text-amber-300"}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${on ? "bg-emerald-400" : "bg-amber-300"}`} />
      {on ? "En ligne" : "Hors ligne"}
      {s.pending > 0 && <span className="text-white/80"> · {s.pending}</span>}
    </span>
  );
}
