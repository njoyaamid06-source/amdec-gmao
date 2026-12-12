"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/labels";
import type { InterventionRequest, Role } from "@/lib/types";
import { BillingBanner } from "./BillingBanner";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";
import { OfflineBadge, OfflineBar } from "./OfflineBar";
import { Button } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  group: string;
  roles: Role[];
  ready: boolean;
}

// "ready: true" : écran prévu, pas encore construit (affiché grisé dans la barre latérale)
const NAV: NavItem[] = [
  { href: "/tableau-de-bord", label: "Tableau de bord", icon: "dashboard", group: "Pilotage", roles: ["admin"], ready: true },
  { href: "/demandes", label: "Demandes", icon: "inbox", group: "Pilotage", roles: ["admin", "requester"], ready: true },
  { href: "/ordres", label: "Ordres de travail", icon: "wrench", group: "Pilotage", roles: ["admin", "technician"], ready: true },
  { href: "/preventif", label: "Maintenance préventive", icon: "checkcal", group: "Planification", roles: ["admin", "technician"], ready: true },
  { href: "/planning", label: "Planning", icon: "calendar", group: "Planification", roles: ["admin", "technician"], ready: true },
  { href: "/equipements", label: "Équipements", icon: "cog", group: "Parc", roles: ["admin", "technician", "requester"], ready: true },
  { href: "/sites", label: "Sites", icon: "pin", group: "Parc", roles: ["admin"], ready: true },
  { href: "/assistant", label: "Assistant IA", icon: "sparkles", group: "Outils", roles: ["admin", "technician"], ready: true },
  { href: "/equipe", label: "Équipe et habilitations", icon: "users", group: "Administration", roles: ["admin"], ready: true },
  { href: "/abonnement", label: "Abonnement", icon: "card", group: "Administration", roles: ["admin"], ready: true },
  { href: "/compte", label: "Mon compte", icon: "user", group: "Administration", roles: ["admin", "technician", "requester"], ready: true },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePathname();
  const demoHidden = ["/abonnement", "/compte"]; // sans objet dans la démonstration
  const items = NAV.filter((i) => user && i.roles.includes(user.role) && !(user.is_demo && demoHidden.includes(i.href)));
  const ready = items.filter((i) => i.ready);
  const groups = Array.from(items.reduce((m, i) => m.set(i.group, [...(m.get(i.group) ?? []), i]), new Map<string, NavItem[]>()));
  const initials = (user?.full_name ?? "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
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
      <span className="ml-auto rounded-full bg-accent px-2 text-xs font-semibold leading-5 text-white">
        {pending}
        <span className="sr-only"> à traiter</span>
      </span>
    ) : null;
  const isActive = (href: string) => path === href || path.startsWith(href + "/");

  return (
    <div className="min-h-screen md:flex">
      {/* Ordinateur : barre latérale */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto bg-nav px-3 py-5 text-slate-300 md:flex print:hidden">
        <div className="px-3 pb-5 text-xl text-white"><Logo size={32} /></div>
        <nav aria-label="Navigation principale" className="flex flex-1 flex-col gap-4">
          {groups.map(([group, list]) => (
            <div key={group} className="flex flex-col gap-0.5">
              <div className="px-3 pb-1 text-[0.68rem] font-semibold uppercase tracking-wider text-slate-400">{group}</div>
              {list.map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  aria-current={isActive(i.href) ? "page" : undefined}
                  className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive(i.href) ? "bg-white/10 font-semibold text-white" : "hover:bg-white/5 hover:text-white"}`}
                >
                  {isActive(i.href) && <span aria-hidden="true" className="absolute -left-3 top-1.5 h-6 w-1 rounded-r-full bg-emerald-400" />}
                  <Icon name={i.icon} size={18} className={isActive(i.href) ? "text-emerald-300" : "text-slate-400 group-hover:text-slate-200"} />
                  {i.label}
                  {badge(i.href)}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-4 border-t border-white/10 px-1 pt-4 text-sm">
          <div className="px-2 pb-3"><OfflineBadge /></div>
          <div className="flex items-center gap-3 px-2">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold text-white">{initials}</span>
            <div className="min-w-0">
              <div className="truncate font-semibold text-white">{user?.full_name}</div>
              <div className="text-xs text-slate-400">{user && ROLE_LABEL[user.role]}</div>
            </div>
          </div>
          <button onClick={logout} className="mt-2 flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-slate-400 hover:bg-white/5 hover:text-white">
            <Icon name="logout" size={17} /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Téléphone : bandeau */}
        <div className="sticky top-0 z-10 flex items-center justify-between bg-nav px-4 py-2 text-white md:hidden print:hidden">
          <Logo size={26} />
          <OfflineBadge />
          <button onClick={logout} className="min-h-11 px-2 text-sm underline underline-offset-4">
            Se déconnecter
          </button>
        </div>
        <main className="mx-auto w-full max-w-[88rem] min-w-0 flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 md:px-10 md:pb-12 md:pt-9 print:p-0"><OfflineBar />
          {user?.is_demo && (
            <p role="status" className="mb-5 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900 print:hidden">
              <Icon name="shield" size={17} className="shrink-0 text-sky-600" /> <span><strong>Mode démonstration</strong> : données fictives, remises à zéro chaque jour. Vous pouvez tout essayer.</span>
            </p>
          )}
          <BillingBanner />
          {children}
        </main>
      </div>

      {/* Téléphone : navigation du bas */}
      <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 flex overflow-x-auto border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-pop backdrop-blur md:hidden print:hidden">
        {ready.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={isActive(i.href) ? "page" : undefined}
            className={`flex min-h-16 min-w-24 flex-auto shrink-0 flex-col items-center justify-center gap-1 whitespace-nowrap px-3 text-xs ${isActive(i.href) ? "font-semibold text-accent" : "text-sub"}`}
          >
            <Icon name={i.icon} size={21} />
            <span className="flex items-center">{i.label}{badge(i.href)}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
