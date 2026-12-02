/** "il y a 20 min", "il y a 2 h", "il y a 3 j", sinon la date. */
export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 14) return `il y a ${d} j`;
  return new Date(iso).toLocaleDateString("fr-FR");
}

/** "2026-11-24" -> "24/11/2026" (sans passer par Date, pour éviter les décalages de fuseau). */
export function fmtDate(d: string | null | undefined): string {
  return d ? d.slice(0, 10).split("-").reverse().join("/") : "";
}

export function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
}
