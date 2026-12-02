export interface Billing {
  state: "trial" | "active" | "past_due" | "expired";
  can_write: boolean;
  trial_ends_at: string;
  trial_days_left: number;
  subscription_status: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  payments_enabled: boolean;
  price_label: string | null;
  trial_days: number;
}
