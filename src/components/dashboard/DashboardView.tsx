"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Flame,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import { CategoryBadge } from "@/components/shell/CategoryBadge";
import { formatINR, formatPercent } from "@/lib/finance/format";
import { formatReadableDateKey, formatShortTime } from "@/lib/finance/timezone";

export function DashboardView() {
  const {
    user,
    config,
    expenses,
    metrics,
    wishlistSummary,
    insights,
    liveBanner,
    openQuickEntry,
    removeExpense,
  } = useSmartSpend();

  const todaysExpenses = expenses.filter((e) => {
    // Compare using same local date key logic via formatted dateKey on client
    // We match items occurring on metrics.dateKey
    return (
      new Intl.DateTimeFormat("en-CA", {
        timeZone: config.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(e.occurredAt)) === metrics.dateKey
    );
  });

  const isExceeded = metrics.exceededBy > 0;
  const isWarning = !isExceeded && metrics.dailyUtilizationPct >= 75;
  const ringRadius = 64;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedPct = Math.min(100, Math.max(0, metrics.dailyUtilizationPct));
  const strokeDashoffset = ringCircumference * (1 - clampedPct / 100);

  const ringStrokeClass = isExceeded
    ? "stroke-rose-500"
    : isWarning
      ? "stroke-amber-500"
      : "stroke-emerald-500";

  const barColorClass = isExceeded
    ? "bg-rose-500"
    : isWarning
      ? "bg-amber-500"
      : "bg-emerald-500";

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {formatReadableDateKey(metrics.dateKey)} • {config.timezone} (midnight reset)
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight mt-0.5">
            Welcome back, {user?.name?.split(" ")[0] || "Tracker"}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => openQuickEntry()}
          className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>Quick Expense</span>
        </button>
      </div>

      {/* Live Threshold / Exceeded Alert Banner */}
      {liveBanner && (
        <div
          role="alert"
          data-testid="dashboard-alert-banner"
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            liveBanner.severity === "danger"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
              : liveBanner.severity === "warning"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                : "bg-sky-500/10 border-sky-500/30 text-sky-800 dark:text-sky-300"
          }`}
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs sm:text-sm">
            <p className="font-semibold">{liveBanner.title}</p>
            <p className="opacity-90 mt-0.5">{liveBanner.message}</p>
          </div>
          <Link
            href="/settings"
            className="text-xs font-medium underline underline-offset-4 shrink-0 opacity-80 hover:opacity-100"
          >
            Rules
          </Link>
        </div>
      )}

      {/* Subtle Wishlist Due Pill (only when reminders exist — avoids dashboard clutter) */}
      {wishlistSummary.upcomingReminders.length > 0 && (
        <Link
          href="/wishlist"
          className="surface-card rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="truncate font-medium">
              Wishlist reminder: {wishlistSummary.upcomingReminders[0].message}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
            View
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </Link>
      )}

      {/* Hero Daily Budget Progress Card */}
      <section
        aria-label="Daily Spending Progress"
        className="surface-card rounded-2xl p-5 sm:p-6 shadow-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-center">
          {/* Circular Gauge */}
          <div className="flex items-center justify-center">
            <div className="relative h-40 w-40 flex items-center justify-center">
              <svg className="h-40 w-40 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
                <circle
                  cx="80"
                  cy="80"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="12"
                  className="stroke-[var(--ring-track)]"
                />
                <circle
                  cx="80"
                  cy="80"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className={`${ringStrokeClass} transition-all duration-500`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-medium">
                  Budget Used
                </span>
                <span
                  data-testid="daily-utilization-pct"
                  className="text-2xl font-bold tabular-nums mt-0.5"
                >
                  {formatPercent(metrics.dailyUtilizationPct)}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                  {metrics.todayTransactionCount} {metrics.todayTransactionCount === 1 ? "txn" : "txns"}
                </span>
              </div>
            </div>
          </div>

          {/* Core Daily Figures */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="surface-subtle rounded-xl p-3">
                <p className="text-[11px] text-[var(--text-muted)] font-medium">Daily Budget</p>
                <p data-testid="daily-budget-value" className="text-lg font-semibold tabular-nums mt-0.5">
                  {formatINR(metrics.effectiveDailyLimit)}
                </p>
                {metrics.rolloverCarryover > 0 && (
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                    +{formatINR(metrics.rolloverCarryover)} rollover
                  </p>
                )}
              </div>

              <div className="surface-subtle rounded-xl p-3">
                <p className="text-[11px] text-[var(--text-muted)] font-medium">Spent Today</p>
                <p data-testid="spent-today-value" className="text-lg font-semibold tabular-nums mt-0.5">
                  {formatINR(metrics.todaySpent)}
                </p>
              </div>

              <div className="surface-subtle rounded-xl p-3">
                <p className="text-[11px] text-[var(--text-muted)] font-medium">
                  {isExceeded ? "Exceeded By" : "Remaining"}
                </p>
                <p
                  data-testid="remaining-budget-value"
                  className={`text-lg font-semibold tabular-nums mt-0.5 ${
                    isExceeded
                      ? "text-rose-600 dark:text-rose-400"
                      : isWarning
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {isExceeded ? formatINR(metrics.exceededBy) : formatINR(metrics.dailyRemaining)}
                </p>
              </div>

              <div className="surface-subtle rounded-xl p-3">
                <p className="text-[11px] text-[var(--text-muted)] font-medium">Transactions</p>
                <p data-testid="today-txn-count" className="text-lg font-semibold tabular-nums mt-0.5">
                  {metrics.todayTransactionCount}
                </p>
              </div>
            </div>

            {/* Linear Progress Bar + Status */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  {isExceeded ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        Budget exceeded by {formatINR(metrics.exceededBy)}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>
                        {formatINR(metrics.remainingClamped)} left before reaching {formatINR(metrics.effectiveDailyLimit)} limit
                      </span>
                    </>
                  )}
                </span>
                <span>Yesterday: {formatINR(metrics.yesterdaySpent)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Monthly KPI Bento Grid */}
      <section aria-label="Monthly Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>This Month</span>
            <Wallet className="w-3.5 h-3.5" />
          </div>
          <p data-testid="month-total-value" className="text-xl font-semibold tabular-nums mt-2">
            {formatINR(metrics.monthSpent)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-1">
            of {formatINR(metrics.monthlyLimit)} limit ({formatPercent(metrics.monthlyUtilizationPct)})
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Monthly Avg Daily</span>
            <TrendingDown className="w-3.5 h-3.5" />
          </div>
          <p data-testid="month-avg-daily" className="text-xl font-semibold tabular-nums mt-2">
            {formatINR(metrics.monthlyAverageDailySpend)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-1">
            Across {metrics.trackingDaysInMonth} tracked {metrics.trackingDaysInMonth === 1 ? "day" : "days"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Highest Spend Day</span>
            <Flame className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <p data-testid="highest-spend-day" className="text-xl font-semibold tabular-nums mt-2">
            {metrics.highestSpendingDay ? formatINR(metrics.highestSpendingDay.amount) : "₹0"}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-1">
            {metrics.highestSpendingDay ? metrics.highestSpendingDay.dateKey : "No expenses this month"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Savings vs Budget</span>
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <p
            data-testid="savings-vs-budget"
            className={`text-xl font-semibold tabular-nums mt-2 ${
              metrics.savingsAgainstBudget >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatINR(metrics.savingsAgainstBudget, { signed: true })}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-1">
            vs {formatINR(metrics.expectedBudgetToDate)} pace
          </p>
        </div>
      </section>

      {/* Weekly & Monthly Utilization Strips */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="surface-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Weekly Budget ({metrics.weekStartKey} – {metrics.weekEndKey})</span>
            <span className="tabular-nums font-semibold">
              {formatINR(metrics.weekSpent)} / {formatINR(metrics.weeklyLimit)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                metrics.weeklyUtilizationPct > 100
                  ? "bg-rose-500"
                  : metrics.weeklyUtilizationPct >= 80
                    ? "bg-amber-500"
                    : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, metrics.weeklyUtilizationPct)}%` }}
            />
          </div>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {metrics.weeklyRemaining >= 0
              ? `${formatINR(metrics.weeklyRemaining)} remaining this week`
              : `Exceeded weekly limit by ${formatINR(Math.abs(metrics.weeklyRemaining))}`}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Monthly Budget ({metrics.monthKey})</span>
            <span className="tabular-nums font-semibold">
              {formatINR(metrics.monthSpent)} / {formatINR(metrics.monthlyLimit)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                metrics.monthlyUtilizationPct > 100
                  ? "bg-rose-500"
                  : metrics.monthlyUtilizationPct >= 80
                    ? "bg-amber-500"
                    : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, metrics.monthlyUtilizationPct)}%` }}
            />
          </div>
          <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {metrics.monthlyRemaining >= 0
              ? `${formatINR(metrics.monthlyRemaining)} remaining this month`
              : `Exceeded monthly limit by ${formatINR(Math.abs(metrics.monthlyRemaining))}`}
          </p>
        </div>
      </section>

      {/* Two-Column Lower Section: Today's Transactions + Smart Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5">
        {/* Today's Transactions */}
        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Today&apos;s Transactions</h2>
            <Link
              href="/history"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
            >
              Full history <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {todaysExpenses.length === 0 ? (
            <div className="surface-subtle rounded-xl p-6 text-center space-y-2">
              <p className="text-sm font-medium">No expenses recorded today yet</p>
              <p className="text-xs text-[var(--text-muted)]">
                Tap the <span className="font-semibold text-emerald-500">+</span> button whenever you spend to track against your{" "}
                {formatINR(metrics.effectiveDailyLimit)} daily budget.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-color)]">
              {todaysExpenses.map((exp) => (
                <li key={exp.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CategoryBadge category={exp.category} />
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {exp.paymentMethod} • {formatShortTime(exp.occurredAt, config.timezone)}
                      </span>
                      {exp.pendingSync && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium">
                          Queued
                        </span>
                      )}
                    </div>
                    {exp.description && (
                      <p className="text-xs text-[var(--text-secondary)] truncate">{exp.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-semibold tabular-nums">{formatINR(exp.amount)}</span>
                    <button
                      type="button"
                      onClick={() => openQuickEntry(exp)}
                      aria-label={`Edit ${exp.category} expense`}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeExpense(exp)}
                      aria-label={`Delete ${exp.category} expense`}
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Smart Insights (Strictly real transaction data) */}
        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              <span>Smart Insights</span>
            </h2>
            <Link
              href="/analytics"
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Analytics
            </Link>
          </div>

          {insights.length === 0 ? (
            <div className="surface-subtle rounded-xl p-6 text-center space-y-1.5">
              <p className="text-sm font-medium">Waiting for real spending data</p>
              <p className="text-xs text-[var(--text-muted)]">
                SmartSpend computes trends, category shares, and savings tips strictly from your recorded transactions.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {insights.map((ins) => {
                const badgeTone =
                  ins.severity === "warning"
                    ? "border-l-amber-500"
                    : ins.severity === "positive"
                      ? "border-l-emerald-500"
                      : "border-l-sky-500";
                return (
                  <li
                    key={ins.id}
                    className={`surface-subtle rounded-xl p-3 border-l-4 ${badgeTone}`}
                  >
                    <p className="text-xs font-semibold">{ins.title}</p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      {ins.message}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
