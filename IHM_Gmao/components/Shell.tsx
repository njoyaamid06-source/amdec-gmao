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
import { OfflineBadge, OfflineBar, OnlinePill } from "./OfflineBar";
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
  const [more, setMore] = useState(false);

  // Téléphone : 4 écrans dans la barre du bas, le reste dans le menu « Plus »
  const PRIMARY = ["/tableau-de-bord", "/ordres", "/demandes", "/equipements", "/planning"];
  const bottom = PRIMARY.map((h) => ready.find((i) => i.href === h)).filter((i): i is NavItem => !!i).slice(0, 4);
  const rest = ready.filter((i) => !bottom.includes(i));
  const moreActive = rest.some((i) => path === i.href || path.startsWith(i.href + "/"));
  useEffect(() => { setMore(false); }, [path]);
  useEffect(() => {
    if (!more) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [more]);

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
        <div className="sticky top-0 z-10 flex items-center justify-between bg-nav px-4 py-2.5 text-white md:hidden print:hidden">
          <Logo size={26} />
          <div className="flex items-center gap-3">
            <OnlinePill />
            <button onClick={() => setMore(true)} aria-label="Ouvrir le menu du profil" className="flex h-11 w-11 items-center justify-center">
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold">{initials}</span>
            </button>
          </div>
        </div>
        <main className="mx-auto w-full max-w-[88rem] min-w-0 flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 md:px-10 md:pb-12 md:pt-9 print:p-0"><OfflineBar />
          {user?.is_demo && (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 md:mb-5 md:px-4 md:py-2.5 text-sm text-sky-900 print:hidden">
              <Icon name="shield" size={17} className="shrink-0 text-sky-600" /> <span><strong>Mode démonstration</strong> : données fictives<span className="hidden sm:inline">, remises à zéro chaque jour. Vous pouvez tout essayer.</span></span>
            </p>
          )}
          <BillingBanner />
          {children}
        </main>
      </div>

      {/* Téléphone : navigation du bas */}
      <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-pop backdrop-blur md:hidden print:hidden">
        {bottom.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={isActive(i.href) ? "page" : undefined}
            className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[0.68rem] ${isActive(i.href) ? "font-bold text-accent" : "text-sub"}`}
          >
            <span className={`relative flex rounded-full px-4 py-1 ${isActive(i.href) ? "bg-accentsoft" : ""}`}>
              <Icon name={i.icon} size={21} />
              {i.href === "/demandes" && pending > 0 && <span className="absolute -right-0.5 -top-1 rounded-full bg-accent px-1.5 text-[0.62rem] font-bold leading-4 text-white">{pending}<span className="sr-only"> à traiter</span></span>}
            </span>
            {i.href === "/tableau-de-bord" ? "Accueil" : i.href === "/ordres" ? "Ordres" : i.label}
          </Link>
        ))}
        <button
          onClick={() => setMore(true)}
          aria-haspopup="dialog"
          className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[0.68rem] ${moreActive || more ? "font-bold text-accent" : "text-sub"}`}
        >
          <span className={`flex rounded-full px-4 py-1 ${moreActive || more ? "bg-accentsoft" : ""}`}><Icon name="users" size={21} /></span>
          Plus
        </button>
      </nav>

      {/* Téléphone : menu « Plus » */}
      {more && (
        <div className="fixed inset-0 z-30 md:hidden print:hidden">
          <button aria-label="Fermer le menu" onClick={() => setMore(false)} className="absolute inset-0 bg-nav/50" />
          <div role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-pop">
            <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 font-bold text-white">{initials}</span>
              <div className="min-w-0">
                <div className="truncate font-semibold">{user?.full_name}</div>
                <div className="text-sm text-sub">{user && ROLE_LABEL[user.role]}</div>
              </div>
            </div>
            <ul className="py-1">
              {rest.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} className="flex min-h-14 items-center gap-3.5 text-[0.95rem] font-medium">
                    <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-leafsoft text-ok"><Icon name={i.icon} size={19} /></span>
                    {i.label}
                    <Icon name="chevron" size={18} className="ml-auto text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-t border-line pt-1">
              <button onClick={logout} className="flex min-h-14 w-full items-center gap-3.5 text-[0.95rem] font-medium text-danger">
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50"><Icon name="logout" size={19} /></span>
                Se déconnecter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
