import type { AlertRule, ExpenseCategory, PaymentMethod } from "./constants";

export interface ExpenseRecord {
  id: string;
  clientId?: string | null;
  userId?: string;
  amount: number;
  category: ExpenseCategory;
  description: string;
  paymentMethod: PaymentMethod;
  occurredAt: string; // ISO UTC string
  updatedAt: string;
  deletedAt?: string | null;
  pendingSync?: boolean;
}

export interface BudgetConfigData {
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
  rolloverEnabled: boolean;
  timezone: string;
  categoryBudgets: Partial<Record<ExpenseCategory, number>>;
  alertRules: AlertRule[];
}

export interface AlertLogRecord {
  id: string;
  ruleKey: string;
  periodKey: string;
  scope: "daily" | "weekly" | "monthly" | "category";
  severity: "info" | "warning" | "danger";
  title: string;
  message: string;
  thresholdAmount: number;
  spentAmount: number;
  triggeredAt: string;
  dismissedAt?: string | null;
}

export interface DailyProgressMetrics {
  dateKey: string;
  yesterdayDateKey: string;
  monthKey: string;
  weekKey: string;
  weekStartKey: string;
  weekEndKey: string;
  dailyLimit: number;
  effectiveDailyLimit: number;
  rolloverCarryover: number;
  todaySpent: number;
  yesterdaySpent: number;
  dailyRemaining: number;
  remainingClamped: number;
  exceededBy: number;
  dailyUtilizationPct: number;
  todayTransactionCount: number;
  weekSpent: number;
  weeklyLimit: number;
  weeklyRemaining: number;
  weeklyUtilizationPct: number;
  monthSpent: number;
  monthlyLimit: number;
  monthlyRemaining: number;
  monthlyUtilizationPct: number;
  trackingDaysInMonth: number;
  monthlyAverageDailySpend: number;
  activeDaysAverageDailySpend: number;
  highestSpendingDay: { dateKey: string; amount: number } | null;
  lowestSpendingDay: { dateKey: string; amount: number } | null;
  daysExceededThisMonth: number;
  savingsAgainstBudget: number;
  expectedBudgetToDate: number;
  categoryTotalsThisMonth: Record<string, number>;
  categoryTotalsThisWeek: Record<string, number>;
  categoryTotalsPreviousWeek: Record<string, number>;
  categoryTotalsPreviousMonth: Record<string, number>;
  previousMonthSpent: number;
}

export interface SmartInsight {
  id: string;
  type: "category_trend" | "average_daily" | "budget_days" | "top_category" | "savings_tip" | "pace";
  severity: "positive" | "neutral" | "warning";
  title: string;
  message: string;
}

export interface TriggeredAlertCandidate {
  ruleKey: string;
  periodKey: string;
  scope: "daily" | "weekly" | "monthly" | "category";
  severity: "info" | "warning" | "danger";
  title: string;
  message: string;
  thresholdAmount: number;
  spentAmount: number;
  shouldNotify: boolean;
}
