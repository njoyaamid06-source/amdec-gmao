import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Logo } from "./Logo";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/labels";
import type { EquipmentStatus } from "@/lib/types";

export const inputCls =
  "w-full min-h-12 rounded-md border border-[#8A948B] bg-white px-3 text-base text-ink placeholder:text-sub/70 disabled:bg-paper";

type Variant = "primary" | "secondary" | "quiet";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accentdark",
  secondary: "border border-[#8A948B] bg-white text-ink hover:bg-paper",
  quiet: "text-ink hover:bg-black/5",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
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
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3 print:hidden">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sub">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </header>
  );
}

export function StatusBadge({ status }: { status: EquipmentStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-sm ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

/** Cadre commun aux pages de connexion et d'inscription. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="bg-nav px-6 py-8 text-white md:flex md:w-2/5 md:flex-col md:justify-between md:px-12 md:py-14">
        <div className="text-2xl"><Logo size={40} /></div>
        <p className="mt-6 max-w-sm text-xl leading-snug text-slate-200 md:mt-0 md:text-3xl">
          La maintenance de votre atelier, du signalement à la clôture.
        </p>
      </div>
      <main className="flex flex-1 items-start justify-center px-6 py-10 md:items-center">
        <div className="w-full max-w-sm">
          <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
