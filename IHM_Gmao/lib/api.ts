import { ApiError, Options, apiBase, clearToken, getToken, request, setToken } from "./http";
import { cachedGet, enqueueIfPossible, rememberGet } from "./offline";

export { ApiError, apiBase, clearToken, getToken, setToken };

/**
 * Appel de l'API, avec le mode hors ligne :
 *  - lecture (GET) : la réponse est gardée sur l'appareil ; sans réseau, on rend la dernière copie ;
 *  - écriture sur un ordre de travail ou un signalement QR : sans réseau, l'action est mise en file
 *    d'attente et appliquée localement ; elle part toute seule au retour du réseau.
 */
export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");

  if (method === "GET") {
    const local = await cachedGet<T>(path, { forced: true });
    if (local !== undefined) return local; // ordre modifié hors ligne et pas encore synchronisé
    try {
      const res = await request(path, opts);
      const data = (res.status === 204 ? undefined : await res.json()) as T;
      await rememberGet(path, data);
      return data;
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        const copy = await cachedGet<T>(path);
        if (copy !== undefined) return copy;
      }
      throw e;
    }
  }

  try {
    const res = await request(path, opts);
    return (res.status === 204 ? undefined : await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      const queued = await enqueueIfPossible(method, path, opts);
      if (queued.ok) return queued.result as T;
    }
    throw e;
  }
}

export async function apiBlob(path: string): Promise<Blob> {
  return (await request(path, {})).blob();
}
