export type Role = "admin" | "technician" | "requester";

export interface Me {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: Role;
  is_demo?: boolean;
}

export interface Site {
  id: string;
  name: string;
  address: string | null;
}

export type EquipmentStatus = "operational" | "degraded" | "down" | "retired";

export interface Equipment {
  id: string;
  name: string;
  site_id: string | null;
  parent_id: string | null;
  code: string | null;
  category: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  status: EquipmentStatus;
  criticality: number;
  commissioned_on: string | null;
  notes: string | null;
  qr_token: string;
  created_at: string;
}

export interface PublicEquipment {
  name: string;
  code: string | null;
}

export type Priority = "low" | "normal" | "high" | "critical";
export type RequestStatus = "new" | "accepted" | "rejected";

export interface InterventionRequest {
  id: string;
  equipment_id: string;
  equipment_name: string;
  requester_name: string;
  requester_contact: string | null;
  description: string;
  priority: Priority;
  status: RequestStatus;
  work_order_id: string | null;
  work_order_number: number | null;
  reject_reason: string | null;
  created_at: string;
}

export interface UserItem {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
}

export interface Habilitation {
  id: string;
  code: string;
  label: string;
}

export interface AcceptResult {
  request_id: string;
  work_order_id: string;
  work_order_number: number;
}

export type WoStatus = "open" | "in_progress" | "waiting_part" | "closed" | "cancelled";
export type WoKind = "corrective" | "preventive";

export interface WorkOrder {
  id: string;
  number: number;
  title: string;
  kind: WoKind;
  status: WoStatus;
  priority: Priority;
  equipment_id: string | null;
  equipment_name: string | null;
  assigned_to: string | null;
  assignee_name: string | null;
  scheduled_for: string | null;
  due_date: string | null;
  is_failure: boolean;
  is_overdue: boolean;
  created_at: string;
}

export interface WorkOrderDetail extends WorkOrder {
  description: string | null;
  started_at: string | null;
  closed_at: string | null;
  downtime_minutes: number | null;
  closing_comment: string | null;
  required_habilitation_id: string | null;
  plan_id: string | null;
  checklist: { id: string; position: number; label: string; is_done: boolean; done_at: string | null; note: string | null }[];
  time_entries: { id: string; user_id: string; user_name: string; minutes: number; note: string | null; logged_at: string }[];
  parts: { id: string; label: string; quantity: number; unit: string | null }[];
  total_minutes: number;
}

export interface UserFull extends UserItem {
  habilitations: { habilitation_id: string; code: string; label: string; expires_on: string | null }[];
}

export interface Plan {
  id: string;
  equipment_id: string;
  equipment_name: string;
  title: string;
  description: string | null;
  trigger_type: "calendar" | "meter";
  interval_days: number | null;
  meter_interval: number | null;
  meter_unit: string | null;
  next_due_date: string | null;
  last_done_at: string | null;
  last_done_meter: number | null;
  assigned_to: string | null;
  assignee_name: string | null;
  required_habilitation_id: string | null;
  estimated_minutes: number | null;
  checklist: string[];
  is_active: boolean;
  current_meter: number | null;
  has_open_order: boolean;
}

export interface PlanTemplate {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  trigger_type: "calendar" | "meter";
  interval_days: number | null;
  meter_interval: number | null;
  meter_unit: string | null;
  checklist: string[];
  is_regulatory: boolean;
  source_note: string | null;
}

export interface Dashboard {
  days: number;
  failures: number;
  downtime_hours: number;
  mtbf_hours: number | null;
  mttr_hours: number | null;
  preventive: { planned: number; done: number; done_on_time: number; rate_pct: number | null };
  open_orders: number;
  by_status: Record<string, number>;
  overdue_total: number;
  overdue: { id: string; number: number; title: string; priority: Priority; days_overdue: number; equipment_name: string | null; assignee_name: string | null }[];
  pending_requests: number;
  equipments_down: number;
  worst_equipments: { equipment_id: string; equipment_name: string; failures: number; downtime_hours: number; mttr_hours: number; mtbf_hours: number }[];
}
