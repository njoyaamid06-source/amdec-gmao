"use client";

/**
 * Mode hors ligne.
 *
 *  - cache      : dernière réponse de chaque lecture (GET), dans IndexedDB
 *  - outbox     : file d'attente des actions faites sans réseau (statut, checklist, temps, pièces, signalement QR)
 *  - flush()    : renvoie la file au serveur dans l'ordre, dès que le réseau revient
 *  - prepare()  : télécharge à l'avance les ordres de travail et leurs pages, pour pouvoir les ouvrir sans réseau
 *
 * Les pages elles-mêmes (HTML, JS, CSS) sont gardées par le service worker (public/sw.js).
 */
import { useSyncExternalStore } from "react";
import { ApiError, Options, apiBase, getToken, hooks, request } from "./http";
import type { Me, WorkOrder, WorkOrderDetail } from "./types";

// ---------- IndexedDB minimal ----------
const DB_NAME = "gmao-offline";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("cache"); // clé = chemin de l'API
        db.createObjectStore("meta");
        db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => resolve(r ? (r.result as T) : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } catch {
    return undefined; // IndexedDB indisponible (navigation privée, etc.) : on continue sans hors ligne
  }
}

const metaGet = <T,>(k: string) => tx<T>("meta", "readonly", (s) => s.get(k));
const metaSet = (k: string, v: unknown) => tx("meta", "readwrite", (s) => { s.put(v, k); });

// ---------- Types ----------
export interface QueuedOp {
  seq?: number;
  method: string;
  path: string;
  body?: unknown;
  auth: boolean;
  at: string;
  userId: string | null;
  label: string;
  woId?: string;
  tempId?: string;
  error?: string;
}

// ---------- État observable (pour l'interface) ----------
export interface OfflineState {
  reachable: boolean;
  syncing: boolean;
  pending: number;
  failed: QueuedOp[];
  preparedAt: string | null;
  serviceWorker: "ok" | "unsupported" | "unknown";
}
let state: OfflineState = { reachable: true, syncing: false, pending: 0, failed: [], preparedAt: null, serviceWorker: "unknown" };
const subs = new Set<() => void>();
function setState(patch: Partial<OfflineState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export function useOfflineState(): OfflineState {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state, () => state);
}

async function refreshCounts() {
  const ops = ((await tx<QueuedOp[]>("outbox", "readonly", (s) => s.getAll())) ?? []) as QueuedOp[];
  setState({ pending: ops.filter((o) => !o.error).length, failed: ops.filter((o) => o.error) });
}

// ---------- Cache des lectures ----------
const WO_DETAIL = /^\/work-orders\/([0-9a-f-]{36})$/i;

export async function rememberGet(path: string, data: unknown) {
  if (path === "/auth/me" && data && typeof data === "object") await metaSet("uid", (data as Me).id);
  // un ordre modifié hors ligne et pas encore envoyé garde sa copie locale
  const m = WO_DETAIL.exec(path);
  if (m && (await pendingFor(m[1]))) return;
  await tx("cache", "readwrite", (s) => { s.put({ data, at: Date.now() }, path); });
}

/** forced : ne répondre depuis le cache que si une modification locale n'est pas encore envoyée. */
export async function cachedGet<T>(path: string, o: { forced?: boolean } = {}): Promise<T | undefined> {
  const m = WO_DETAIL.exec(path);
  if (o.forced) {
    if (!m || !(await pendingFor(m[1]))) return undefined;
  }
  const hit = await tx<{ data: T }>("cache", "readonly", (s) => s.get(path));
  if (hit) return hit.data;
  if (!o.forced && path.startsWith("/work-orders?")) return listFromCache(path) as T | undefined;
  return undefined;
}

/** Liste d'ordres avec un filtre jamais chargé : on la déduit de la liste complète gardée en cache. */
async function listFromCache(path: string): Promise<WorkOrder[] | undefined> {
  const q = new URLSearchParams(path.split("?")[1]);
  const mine = q.get("mine") === "true";
  const base = await tx<{ data: WorkOrder[] }>("cache", "readonly", (s) => s.get(mine ? "/work-orders?limit=200&mine=true" : "/work-orders?limit=200"));
  if (!base) return undefined;
  let rows = base.data;
  if (q.get("status")) rows = rows.filter((w) => w.status === q.get("status"));
  if (q.get("overdue") === "true") rows = rows.filter((w) => w.is_overdue);
  return rows;
}

async function clearCache() {
  await tx("cache", "readwrite", (s) => { s.clear(); });
  await tx("meta", "readwrite", (s) => { s.clear(); });
  setState({ preparedAt: null });
}

// ---------- File d'attente ----------
const outboxAll = async () => (((await tx<QueuedOp[]>("outbox", "readonly", (s) => s.getAll())) ?? []) as QueuedOp[]);
const outboxDelete = (seq: number) => tx("outbox", "readwrite", (s) => { s.delete(seq); });
const outboxPut = (op: QueuedOp) => tx("outbox", "readwrite", (s) => { s.put(op); });
async function pendingFor(woId: string): Promise<boolean> {
  return (await outboxAll()).some((o) => o.woId === woId && !o.error);
}

const uid = () => `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

type Match = { label: string; woId?: string; kind: "status" | "toggle" | "time" | "part+" | "part-" | "report"; itemId?: string; partId?: string };
function classify(method: string, path: string): Match | null {
  const wo = /^\/work-orders\/([0-9a-f-]{36})(\/.*)?$/i.exec(path);
  if (wo) {
    const [, id, rest = ""] = wo;
    if (method === "POST" && rest === "/status") return { label: "Changement de statut", woId: id, kind: "status" };
    if (method === "PATCH" && /^\/checklist\/[0-9a-f-]{36}$/i.test(rest)) return { label: "Point de checklist", woId: id, kind: "toggle", itemId: rest.split("/")[2] };
    if (method === "POST" && rest === "/time") return { label: "Temps passé", woId: id, kind: "time" };
    if (method === "POST" && rest === "/parts") return { label: "Pièce utilisée", woId: id, kind: "part+" };
    if (method === "DELETE" && /^\/parts\/[^/]+$/.test(rest)) return { label: "Pièce retirée", woId: id, kind: "part-", partId: rest.split("/")[2] };
  }
  if (method === "POST" && /^\/public\/qr\/[^/]+\/requests$/.test(path)) return { label: "Signalement par QR", kind: "report" };
  return null;
}

const NOT_PREPARED = "Cet ordre n'a pas été préparé pour le hors ligne : ouvrez-le une fois avec du réseau.";

/** Applique l'action sur la copie locale de l'ordre (même résultat que le serveur, autant que possible). */
function applyLocal(wo: WorkOrderDetail, m: Match, body: any, me: Me | undefined, tempId: string): WorkOrderDetail {
  const now = new Date().toISOString();
  const w: WorkOrderDetail = JSON.parse(JSON.stringify(wo));
  switch (m.kind) {
    case "status": {
      if (body.status === "closed" && w.kind === "preventive" && w.checklist.some((c) => !c.is_done)) {
        throw new ApiError(409, `Checklist incomplète (${w.checklist.filter((c) => !c.is_done).length} point(s) restant(s))`);
      }
      w.status = body.status;
      if (body.status === "in_progress") {
        if (!w.assigned_to && me) { w.assigned_to = me.id; w.assignee_name = me.full_name; }
        w.started_at = w.started_at ?? now;
      }
      if (body.status === "closed") {
        w.closed_at = now;
        if (body.downtime_minutes != null) w.downtime_minutes = body.downtime_minutes;
        if (body.closing_comment) w.closing_comment = body.closing_comment;
      }
      break;
    }
    case "toggle":
      w.checklist = w.checklist.map((c) => (c.id === m.itemId ? { ...c, is_done: !!body.is_done, done_at: body.is_done ? now : null } : c));
      break;
    case "time":
      w.time_entries.push({ id: tempId, user_id: me?.id ?? "", user_name: me?.full_name ?? "Moi", minutes: body.minutes, note: body.note ?? null, logged_at: now });
      w.total_minutes += body.minutes;
      break;
    case "part+":
      w.parts.push({ id: tempId, label: String(body.label).trim(), quantity: body.quantity ?? 1, unit: body.unit ?? null });
      break;
    case "part-":
      w.parts = w.parts.filter((p) => p.id !== m.partId);
      break;
  }
  return w;
}

export async function enqueueIfPossible(method: string, path: string, opts: Options): Promise<{ ok: boolean; result?: unknown }> {
  const m = classify(method, path);
  if (!m) return { ok: false };
  const auth = opts.auth !== false;
  const userId = auth ? ((await metaGet<string>("uid")) ?? null) : null;
  const base: QueuedOp = { method, path, body: opts.body, auth, at: new Date().toISOString(), userId, label: m.label, woId: m.woId };

  if (m.kind === "report") {
    await tx("outbox", "readwrite", (s) => s.add(base));
    await refreshCounts();
    return { ok: true, result: { queued: true } };
  }

  const cached = await tx<{ data: WorkOrderDetail }>("cache", "readonly", (s) => s.get(`/work-orders/${m.woId}`));
  if (!cached) throw new ApiError(0, NOT_PREPARED);
  const me = (await tx<{ data: Me }>("cache", "readonly", (s) => s.get("/auth/me")))?.data;
  const tempId = uid();
  const updated = applyLocal(cached.data, m, opts.body, me, tempId); // peut refuser (ex. checklist incomplète)

  // une pièce ajoutée hors ligne puis retirée avant l'envoi : on annule simplement l'ajout
  if (m.kind === "part-" && m.partId?.startsWith("local-")) {
    const ops = await outboxAll();
    const add = ops.find((o) => o.tempId === m.partId);
    if (add?.seq != null) await outboxDelete(add.seq);
  } else if (m.kind === "toggle") {
    // plusieurs bascules du même point : seule la dernière compte
    const ops = await outboxAll();
    const same = ops.find((o) => !o.error && o.woId === m.woId && o.path === path);
    if (same?.seq != null) await outboxDelete(same.seq);
    await tx("outbox", "readwrite", (s) => s.add(base));
  } else {
    await tx("outbox", "readwrite", (s) => s.add({ ...base, tempId: m.kind === "time" || m.kind === "part+" ? tempId : undefined }));
  }

  await tx("cache", "readwrite", (s) => { s.put({ data: updated, at: Date.now() }, `/work-orders/${m.woId}`); });
  await patchListCaches(m.woId!, updated);
  await refreshCounts();
  return { ok: true, result: updated };
}

async function patchListCaches(woId: string, wo: WorkOrderDetail) {
  const db = await openDb().catch(() => null);
  if (!db) return;
  await new Promise<void>((resolve) => {
    const t = db.transaction("cache", "readwrite");
    const s = t.objectStore("cache");
    const cur = s.openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return;
      if (String(c.key).startsWith("/work-orders?") && Array.isArray(c.value.data)) {
        const rows = c.value.data as WorkOrder[];
        c.update({ ...c.value, data: rows.map((r) => (r.id === woId ? { ...r, status: wo.status, assigned_to: wo.assigned_to, assignee_name: wo.assignee_name } : r)) });
      }
      c.continue();
    };
    t.oncomplete = () => resolve();
    t.onerror = () => resolve();
  });
}

// ---------- Synchronisation ----------
let flushing = false;

export async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  setState({ syncing: true });
  let sent = false;
  try {
    const me = await metaGet<string>("uid");
    for (const op of await outboxAll()) {
      if (op.error) continue;
      if (op.auth && (!getToken() || op.userId !== me)) continue; // appartient à un autre compte
      try {
        await request(op.path, { method: op.method, body: op.body, auth: op.auth });
        await outboxDelete(op.seq!);
        sent = true;
      } catch (e) {
        if (!(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status >= 500) break; // on réessaiera plus tard
        await outboxPut({ ...op, error: e.message }); // refusé par le serveur : à signaler à l'utilisateur
        sent = true;
      }
    }
  } finally {
    flushing = false;
    await refreshCounts();
    setState({ syncing: false });
  }
  if (sent) {
    await prepare(true);
    window.dispatchEvent(new Event("offline-synced")); // les pages ouvertes se rechargent
  }
}

export async function dismissFailed(seq: number) {
  await outboxDelete(seq);
  await prepare(true);
  await refreshCounts();
  window.dispatchEvent(new Event("offline-synced"));
}

export async function pendingCount(): Promise<number> {
  return (await outboxAll()).filter((o) => !o.error).length;
}

// ---------- Préparation hors ligne ----------
let preparing = false;
let lastPrepare = 0;

/** Télécharge les ordres de travail (liste + fiches) et leurs pages, pour les ouvrir sans réseau. */
export async function prepare(force = false): Promise<void> {
  if (preparing || !getToken() || !state.reachable) return;
  if (!force && (await pendingCount()) > 0) return; // ne pas écraser des modifications locales
  preparing = true;
  lastPrepare = Date.now();
  try {
    const me = await fetchJson<Me>("/auth/me");
    if (!me) return;
    const lists = ["/work-orders?limit=200&mine=true"];
    if (me.role === "admin") lists.push("/work-orders?limit=200");
    const ids = new Set<string>();
    for (const l of lists) {
      const rows = await fetchJson<WorkOrder[]>(l);
      rows?.filter((w) => w.status !== "closed" && w.status !== "cancelled").forEach((w) => ids.add(w.id));
    }
    const todo = [...ids].slice(0, 40);
    for (const id of todo) await fetchJson(`/work-orders/${id}`);
    for (const page of ["/", "/ordres", ...todo.map((id) => `/ordres/${id}`)]) {
      await fetch(page, { credentials: "same-origin" }).catch(() => {}); // le service worker garde la page
    }
    const at = new Date().toISOString();
    await metaSet("preparedAt", at);
    setState({ preparedAt: at });
  } catch {
    /* réseau perdu en cours de route : on recommencera */
  } finally {
    preparing = false;
  }
}

async function fetchJson<T>(path: string): Promise<T | undefined> {
  const m = WO_DETAIL.exec(path);
  if (m && (await pendingFor(m[1]))) return undefined; // copie locale plus récente que le serveur
  const res = await request(path, {});
  const data = (await res.json()) as T;
  await rememberGet(path, data);
  return data;
}

// ---------- Détection du réseau ----------
async function ping(): Promise<boolean> {
  try {
    const r = await fetch(`${apiBase()}/health`, { cache: "no-store" });
    setReachable(r.ok);
    return r.ok;
  } catch {
    setReachable(false);
    return false;
  }
}

function setReachable(v: boolean) {
  if (v === state.reachable) return;
  setState({ reachable: v });
  if (v) flush();
}

hooks.onReach = setReachable;
hooks.onClearToken = () => { clearCache(); };

let started = false;
/** Démarre le service worker et les tâches de fond. Appelé une fois par l'interface. */
export async function startOffline() {
  if (started || typeof window === "undefined") return;
  started = true;

  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/sw.js");
      setState({ serviceWorker: "ok" });
    } catch {
      setState({ serviceWorker: "unsupported" });
    }
  } else {
    setState({ serviceWorker: "unsupported" }); // adresse http non locale : le navigateur refuse les service workers
  }

  setState({ preparedAt: (await metaGet<string>("preparedAt")) ?? null });
  await refreshCounts();
  if (!navigator.onLine) setReachable(false);
  window.addEventListener("offline", () => setReachable(false));
  window.addEventListener("online", () => { ping(); });

  if (await ping()) {
    await flush();
    await prepare();
  }
  setInterval(async () => {
    if (!state.reachable) await ping(); // le retour du réseau déclenche flush()
    else if (getToken()) {
      await flush();
      if (Date.now() - lastPrepare > 5 * 60_000) await prepare(); // rafraîchit les données toutes les 5 min
    }
  }, 20_000);
}
