export const CATEGORIES = [
  "Food",
  "Breakfast",
  "Lunch",
  "Dinner",
  "Snacks",
  "Groceries",
  "Rent",
  "Petrol",
  "Recharge",
  "Shopping",
  "Clothing",
  "Entertainment",
  "Travel",
  "Health",
  "Other",
] as const;

export type ExpenseCategory = (typeof CATEGORIES)[number];

export const PAYMENT_METHODS = ["UPI", "Cash", "Card", "Other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const QUICK_AMOUNTS = [10, 20, 50, 100, 150, 200] as const;

export const DEFAULT_TIMEZONE = "Asia/Kolkata";
export const DEFAULT_DAILY_LIMIT = 200;
export const DEFAULT_WEEKLY_LIMIT = 1400;
export const DEFAULT_MONTHLY_LIMIT = 6000;

export const CATEGORY_META: Record<
  ExpenseCategory,
  { color: string; bgClass: string; textClass: string; badgeHex: string }
> = {
  Food: { color: "#10b981", bgClass: "bg-emerald-500/12", textClass: "text-emerald-600 dark:text-emerald-400", badgeHex: "#10b981" },
  Breakfast: { color: "#f59e0b", bgClass: "bg-amber-500/12", textClass: "text-amber-600 dark:text-amber-400", badgeHex: "#f59e0b" },
  Lunch: { color: "#f97316", bgClass: "bg-orange-500/12", textClass: "text-orange-600 dark:text-orange-400", badgeHex: "#f97316" },
  Dinner: { color: "#8b5cf6", bgClass: "bg-violet-500/12", textClass: "text-violet-600 dark:text-violet-400", badgeHex: "#8b5cf6" },
  Snacks: { color: "#ec4899", bgClass: "bg-pink-500/12", textClass: "text-pink-600 dark:text-pink-400", badgeHex: "#ec4899" },
  Groceries: { color: "#22c55e", bgClass: "bg-green-500/12", textClass: "text-green-600 dark:text-green-400", badgeHex: "#22c55e" },
  Rent: { color: "#6366f1", bgClass: "bg-indigo-500/12", textClass: "text-indigo-600 dark:text-indigo-400", badgeHex: "#6366f1" },
  Petrol: { color: "#ef4444", bgClass: "bg-red-500/12", textClass: "text-red-600 dark:text-red-400", badgeHex: "#ef4444" },
  Recharge: { color: "#06b6d4", bgClass: "bg-cyan-500/12", textClass: "text-cyan-600 dark:text-cyan-400", badgeHex: "#06b6d4" },
  Shopping: { color: "#3b82f6", bgClass: "bg-blue-500/12", textClass: "text-blue-600 dark:text-blue-400", badgeHex: "#3b82f6" },
  Clothing: { color: "#a855f7", bgClass: "bg-purple-500/12", textClass: "text-purple-600 dark:text-purple-400", badgeHex: "#a855f7" },
  Entertainment: { color: "#e11d48", bgClass: "bg-rose-500/12", textClass: "text-rose-600 dark:text-rose-400", badgeHex: "#e11d48" },
  Travel: { color: "#0ea5e9", bgClass: "bg-sky-500/12", textClass: "text-sky-600 dark:text-sky-400", badgeHex: "#0ea5e9" },
  Health: { color: "#14b8a6", bgClass: "bg-teal-500/12", textClass: "text-teal-600 dark:text-teal-400", badgeHex: "#14b8a6" },
  Other: { color: "#64748b", bgClass: "bg-slate-500/12", textClass: "text-slate-600 dark:text-slate-400", badgeHex: "#64748b" },
};

export interface AlertRule {
  id: string;
  scope: "daily" | "weekly" | "monthly";
  mode: "percentage" | "amount";
  value: number;
  label: string;
  enabled: boolean;
}

export const DEFAULT_ALERT_RULES: AlertRule[] = [
  { id: "daily-50", scope: "daily", mode: "percentage", value: 50, label: "Half budget used", enabled: true },
  { id: "daily-75", scope: "daily", mode: "percentage", value: 75, label: "75% budget used", enabled: true },
  { id: "daily-90", scope: "daily", mode: "percentage", value: 90, label: "Almost at limit", enabled: true },
  { id: "daily-100", scope: "daily", mode: "percentage", value: 100, label: "Daily budget reached", enabled: true },
  { id: "weekly-80", scope: "weekly", mode: "percentage", value: 80, label: "80% of weekly budget used", enabled: true },
  { id: "weekly-100", scope: "weekly", mode: "percentage", value: 100, label: "Weekly budget reached", enabled: true },
  { id: "monthly-80", scope: "monthly", mode: "percentage", value: 80, label: "80% of monthly budget used", enabled: true },
  { id: "monthly-100", scope: "monthly", mode: "percentage", value: 100, label: "Monthly budget reached", enabled: true },
];
