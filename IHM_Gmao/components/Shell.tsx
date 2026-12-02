"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/labels";
import type { InterventionRequest, Role } from "@/lib/types";
import { BillingBanner } from "./BillingBanner";
import { Logo } from "./Logo";
import { OfflineBadge, OfflineBar } from "./OfflineBar";
import { Button } from "./ui";

interface NavItem {
  href: string;
  label: string;
  roles: Role[];
  ready: boolean;
}

// "ready: true" : écran prévu, pas encore construit (affiché grisé dans la barre latérale)
const NAV: NavItem[] = [
  { href: "/tableau-de-bord", label: "Tableau de bord", roles: ["admin"], ready: true },
  { href: "/demandes", label: "Demandes", roles: ["admin", "requester"], ready: true },
  { href: "/ordres", label: "Ordres de travail", roles: ["admin", "technician"], ready: true },
  { href: "/equipements", label: "Équipements", roles: ["admin", "technician", "requester"], ready: true },
  { href: "/sites", label: "Sites", roles: ["admin"], ready: true },
  { href: "/preventif", label: "Maintenance préventive", roles: ["admin", "technician"], ready: true },
  { href: "/planning", label: "Planning", roles: ["admin", "technician"], ready: true },
  { href: "/equipe", label: "Équipe et habilitations", roles: ["admin"], ready: true },
  { href: "/assistant", label: "Assistant IA", roles: ["admin", "technician"], ready: true },
  { href: "/abonnement", label: "Abonnement", roles: ["admin"], ready: true },
  { href: "/compte", label: "Mon compte", roles: ["admin", "technician", "requester"], ready: true },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePathname();
  const demoHidden = ["/abonnement", "/compte"]; // sans objet dans la démonstration
  const items = NAV.filter((i) => user && i.roles.includes(user.role) && !(user.is_demo && demoHidden.includes(i.href)));
  const ready = items.filter((i) => i.ready);
  const [pending, setPending] = useState(0);

  // nombre de demandes à traiter, affiché sur « Demandes » (administrateur)
  useEffect(() => {
    if (user?.role !== "admin") return;
    const load = () =>
      api<InterventionRequest[]>("/requests?status=new&limit=200").then((d) => setPending(d.length)).catch(() => {});
    load();
    window.addEventListener("requests-changed", load);
    return () => window.removeEventListener("requests-changed", load);
  }, [user?.role, path]);

  const badge = (href: string) =>
    href === "/demandes" && pending > 0 ? (
      <span className="ml-2 rounded-full bg-accent px-2 text-xs leading-5 text-white">
        {pending}
        <span className="sr-only"> à traiter</span>
      </span>
    ) : null;
  const isActive = (href: string) => path === href || path.startsWith(href + "/");

  return (
    <div className="min-h-screen md:flex">
      {/* Ordinateur : barre latérale */}
      <aside className="hidden w-64 shrink-0 flex-col bg-nav px-3 py-6 text-slate-200 md:flex print:hidden">
        <div className="px-3 pb-6 text-xl text-white"><Logo size={34} /></div>
        <nav aria-label="Navigation principale" className="flex flex-1 flex-col gap-0.5">
          {items.map((i) =>
            i.ready ? (
              <Link
                key={i.href}
                href={i.href}
                aria-current={isActive(i.href) ? "page" : undefined}
                className={`flex items-center justify-between rounded-md px-3 py-2.5 text-sm ${isActive(i.href) ? "bg-navhi font-semibold text-white" : "hover:bg-navhi/60"}`}
              >
                {i.label}
                {badge(i.href)}
              </Link>
            ) : (
              <span key={i.href} aria-disabled="true" className="flex justify-between rounded-md px-3 py-2.5 text-sm text-slate-400">
                {i.label}
                <span className="text-xs">bientôt</span>
              </span>
            ),
          )}
        </nav>
        <div className="border-t border-white/10 px-3 pt-4 text-sm">
          <div className="pb-2"><OfflineBadge /></div>
          <div className="font-semibold text-white">{user?.full_name}</div>
          <div className="text-slate-300">{user && ROLE_LABEL[user.role]}</div>
          <button onClick={logout} className="mt-3 min-h-11 text-slate-200 underline underline-offset-4 hover:text-white">
            Se déconnecter
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Téléphone : bandeau */}
        <div className="flex items-center justify-between bg-nav px-4 py-2 text-white md:hidden print:hidden">
          <Logo size={26} />
          <OfflineBadge />
          <button onClick={logout} className="min-h-11 px-2 text-sm underline underline-offset-4">
            Se déconnecter
          </button>
        </div>
        <main className="min-w-0 flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 md:px-10 md:pb-10 md:pt-9 print:p-0"><OfflineBar />
          {user?.is_demo && (
            <p role="status" className="mb-4 rounded-md border border-line bg-white px-4 py-2.5 text-sm print:hidden">
              <strong>Mode démonstration</strong> : données fictives, remises à zéro chaque jour. Vous pouvez tout essayer.
            </p>
          )}
          <BillingBanner />
          {children}
        </main>
      </div>

      {/* Téléphone : navigation du bas */}
      <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 flex overflow-x-auto border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
        {ready.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={isActive(i.href) ? "page" : undefined}
            className={`flex min-h-14 min-w-28 flex-auto shrink-0 items-center justify-center whitespace-nowrap px-3 text-sm ${isActive(i.href) ? "font-semibold text-accent" : "text-sub"}`}
          >
            {i.label}
            {badge(i.href)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
