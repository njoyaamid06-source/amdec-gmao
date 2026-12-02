import type { EquipmentStatus } from "./types";

export const STATUS_LABEL: Record<EquipmentStatus, string> = {
  operational: "En service",
  degraded: "Dégradé",
  down: "En panne",
  retired: "Retiré",
};

export const STATUS_STYLE: Record<EquipmentStatus, string> = {
  operational: "bg-emerald-50 text-emerald-800",
  degraded: "bg-amber-50 text-amber-900",
  down: "bg-red-50 text-red-800",
  retired: "bg-slate-100 text-slate-700",
};

export const CRITICALITY_LABEL: Record<number, string> = {
  1: "Faible",
  2: "Moyenne",
  3: "Critique",
};

export const ROLE_LABEL = {
  admin: "Administrateur",
  technician: "Technicien",
  requester: "Demandeur",
} as const;

import type { Priority, RequestStatus } from "./types";

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  critical: "Critique",
};

export const PRIORITY_STYLE: Record<Priority, string> = {
  low: "bg-slate-50 text-slate-600 ring-1 ring-slate-200",
  normal: "bg-slate-100 text-slate-700",
  high: "bg-orange-50 text-orange-900",
  critical: "bg-red-50 text-red-800",
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  new: "À traiter",
  accepted: "Acceptée",
  rejected: "Rejetée",
};

export const REQUEST_STATUS_STYLE: Record<RequestStatus, string> = {
  new: "bg-blue-50 text-blue-800",
  accepted: "bg-emerald-50 text-emerald-800",
  rejected: "bg-slate-100 text-slate-700",
};

import type { WoKind, WoStatus } from "./types";

export const WO_STATUS_LABEL: Record<WoStatus, string> = {
  open: "Ouvert",
  in_progress: "En cours",
  waiting_part: "En attente de pièce",
  closed: "Clôturé",
  cancelled: "Annulé",
};

export const WO_STATUS_STYLE: Record<WoStatus, string> = {
  open: "bg-blue-50 text-blue-800",
  in_progress: "bg-indigo-50 text-indigo-800",
  waiting_part: "bg-amber-50 text-amber-900",
  closed: "bg-emerald-50 text-emerald-800",
  cancelled: "bg-slate-100 text-slate-700",
};

export const KIND_LABEL: Record<WoKind, string> = { corrective: "Correctif", preventive: "Préventif" };
