/** Couche réseau de base : adresse de l'API, jeton, erreurs, requête brute.
 *  (Le mode hors ligne est dans offline.ts ; api.ts assemble les deux.) */

/** Adresse de l'API : par défaut la même adresse que la page, sous /api (transmis au backend par Next).
 *  Fonctionne en localhost, sur le réseau local et derrière un tunnel ou un nom de domaine HTTPS. */
export function apiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== "undefined") return `${window.location.origin}/api`;
  return "http://localhost:8000";
}
const TOKEN_KEY = "gmao_token";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Branchés par offline.ts (évite un import circulaire). */
export const hooks = {
  onReach: (_reachable: boolean) => {},
  onClearToken: () => {},
};

export function getToken(): string | null {
  return typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
  hooks.onClearToken();
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) {
      return data.detail.map((d: { loc?: string[]; msg: string }) => `${d.loc?.slice(1).join(".") ?? ""} ${d.msg}`.trim()).join(" ; ");
    }
  } catch {
    /* réponse sans JSON */
  }
  return `Erreur ${res.status}`;
}

export interface Options {
  method?: string;
  body?: unknown;
  /** false : appel public, sans jeton et sans redirection si 401 */
  auth?: boolean;
}

/** Requête réelle vers le serveur. status 0 = réseau injoignable. */
export async function request(path: string, opts: Options): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token && opts.auth !== false) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    hooks.onReach(false);
    throw new ApiError(0, "Impossible de joindre le serveur. Vérifiez que le backend est démarré.");
  }
  hooks.onReach(true);
  if (!res.ok) {
    if (res.status === 401 && opts.auth !== false) {
      clearToken();
      if (typeof window !== "undefined") window.location.href = "/login";
    }
    throw new ApiError(res.status, await errorMessage(res));
  }
  return res;
}
