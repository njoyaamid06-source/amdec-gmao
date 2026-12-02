import { PRIORITY_LABEL, PRIORITY_STYLE, WO_STATUS_LABEL, WO_STATUS_STYLE } from "@/lib/labels";
import type { Priority, WoStatus } from "@/lib/types";

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-sm ${PRIORITY_STYLE[priority]}`}>{PRIORITY_LABEL[priority]}</span>;
}

export function WoStatusBadge({ status }: { status: WoStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-sm ${WO_STATUS_STYLE[status]}`}>{WO_STATUS_LABEL[status]}</span>;
}
