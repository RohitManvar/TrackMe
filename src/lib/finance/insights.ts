import { formatINR, roundINR } from "./format";
import type { DailyProgressMetrics, ExpenseRecord, SmartInsight } from "./types";

export function generateSmartInsights(
  expenses: ExpenseRecord[],
  metrics: DailyProgressMetrics
): SmartInsight[] {
  const active = expenses.filter((e) => !e.deletedAt && e.amount > 0);
  if (active.length === 0) {
    return [];
  }

  const insights: SmartInsight[] = [];

  // 1. Average daily spending vs daily limit
  if (metrics.monthSpent > 0) {
    const diff = roundINR(metrics.dailyLimit - metrics.monthlyAverageDailySpend);
    const overAvg = diff < 0;
    insights.push({
      id: "avg-daily",
      type: "average_daily",
      severity: overAvg ? "warning" : "positive",
      title: "Average Daily Spending",
      message: overAvg
        ? `Your average daily spending is ${formatINR(metrics.monthlyAverageDailySpend)}, which is ${formatINR(Math.abs(diff))} above your ${formatINR(metrics.dailyLimit)} limit.`
        : `Your average daily spending is ${formatINR(metrics.monthlyAverageDailySpend)} (${formatINR(diff)} below your ${formatINR(metrics.dailyLimit)} daily limit).`,
    });
  }

  // 2. Days exceeded this month
  if (metrics.daysExceededThisMonth > 0) {
    insights.push({
      id: "days-exceeded",
      type: "budget_days",
      severity: "warning",
      title: "Daily Limit Adherence",
      message: `You have exceeded your budget on ${metrics.daysExceededThisMonth} ${
        metrics.daysExceededThisMonth === 1 ? "day" : "days"
      } this month.`,
    });
  } else if (metrics.monthSpent > 0) {
    insights.push({
      id: "days-within-budget",
      type: "budget_days",
      severity: "positive",
      title: "On Track This Month",
      message: `You stayed within your ${formatINR(metrics.dailyLimit)} daily budget across all ${metrics.trackingDaysInMonth} tracked ${
        metrics.trackingDaysInMonth === 1 ? "day" : "days"
      } this month.`,
    });
  }

  // 3. Top category this week
  const weekCategories = Object.entries(metrics.categoryTotalsThisWeek).sort((a, b) => b[1] - a[1]);
  if (weekCategories.length > 0 && metrics.weekSpent > 0) {
    const [topCat, topAmt] = weekCategories[0];
    const share = Math.round((topAmt / metrics.weekSpent) * 100);
    insights.push({
      id: "top-category-week",
      type: "top_category",
      severity: "neutral",
      title: "Top Weekly Category",
      message: `${topCat} is your highest expense category this week (${formatINR(topAmt)}, ${share}% of weekly spending).`,
    });
  }

  // 4. Week-over-week category comparison (only if previous week has data for that category)
  const comparisons: Array<{ category: string; pctChange: number; cur: number; prev: number }> = [];
  for (const [cat, curAmt] of Object.entries(metrics.categoryTotalsThisWeek)) {
    const prevAmt = metrics.categoryTotalsPreviousWeek[cat] || 0;
    if (prevAmt > 0 && curAmt !== prevAmt) {
      const pctChange = Math.round(((curAmt - prevAmt) / prevAmt) * 100);
      comparisons.push({ category: cat, pctChange, cur: curAmt, prev: prevAmt });
    }
  }
  comparisons.sort((a, b) => Math.abs(b.pctChange) - Math.abs(a.pctChange));
  if (comparisons.length > 0 && Math.abs(comparisons[0].pctChange) >= 5) {
    const c = comparisons[0];
    const dir = c.pctChange > 0 ? "more" : "less";
    insights.push({
      id: `wow-${c.category}`,
      type: "category_trend",
      severity: c.pctChange > 15 ? "warning" : c.pctChange < 0 ? "positive" : "neutral",
      title: `${c.category} Weekly Trend`,
      message: `You spent ${Math.abs(c.pctChange)}% ${dir} on ${c.category} this week (${formatINR(c.cur)} vs ${formatINR(c.prev)} last week).`,
    });
  }

  // 5. Realistic savings projection based on actual average daily spend
  if (metrics.monthlyAverageDailySpend >= 50) {
    const suggestedCut = metrics.monthlyAverageDailySpend >= 150 ? 40 : Math.max(10, Math.round((metrics.monthlyAverageDailySpend * 0.2) / 10) * 10);
    const monthlySavings = roundINR(suggestedCut * 30);
    insights.push({
      id: "savings-opportunity",
      type: "savings_tip",
      severity: "positive",
      title: "Monthly Savings Opportunity",
      message: `You can save ${formatINR(monthlySavings)} over 30 days by reducing daily expenses by ${formatINR(suggestedCut)}.`,
    });
  }

  return insights;
}
