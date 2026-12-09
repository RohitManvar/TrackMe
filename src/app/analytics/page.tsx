"use client";

import React, { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, Sparkles } from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import {
  CategoryDonutChart,
  InteractiveBarChart,
  SpendingTrendLineChart,
} from "@/components/analytics/SpendingCharts";
import { CategoryBadge } from "@/components/shell/CategoryBadge";
import { buildTransactionsCsv, computeAnalytics } from "@/lib/finance/analytics";
import type { ExpenseCategory } from "@/lib/finance/constants";
import { formatINR, formatPercent } from "@/lib/finance/format";
import { generateSmartInsights } from "@/lib/finance/insights";
import { getLocalMonthKey } from "@/lib/finance/timezone";

export default function AnalyticsPage() {
  const { expenses, config, user, isOnline, metrics: currentMetrics } = useSmartSpend();
  const currentMonthKey = currentMetrics.monthKey;

  const [manualMonth, setManualMonth] = useState<string | null>(null);
  const selectedMonth = manualMonth ?? currentMonthKey;
  const [daysWindow, setDaysWindow] = useState<14 | 30>(14);

  // Collect available months from user's real expenses + current month
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    for (const e of expenses) {
      if (!e.deletedAt) set.add(getLocalMonthKey(e.occurredAt, config.timezone));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses, config.timezone, currentMonthKey]);

  const analytics = useMemo(
    () =>
      computeAnalytics(expenses, config, {
        userCreatedAt: user?.createdAt,
        monthKey: selectedMonth,
        daysWindow,
      }),
    [expenses, config, user?.createdAt, selectedMonth, daysWindow]
  );

  const insights = useMemo(
    () => generateSmartInsights(expenses, analytics.metrics),
    [expenses, analytics.metrics]
  );

  const handleCsvDownload = () => {
    if (isOnline) {
      const a = document.createElement("a");
      a.href = "/api/export/csv";
      a.download = `smartspend-expenses-${analytics.metrics.dateKey}.csv`;
      a.click();
      return;
    }
    // Offline fallback CSV generation directly from IndexedDB memory
    const csv = buildTransactionsCsv(expenses, config.timezone);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smartspend-expenses-${analytics.metrics.dateKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const { metrics, monthComparison } = analytics;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Analytics &amp; Reports</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Real-time spending trends, budget utilization, category breakdown, and CSV exports.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedMonth}
            onChange={(e) => setManualMonth(e.target.value)}
            aria-label="Select month"
            className="rounded-xl surface-card px-3 py-2 text-xs font-medium outline-none"
          >
            {availableMonths.map((mk) => (
              <option key={mk} value={mk}>
                {mk}
              </option>
            ))}
          </select>

          <select
            value={daysWindow}
            onChange={(e) => setDaysWindow(Number(e.target.value) as 14 | 30)}
            aria-label="Daily chart range"
            className="rounded-xl surface-card px-3 py-2 text-xs font-medium outline-none"
          >
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
          </select>

          <button
            type="button"
            onClick={handleCsvDownload}
            data-testid="download-csv-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3.5 py-2 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {/* Top Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[var(--text-muted)]">Avg Daily Expenditure</p>
          <p className="text-lg font-semibold tabular-nums mt-1">{formatINR(metrics.monthlyAverageDailySpend)}</p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
            Active days avg: {formatINR(metrics.activeDaysAverageDailySpend)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[var(--text-muted)]">Highest Spending Day</p>
          <p className="text-lg font-semibold tabular-nums mt-1">
            {metrics.highestSpendingDay ? formatINR(metrics.highestSpendingDay.amount) : "₹0"}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
            {metrics.highestSpendingDay?.dateKey || "No spend yet"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[var(--text-muted)]">Lowest Active Day</p>
          <p className="text-lg font-semibold tabular-nums mt-1">
            {metrics.lowestSpendingDay ? formatINR(metrics.lowestSpendingDay.amount) : "₹0"}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
            {metrics.lowestSpendingDay?.dateKey || "No spend yet"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[var(--text-muted)]">Month vs Prev Month</p>
          <div className="flex items-center gap-1.5 mt-1">
            <p className="text-lg font-semibold tabular-nums">
              {formatINR(monthComparison.deltaAmount, { signed: true })}
            </p>
            {monthComparison.deltaPct !== null && (
              <span
                className={`inline-flex items-center text-[11px] font-semibold tabular-nums ${
                  monthComparison.deltaAmount > 0 ? "text-rose-500" : "text-emerald-500"
                }`}
              >
                {monthComparison.deltaAmount > 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {Math.abs(monthComparison.deltaPct)}%
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
            {monthComparison.currentMonthKey}: {formatINR(monthComparison.currentTotal)} vs {formatINR(monthComparison.previousTotal)}
          </p>
        </div>
      </div>

      {/* Budget Utilization Bars */}
      <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold">Budget Utilization</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: "Daily", spent: metrics.todaySpent, limit: metrics.effectiveDailyLimit, pct: metrics.dailyUtilizationPct },
            { label: "Weekly", spent: metrics.weekSpent, limit: metrics.weeklyLimit, pct: metrics.weeklyUtilizationPct },
            { label: "Monthly", spent: metrics.monthSpent, limit: metrics.monthlyLimit, pct: metrics.monthlyUtilizationPct },
          ].map((b) => (
            <div key={b.label} className="surface-subtle rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium">{b.label}</span>
                <span className="font-semibold">{formatPercent(b.pct)}</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    b.pct > 100 ? "bg-rose-500" : b.pct >= 75 ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${Math.min(100, b.pct)}%` }}
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {formatINR(b.spent)} of {formatINR(b.limit)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Charts */}
      <InteractiveBarChart
        title="Daily Spending vs Daily Limit"
        subtitle="Dashed line indicates your daily spending budget"
        limitLabel={`Daily limit: ${formatINR(config.dailyLimit)}`}
        data={analytics.dailySeries.map((d) => ({
          key: d.dateKey,
          label: d.label,
          amount: d.amount,
          limit: d.limit,
          subLabel: `${d.count} txns`,
        }))}
      />

      <SpendingTrendLineChart
        title="Spending Trend"
        data={analytics.dailySeries.map((d) => ({
          key: d.dateKey,
          label: d.label,
          amount: d.amount,
        }))}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <InteractiveBarChart
          title="Weekly Spending (Last 8 Weeks)"
          limitLabel={`Weekly limit: ${formatINR(config.weeklyLimit)}`}
          data={analytics.weeklySeries.map((w) => ({
            key: w.weekKey,
            label: w.label,
            amount: w.amount,
            limit: w.limit,
            subLabel: w.weekKey,
          }))}
        />
        <InteractiveBarChart
          title="Monthly Spending (Last 6 Months)"
          limitLabel={`Monthly limit: ${formatINR(config.monthlyLimit)}`}
          data={analytics.monthlySeries.map((m) => ({
            key: m.monthKey,
            label: m.label,
            amount: m.amount,
            limit: m.limit,
            subLabel: `${m.count} txns`,
          }))}
        />
      </div>

      {/* Category Breakdown + Month-over-Month Comparison + Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-semibold">Category-Wise Expense Breakdown ({selectedMonth})</h2>
          {analytics.categoryBreakdown.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              No categorized expenses recorded for {selectedMonth}.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-5 items-center">
              <CategoryDonutChart items={analytics.categoryBreakdown} />
              <ul className="space-y-2.5">
                {analytics.categoryBreakdown.map((item) => (
                  <li key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <CategoryBadge category={item.category as ExpenseCategory} />
                      <div className="text-right tabular-nums">
                        <span className="font-semibold">{formatINR(item.amount)}</span>
                        <span className="text-[var(--text-muted)] ml-1.5">({formatPercent(item.percentage)})</span>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.min(100, item.percentage)}%` }}
                      />
                    </div>
                    {item.budgetLimit && (
                      <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
                        Category budget: {formatINR(item.amount)} / {formatINR(item.budgetLimit)} ({formatPercent(item.utilizationPct || 0)})
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-500" />
            <span>Data-Driven Insights</span>
          </h2>
          {insights.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              Record transactions to view insights based strictly on your real spending history.
            </p>
          ) : (
            <ul className="space-y-2">
              {insights.map((ins) => (
                <li key={ins.id} className="surface-subtle rounded-xl p-3 text-xs">
                  <p className="font-semibold">{ins.title}</p>
                  <p className="text-[var(--text-secondary)] mt-0.5">{ins.message}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-[var(--border-color)] pt-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
              Current vs Previous Month
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="surface-subtle rounded-xl p-2.5">
                <p className="text-[11px] text-[var(--text-muted)]">{monthComparison.currentMonthKey}</p>
                <p className="font-semibold mt-0.5">{formatINR(monthComparison.currentTotal)}</p>
                <p className="text-[10px] text-[var(--text-muted)]">{monthComparison.currentCount} txns</p>
              </div>
              <div className="surface-subtle rounded-xl p-2.5">
                <p className="text-[11px] text-[var(--text-muted)]">{monthComparison.previousMonthKey}</p>
                <p className="font-semibold mt-0.5">{formatINR(monthComparison.previousTotal)}</p>
                <p className="text-[10px] text-[var(--text-muted)]">{monthComparison.previousCount} txns</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
