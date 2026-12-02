"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";

const HOME = { admin: "/tableau-de-bord", technician: "/ordres", requester: "/demandes" } as const;

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading) router.replace(user ? HOME[user.role] : "/login");
  }, [loading, user, router]);
  return <div className="p-8 text-sub">Chargement…</div>;
}
