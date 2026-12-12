import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/labels";
import type { EquipmentStatus } from "@/lib/types";

export const inputCls =
  "w-full min-h-12 rounded-lg border border-slate-300 bg-white px-3.5 text-base text-ink shadow-sm placeholder:text-sub/70 disabled:bg-paper";

type Variant = "primary" | "secondary" | "quiet";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white shadow-sm hover:bg-accentdark",
  secondary: "border border-slate-300 bg-white text-ink shadow-sm hover:bg-mist",
  quiet: "text-ink hover:bg-slate-900/5",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="text-sm text-sub">{hint}</p>}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3.5 py-2.5 text-sm text-danger">
      {message}
    </p>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-3 print:hidden">
      <div>
        <h1 className="text-[1.65rem] font-semibold leading-tight text-forest">{title}</h1>
        {subtitle && <p className="mt-1 text-[0.95rem] text-sub">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Pastille d'état : un point de couleur et le libellé. */
export function Pill({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-black/5 ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: EquipmentStatus }) {
  return <Pill className={STATUS_STYLE[status]}>{STATUS_LABEL[status]}</Pill>;
}

/** Cadre commun aux pages de connexion et d'inscription. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  const points: { icon: IconName; text: string }[] = [
    { icon: "inbox", text: "Les signalements arrivent par QR code, sans compte à créer" },
    { icon: "wrench", text: "Ordres de travail, préventif et planning au même endroit" },
    { icon: "trend", text: "MTBF, MTTR et retards calculés pour vous" },
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="relative overflow-hidden bg-nav px-6 py-8 text-white md:flex md:w-[46%] md:flex-col md:justify-between md:px-14 md:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-400/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative text-2xl"><Logo size={40} /></div>
        <div className="relative mt-8 md:mt-0">
          <p className="max-w-md text-2xl font-semibold leading-snug tracking-tight md:text-[2.1rem]">
            La maintenance de votre atelier, du signalement à la clôture.
          </p>
          <ul className="mt-8 hidden max-w-md flex-col gap-4 md:flex">
            {points.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-[0.95rem] text-slate-300">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-300"><Icon name={p.icon} size={17} /></span>
                <span className="pt-1">{p.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative hidden text-sm text-slate-400 md:block">GMAO en ligne pour ateliers et petites usines</p>
      </div>
      <main className="flex flex-1 items-start justify-center px-6 py-10 md:items-center">
        <div className="w-full max-w-sm">
          <h1 className="mb-1.5 text-[1.75rem] font-semibold text-forest">{title}</h1>
          <div className="mb-7 h-1 w-10 rounded-full bg-emerald-500" />
          {children}
        </div>
      </main>
    </div>
  );
}
