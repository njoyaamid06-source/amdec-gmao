import { PRIORITY_LABEL, PRIORITY_STYLE, WO_STATUS_LABEL, WO_STATUS_STYLE } from "@/lib/labels";
import type { Priority, WoStatus } from "@/lib/types";
import { Pill } from "./ui";

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Pill className={PRIORITY_STYLE[priority]}>{PRIORITY_LABEL[priority]}</Pill>;
}

export function WoStatusBadge({ status }: { status: WoStatus }) {
  return <Pill className={WO_STATUS_STYLE[status]}>{WO_STATUS_LABEL[status]}</Pill>;
}
