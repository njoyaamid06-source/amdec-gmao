"use client";

import { ReactNode, useId, useState } from "react";
import { Icon, type IconName } from "./Icon";

/**
 * Section repliable. Sur téléphone, l'en-tête se touche pour ouvrir ou fermer ;
 * sur ordinateur, le contenu reste toujours visible.
 */
export function Fold({ icon, title, meta, defaultOpen = false, children }: { icon: IconName; title: string; meta?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="rounded-xl border border-line bg-white shadow-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left md:min-h-12 md:cursor-default"
        >
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-leafsoft text-ok"><Icon name={icon} size={17} /></span>
          <span className="font-semibold">{title}</span>
          {meta != null && <span className="ml-auto text-sm font-normal text-sub">{meta}</span>}
          <Icon name="chevron" size={18} className={`shrink-0 text-slate-400 transition-transform md:hidden ${meta == null ? "ml-auto" : ""} ${open ? "rotate-90" : ""}`} />
        </button>
      </h2>
      <div id={id} className={`px-4 pb-4 ${open ? "block" : "hidden md:block"}`}>{children}</div>
    </section>
  );
}
