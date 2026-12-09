import { DEFAULT_DAILY_LIMIT, DEFAULT_MONTHLY_LIMIT, DEFAULT_TIMEZONE, DEFAULT_WEEKLY_LIMIT } from "./constants";
import { fromPaise, roundINR, toPaise } from "./format";
import {
  addDaysToDateKey,
  diffDaysDateKeys,
  getLocalDateKey,
  getLocalMonthKey,
  getMonthStartKey,
  getPreviousMonthKey,
  getWeekRangeForDateKey,
  normalizeTimeZone,
} from "./timezone";
import type { BudgetConfigData, DailyProgressMetrics, ExpenseRecord } from "./types";

export function computeDashboardMetrics(
  expenses: ExpenseRecord[],
  config: BudgetConfigData,
  options?: { now?: Date; userCreatedAt?: Date | string; targetMonthKey?: string }
): DailyProgressMetrics {
  const now = options?.now ?? new Date();
  const timezone = normalizeTimeZone(config.timezone || DEFAULT_TIMEZONE);
  const todayKey = getLocalDateKey(now, timezone);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const currentMonthKey = options?.targetMonthKey || getLocalMonthKey(now, timezone);
  const previousMonthKey = getPreviousMonthKey(currentMonthKey);
  const monthStartKey = getMonthStartKey(currentMonthKey);
  const { weekStartKey, weekEndKey, weekKey } = getWeekRangeForDateKey(todayKey);
  const prevWeekStartKey = addDaysToDateKey(weekStartKey, -7);
  const prevWeekEndKey = addDaysToDateKey(weekEndKey, -7);

  const dailyLimit = Math.max(0, config.dailyLimit ?? DEFAULT_DAILY_LIMIT);
  const weeklyLimit = Math.max(0, config.weeklyLimit ?? DEFAULT_WEEKLY_LIMIT);
  const monthlyLimit = Math.max(0, config.monthlyLimit ?? DEFAULT_MONTHLY_LIMIT);

  const dailyTotalsPaise: Record<string, number> = {};
  const categoryThisMonthPaise: Record<string, number> = {};
  const categoryPrevMonthPaise: Record<string, number> = {};
  const categoryThisWeekPaise: Record<string, number> = {};
  const categoryPrevWeekPaise: Record<string, number> = {};

  let todayPaise = 0;
  let todayTransactionCount = 0;
  let yesterdayPaise = 0;
  let weekPaise = 0;
  let monthPaise = 0;
  let prevMonthPaise = 0;
  let earliestExpenseInMonthKey: string | null = null;

  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    const p = toPaise(exp.amount);
    if (p <= 0) continue;

    const expDateKey = getLocalDateKey(exp.occurredAt, timezone);
    const expMonthKey = expDateKey.slice(0, 7);

    dailyTotalsPaise[expDateKey] = (dailyTotalsPaise[expDateKey] || 0) + p;

    if (expDateKey === todayKey) {
      todayPaise += p;
      todayTransactionCount += 1;
    }
    if (expDateKey === yesterdayKey) {
      yesterdayPaise += p;
    }
    if (expDateKey >= weekStartKey && expDateKey <= weekEndKey) {
      weekPaise += p;
      categoryThisWeekPaise[exp.category] = (categoryThisWeekPaise[exp.category] || 0) + p;
    }
    if (expDateKey >= prevWeekStartKey && expDateKey <= prevWeekEndKey) {
      categoryPrevWeekPaise[exp.category] = (categoryPrevWeekPaise[exp.category] || 0) + p;
    }
    if (expMonthKey === currentMonthKey) {
      monthPaise += p;
      categoryThisMonthPaise[exp.category] = (categoryThisMonthPaise[exp.category] || 0) + p;
      if (!earliestExpenseInMonthKey || expDateKey < earliestExpenseInMonthKey) {
        earliestExpenseInMonthKey = expDateKey;
      }
    }
    if (expMonthKey === previousMonthKey) {
      prevMonthPaise += p;
      categoryPrevMonthPaise[exp.category] = (categoryPrevMonthPaise[exp.category] || 0) + p;
    }
  }

  const userCreatedDateKey = options?.userCreatedAt
    ? getLocalDateKey(options.userCreatedAt, timezone)
    : todayKey;

  let startTrackKey = userCreatedDateKey < monthStartKey ? monthStartKey : userCreatedDateKey;
  if (earliestExpenseInMonthKey && earliestExpenseInMonthKey < startTrackKey) {
    startTrackKey = earliestExpenseInMonthKey < monthStartKey ? monthStartKey : earliestExpenseInMonthKey;
  }
  if (startTrackKey > todayKey) {
    startTrackKey = todayKey;
  }

  // Rollover calculation across days in current month up to yesterday
  const dailyLimitPaise = toPaise(dailyLimit);
  let carryPaise = 0;
  let daysExceededThisMonth = 0;

  if (startTrackKey <= todayKey) {
    let cursor = startTrackKey;
    while (cursor <= todayKey) {
      const daySpentPaise = dailyTotalsPaise[cursor] || 0;
      const effectiveDayPaise = config.rolloverEnabled ? dailyLimitPaise + carryPaise : dailyLimitPaise;
      if (daySpentPaise > effectiveDayPaise) {
        daysExceededThisMonth += 1;
      }
      if (cursor < todayKey && config.rolloverEnabled) {
        carryPaise = Math.max(0, effectiveDayPaise - daySpentPaise);
      }
      cursor = addDaysToDateKey(cursor, 1);
    }
  }

  const rolloverCarryover = config.rolloverEnabled ? fromPaise(carryPaise) : 0;
  const effectiveDailyLimit = roundINR(dailyLimit + rolloverCarryover);
  const todaySpent = fromPaise(todayPaise);
  const yesterdaySpent = fromPaise(yesterdayPaise);
  const weekSpent = fromPaise(weekPaise);
  const monthSpent = fromPaise(monthPaise);
  const previousMonthSpent = fromPaise(prevMonthPaise);

  const dailyRemaining = roundINR(effectiveDailyLimit - todaySpent);
  const remainingClamped = Math.max(0, dailyRemaining);
  const exceededBy = Math.max(0, roundINR(todaySpent - effectiveDailyLimit));
  const dailyUtilizationPct =
    effectiveDailyLimit > 0
      ? Math.round((todaySpent / effectiveDailyLimit) * 1000) / 10
      : todaySpent > 0
        ? 100
        : 0;

  const weeklyRemaining = roundINR(weeklyLimit - weekSpent);
  const weeklyUtilizationPct =
    weeklyLimit > 0 ? Math.round((weekSpent / weeklyLimit) * 1000) / 10 : weekSpent > 0 ? 100 : 0;

  const monthlyRemaining = roundINR(monthlyLimit - monthSpent);
  const monthlyUtilizationPct =
    monthlyLimit > 0 ? Math.round((monthSpent / monthlyLimit) * 1000) / 10 : monthSpent > 0 ? 100 : 0;

  const trackingDaysInMonth = Math.max(1, diffDaysDateKeys(startTrackKey, todayKey) + 1);
  const monthlyAverageDailySpend = roundINR(monthSpent / trackingDaysInMonth);

  // Highest and lowest spending days in current month
  const monthDayEntries = Object.entries(dailyTotalsPaise)
    .filter(([k, val]) => k.startsWith(currentMonthKey) && val > 0)
    .map(([dateKey, val]) => ({ dateKey, amount: fromPaise(val) }))
    .sort((a, b) => b.amount - a.amount || b.dateKey.localeCompare(a.dateKey));

  const highestSpendingDay = monthDayEntries.length > 0 ? monthDayEntries[0] : null;
  const lowestSpendingDay =
    monthDayEntries.length > 0
      ? monthDayEntries.reduce((min, cur) => (cur.amount < min.amount ? cur : min), monthDayEntries[0])
      : null;

  const activeDaysAverageDailySpend =
    monthDayEntries.length > 0 ? roundINR(monthSpent / monthDayEntries.length) : 0;

  const expectedBudgetToDate = roundINR(trackingDaysInMonth * dailyLimit);
  const savingsAgainstBudget = roundINR(expectedBudgetToDate - monthSpent);

  const mapPaiseToRupees = (rec: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(rec)) {
      out[k] = fromPaise(v);
    }
    return out;
  };

  return {
    dateKey: todayKey,
    yesterdayDateKey: yesterdayKey,
    monthKey: currentMonthKey,
    weekKey,
    weekStartKey,
    weekEndKey,
    dailyLimit,
    effectiveDailyLimit,
    rolloverCarryover,
    todaySpent,
    yesterdaySpent,
    dailyRemaining,
    remainingClamped,
    exceededBy,
    dailyUtilizationPct,
    todayTransactionCount,
    weekSpent,
    weeklyLimit,
    weeklyRemaining,
    weeklyUtilizationPct,
    monthSpent,
    monthlyLimit,
    monthlyRemaining,
    monthlyUtilizationPct,
    trackingDaysInMonth,
    monthlyAverageDailySpend,
    activeDaysAverageDailySpend,
    highestSpendingDay,
    lowestSpendingDay,
    daysExceededThisMonth,
    savingsAgainstBudget,
    expectedBudgetToDate,
    categoryTotalsThisMonth: mapPaiseToRupees(categoryThisMonthPaise),
    categoryTotalsThisWeek: mapPaiseToRupees(categoryThisWeekPaise),
    categoryTotalsPreviousWeek: mapPaiseToRupees(categoryPrevWeekPaise),
    categoryTotalsPreviousMonth: mapPaiseToRupees(categoryPrevMonthPaise),
    previousMonthSpent,
  };
}
