import { CATEGORIES, DEFAULT_TIMEZONE } from "./constants";
import { fromPaise, roundINR, toPaise } from "./format";
import {
  addDaysToDateKey,
  getDaysInMonth,
  getLocalDateKey,
  getLocalParts,
  getMonthEndKey,
  getMonthStartKey,
  getPreviousMonthKey,
  getWeekRangeForDateKey,
  normalizeTimeZone,
} from "./timezone";
import { computeDashboardMetrics } from "./calculations";
import type { BudgetConfigData, ExpenseRecord } from "./types";

export interface DailyChartPoint {
  dateKey: string;
  label: string;
  amount: number;
  count: number;
  limit: number;
  exceeded: boolean;
}

export interface WeeklyChartPoint {
  weekKey: string;
  label: string;
  startKey: string;
  endKey: string;
  amount: number;
  count: number;
  limit: number;
}

export interface MonthlyChartPoint {
  monthKey: string;
  label: string;
  amount: number;
  count: number;
  limit: number;
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  count: number;
  percentage: number;
  budgetLimit: number | null;
  utilizationPct: number | null;
}

export interface MonthComparison {
  currentMonthKey: string;
  previousMonthKey: string;
  currentTotal: number;
  previousTotal: number;
  deltaAmount: number;
  deltaPct: number | null;
  currentDailyAvg: number;
  previousDailyAvg: number;
  currentCount: number;
  previousCount: number;
}

export interface AnalyticsSummary {
  metrics: ReturnType<typeof computeDashboardMetrics>;
  dailySeries: DailyChartPoint[];
  weeklySeries: WeeklyChartPoint[];
  monthlySeries: MonthlyChartPoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  paymentMethodBreakdown: Array<{ method: string; amount: number; count: number; percentage: number }>;
  monthComparison: MonthComparison;
}

function formatShortDayLabel(dateKey: string): string {
  const [, m, d] = dateKey.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(d)} ${months[Number(m) - 1] || ""}`;
}

function formatShortMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m) - 1] || ""} '${y.slice(2)}`;
}

export function computeAnalytics(
  expenses: ExpenseRecord[],
  config: BudgetConfigData,
  options?: { now?: Date; userCreatedAt?: Date | string; monthKey?: string; daysWindow?: number }
): AnalyticsSummary {
  const now = options?.now ?? new Date();
  const tz = normalizeTimeZone(config.timezone || DEFAULT_TIMEZONE);
  const metrics = computeDashboardMetrics(expenses, config, {
    now,
    userCreatedAt: options?.userCreatedAt,
    targetMonthKey: options?.monthKey,
  });

  const active = expenses.filter((e) => !e.deletedAt && e.amount > 0);
  const todayKey = getLocalDateKey(now, tz);
  const targetMonthKey = options?.monthKey || metrics.monthKey;
  const previousMonthKey = getPreviousMonthKey(targetMonthKey);

  const dayTotals: Record<string, { paise: number; count: number }> = {};
  const weekTotals: Record<string, { paise: number; count: number }> = {};
  const monthTotals: Record<string, { paise: number; count: number }> = {};
  const selectedMonthCategories: Record<string, { paise: number; count: number }> = {};
  const selectedMonthPayments: Record<string, { paise: number; count: number }> = {};

  let prevMonthCount = 0;
  let curMonthCount = 0;

  for (const exp of active) {
    const p = toPaise(exp.amount);
    const dk = getLocalDateKey(exp.occurredAt, tz);
    const mk = dk.slice(0, 7);
    const { weekKey } = getWeekRangeForDateKey(dk);

    dayTotals[dk] = { paise: (dayTotals[dk]?.paise || 0) + p, count: (dayTotals[dk]?.count || 0) + 1 };
    weekTotals[weekKey] = { paise: (weekTotals[weekKey]?.paise || 0) + p, count: (weekTotals[weekKey]?.count || 0) + 1 };
    monthTotals[mk] = { paise: (monthTotals[mk]?.paise || 0) + p, count: (monthTotals[mk]?.count || 0) + 1 };

    if (mk === targetMonthKey) {
      curMonthCount += 1;
      selectedMonthCategories[exp.category] = {
        paise: (selectedMonthCategories[exp.category]?.paise || 0) + p,
        count: (selectedMonthCategories[exp.category]?.count || 0) + 1,
      };
      selectedMonthPayments[exp.paymentMethod] = {
        paise: (selectedMonthPayments[exp.paymentMethod]?.paise || 0) + p,
        count: (selectedMonthPayments[exp.paymentMethod]?.count || 0) + 1,
      };
    } else if (mk === previousMonthKey) {
      prevMonthCount += 1;
    }
  }

  // 1. Daily series (default last 14 days up to today, or full selected month if historical month selected)
  const dailySeries: DailyChartPoint[] = [];
  if (options?.monthKey && options.monthKey !== getLocalDateKey(now, tz).slice(0, 7)) {
    const start = getMonthStartKey(options.monthKey);
    const end = getMonthEndKey(options.monthKey);
    let cursor = start;
    while (cursor <= end) {
      const entry = dayTotals[cursor] || { paise: 0, count: 0 };
      const amt = fromPaise(entry.paise);
      dailySeries.push({
        dateKey: cursor,
        label: formatShortDayLabel(cursor),
        amount: amt,
        count: entry.count,
        limit: config.dailyLimit,
        exceeded: amt > config.dailyLimit,
      });
      cursor = addDaysToDateKey(cursor, 1);
    }
  } else {
    const windowDays = options?.daysWindow ?? 14;
    for (let i = windowDays - 1; i >= 0; i--) {
      const dk = addDaysToDateKey(todayKey, -i);
      const entry = dayTotals[dk] || { paise: 0, count: 0 };
      const amt = fromPaise(entry.paise);
      dailySeries.push({
        dateKey: dk,
        label: formatShortDayLabel(dk),
        amount: amt,
        count: entry.count,
        limit: config.dailyLimit,
        exceeded: amt > config.dailyLimit,
      });
    }
  }

  // 2. Weekly series (last 8 weeks)
  const weeklySeries: WeeklyChartPoint[] = [];
  const curWeek = getWeekRangeForDateKey(todayKey);
  for (let w = 7; w >= 0; w--) {
    const refDay = addDaysToDateKey(curWeek.weekStartKey, -w * 7);
    const range = getWeekRangeForDateKey(refDay);
    const entry = weekTotals[range.weekKey] || { paise: 0, count: 0 };
    weeklySeries.push({
      weekKey: range.weekKey,
      label: formatShortDayLabel(range.weekStartKey),
      startKey: range.weekStartKey,
      endKey: range.weekEndKey,
      amount: fromPaise(entry.paise),
      count: entry.count,
      limit: config.weeklyLimit,
    });
  }

  // 3. Monthly series (last 6 months ending at targetMonthKey)
  const monthlySeries: MonthlyChartPoint[] = [];
  const monthKeys: string[] = [];
  let mkCursor = targetMonthKey;
  for (let m = 0; m < 6; m++) {
    monthKeys.unshift(mkCursor);
    mkCursor = getPreviousMonthKey(mkCursor);
  }
  for (const mk of monthKeys) {
    const entry = monthTotals[mk] || { paise: 0, count: 0 };
    monthlySeries.push({
      monthKey: mk,
      label: formatShortMonthLabel(mk),
      amount: fromPaise(entry.paise),
      count: entry.count,
      limit: config.monthlyLimit,
    });
  }

  // 4. Category breakdown (selected month)
  const totalSelectedPaise = Object.values(selectedMonthCategories).reduce((s, x) => s + x.paise, 0);
  const categoryBreakdown: CategoryBreakdownItem[] = CATEGORIES.map((cat) => {
    const entry = selectedMonthCategories[cat];
    const amt = entry ? fromPaise(entry.paise) : 0;
    const count = entry ? entry.count : 0;
    const budgetLimit = config.categoryBudgets?.[cat] ?? null;
    const pct = totalSelectedPaise > 0 && entry ? Math.round((entry.paise / totalSelectedPaise) * 1000) / 10 : 0;
    const utilizationPct =
      budgetLimit && budgetLimit > 0 ? Math.round((amt / budgetLimit) * 1000) / 10 : null;
    return {
      category: cat,
      amount: amt,
      count,
      percentage: pct,
      budgetLimit,
      utilizationPct,
    };
  })
    .filter((item) => item.amount > 0 || (item.budgetLimit && item.budgetLimit > 0))
    .sort((a, b) => b.amount - a.amount);

  // 5. Payment method breakdown
  const paymentMethodBreakdown = Object.entries(selectedMonthPayments)
    .map(([method, entry]) => ({
      method,
      amount: fromPaise(entry.paise),
      count: entry.count,
      percentage: totalSelectedPaise > 0 ? Math.round((entry.paise / totalSelectedPaise) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // 6. Current vs Previous month comparison
  const curTotal = fromPaise(monthTotals[targetMonthKey]?.paise || 0);
  const prevTotal = fromPaise(monthTotals[previousMonthKey]?.paise || 0);
  const deltaAmount = roundINR(curTotal - prevTotal);
  const deltaPct = prevTotal > 0 ? Math.round(((curTotal - prevTotal) / prevTotal) * 1000) / 10 : null;
  const prevMonthDays = getDaysInMonth(previousMonthKey);

  const monthComparison: MonthComparison = {
    currentMonthKey: targetMonthKey,
    previousMonthKey,
    currentTotal: curTotal,
    previousTotal: prevTotal,
    deltaAmount,
    deltaPct,
    currentDailyAvg: metrics.monthlyAverageDailySpend,
    previousDailyAvg: roundINR(prevTotal / prevMonthDays),
    currentCount: curMonthCount,
    previousCount: prevMonthCount,
  };

  return {
    metrics,
    dailySeries,
    weeklySeries,
    monthlySeries,
    categoryBreakdown,
    paymentMethodBreakdown,
    monthComparison,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(expenses: ExpenseRecord[], timeZone = DEFAULT_TIMEZONE): string {
  const tz = normalizeTimeZone(timeZone);
  const header = ["ID", "Date (Local)", "Time (Local)", "Amount (INR)", "Category", "Payment Method", "Description", "Timestamp (ISO)"];
  const rows = expenses
    .filter((e) => !e.deletedAt)
    .slice()
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .map((exp) => {
      const p = getLocalParts(exp.occurredAt, tz);
      const timeStr = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
      return [
        escapeCsvCell(exp.id),
        escapeCsvCell(p.dateKey),
        escapeCsvCell(timeStr),
        escapeCsvCell(roundINR(exp.amount).toFixed(2)),
        escapeCsvCell(exp.category),
        escapeCsvCell(exp.paymentMethod),
        escapeCsvCell(exp.description || ""),
        escapeCsvCell(exp.occurredAt),
      ].join(",");
    });

  // UTF-8 BOM ensures Excel renders ₹ and text cleanly
  return "\uFEFF" + [header.join(","), ...rows].join("\r\n");
}
