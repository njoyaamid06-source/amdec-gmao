"use client";

import { useEffect } from "react";
import { startOffline } from "@/lib/offline";

/** Démarre le mode hors ligne (service worker, synchronisation) une seule fois pour toute l'application. */
export function OfflineManager() {
  useEffect(() => { startOffline(); }, []);
  return null;
}
