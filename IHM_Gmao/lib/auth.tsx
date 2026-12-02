"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, api, clearToken, getToken, setToken } from "./api";
import { pendingCount } from "./offline";
import type { Me } from "./types";

export type DemoProfile = "admin" | "technician" | "requester";

interface AuthState {
  user: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (profile: DemoProfile) => Promise<void>;
  register: (data: { organization_name: string; full_name: string; email: string; password: string }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setUser(await api<Me>("/auth/me"));
    } catch (e) {
      // 401 : api() a déjà effacé le jeton. Réseau coupé sans copie locale : on garde le jeton.
      if (!(e instanceof ApiError) || e.status !== 0) clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const login = async (email: string, password: string) => {
    const t = await api<{ access_token: string }>("/auth/login", { body: { email, password }, auth: false });
    setToken(t.access_token);
    await loadMe();
  };

  const demoLogin = async (profile: DemoProfile) => {
    const t = await api<{ access_token: string }>("/demo/login", { body: { profile }, auth: false });
    setToken(t.access_token);
    await loadMe();
  };

  const register = async (data: { organization_name: string; full_name: string; email: string; password: string }) => {
    const t = await api<{ access_token: string }>("/auth/register", { body: data, auth: false });
    setToken(t.access_token);
    await loadMe();
  };

  const logout = async () => {
    const n = await pendingCount();
    if (n > 0 && !window.confirm(`${n} action(s) n'ont pas encore été envoyées au serveur et seront perdues. Se déconnecter quand même ?`)) return;
    clearToken();
    setUser(null);
    window.location.href = "/login";
  };

  return <AuthContext.Provider value={{ user, loading, login, demoLogin, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return ctx;
}
