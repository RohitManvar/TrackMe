"use client";

import React, { useMemo, useState } from "react";
import { Calendar, Download, Pencil, Search, Trash2, X } from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import { CategoryBadge } from "@/components/shell/CategoryBadge";
import { CATEGORIES, PAYMENT_METHODS } from "@/lib/finance/constants";
import { formatINR, roundINR } from "@/lib/finance/format";
import { formatReadableDateKey, formatShortTime, getLocalDateKey } from "@/lib/finance/timezone";
import type { ExpenseRecord } from "@/lib/finance/types";

type DatePreset = "all" | "today" | "yesterday" | "week" | "month" | "custom";

export default function HistoryPage() {
  const { expenses, metrics, config, openQuickEntry, removeExpense } = useSmartSpend();
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customDate, setCustomDate] = useState(metrics.dateKey);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (exp.deletedAt) return false;
      const dateKey = getLocalDateKey(exp.occurredAt, config.timezone);

      if (datePreset === "today" && dateKey !== metrics.dateKey) return false;
      if (datePreset === "yesterday" && dateKey !== metrics.yesterdayDateKey) return false;
      if (datePreset === "week" && (dateKey < metrics.weekStartKey || dateKey > metrics.weekEndKey)) return false;
      if (datePreset === "month" && !dateKey.startsWith(metrics.monthKey)) return false;
      if (datePreset === "custom" && customDate && dateKey !== customDate) return false;

      if (categoryFilter !== "ALL" && exp.category !== categoryFilter) return false;
      if (paymentFilter !== "ALL" && exp.paymentMethod !== paymentFilter) return false;

      if (q) {
        const hay = `${exp.description} ${exp.category} ${exp.paymentMethod} ${exp.amount}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    expenses,
    config.timezone,
    datePreset,
    metrics.dateKey,
    metrics.yesterdayDateKey,
    metrics.weekStartKey,
    metrics.weekEndKey,
    metrics.monthKey,
    customDate,
    categoryFilter,
    paymentFilter,
    searchQuery,
  ]);

  const filteredTotal = useMemo(
    () => roundINR(filtered.reduce((sum, item) => sum + item.amount, 0)),
    [filtered]
  );

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, { dateKey: string; items: ExpenseRecord[]; total: number }>();
    for (const exp of filtered) {
      const dk = getLocalDateKey(exp.occurredAt, config.timezone);
      const existing = groups.get(dk);
      if (existing) {
        existing.items.push(exp);
        existing.total = roundINR(existing.total + exp.amount);
      } else {
        groups.set(dk, { dateKey: dk, items: [exp], total: roundINR(exp.amount) });
      }
    }
    return Array.from(groups.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [filtered, config.timezone]);

  const handleDelete = async (exp: ExpenseRecord) => {
    if (confirmDeleteId !== exp.id) {
      setConfirmDeleteId(exp.id);
      return;
    }
    setConfirmDeleteId(null);
    await removeExpense(exp);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Transaction History</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Search, filter, edit, and review daily grouped spending.
          </p>
        </div>

        <a
          href="/api/export/csv"
          className="inline-flex items-center justify-center gap-2 rounded-xl surface-card hover:bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-semibold transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </a>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Today&apos;s Total</p>
          <p className="text-base font-semibold tabular-nums mt-0.5">{formatINR(metrics.todaySpent)}</p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Weekly Total</p>
          <p className="text-base font-semibold tabular-nums mt-0.5">{formatINR(metrics.weekSpent)}</p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Monthly Total</p>
          <p className="text-base font-semibold tabular-nums mt-0.5">{formatINR(metrics.monthSpent)}</p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Matching Filter ({filtered.length})</p>
          <p data-testid="history-filtered-total" className="text-base font-semibold tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
            {formatINR(filteredTotal)}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All Dates"],
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["week", "This Week"],
              ["month", "This Month"],
              ["custom", "Pick Date"],
            ] as Array<[DatePreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDatePreset(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                datePreset === key
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-600"
                  : "surface-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search note, category, amount..."
              aria-label="Search transactions"
              className="w-full rounded-xl surface-subtle pl-8 pr-8 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl surface-subtle px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              aria-label="Filter by payment method"
              className="flex-1 rounded-xl surface-subtle px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              <option value="ALL">All Methods</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>

            {datePreset === "custom" && (
              <div className="relative flex-1">
                <Calendar className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  aria-label="Browse specific date"
                  className="w-full rounded-xl surface-subtle pl-8 pr-2 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 tabular-nums"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Grouped Date List */}
      {groupedByDate.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-medium">No transactions match these filters</p>
          <p className="text-xs text-[var(--text-muted)]">
            Try clearing filters or tap the + button to log a new expense.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => {
            const overDayLimit = group.total > config.dailyLimit;
            return (
              <section key={group.dateKey} className="surface-card rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold">
                      {formatReadableDateKey(group.dateKey, metrics.dateKey, metrics.yesterdayDateKey)}
                    </h2>
                    <p className="text-[11px] text-[var(--text-muted)] tabular-nums">{group.dateKey}</p>
                  </div>

                  <div className="text-right tabular-nums">
                    <span
                      className={`text-xs font-semibold ${
                        overDayLimit ? "text-rose-600 dark:text-rose-400" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {formatINR(group.total)}
                    </span>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {group.items.length} {group.items.length === 1 ? "item" : "items"} • limit {formatINR(config.dailyLimit)}
                    </p>
                  </div>
                </div>

                <ul className="divide-y divide-[var(--border-color)]">
                  {group.items.map((exp) => (
                    <li
                      key={exp.id}
                      data-testid={`expense-row-${exp.id}`}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <CategoryBadge category={exp.category} />
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {exp.paymentMethod} • {formatShortTime(exp.occurredAt, config.timezone)}
                          </span>
                          {exp.pendingSync && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium">
                              Offline Queue
                            </span>
                          )}
                        </div>
                        {exp.description && (
                          <p className="text-xs text-[var(--text-secondary)] truncate">{exp.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-sm font-semibold tabular-nums mr-1">{formatINR(exp.amount)}</span>
                        <button
                          type="button"
                          onClick={() => openQuickEntry(exp)}
                          aria-label={`Edit ${exp.description || exp.category}`}
                          className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          aria-label={`Delete ${exp.description || exp.category}`}
                          className={`px-2 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1 ${
                            confirmDeleteId === exp.id
                              ? "bg-rose-600 text-white"
                              : "hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500"
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {confirmDeleteId === exp.id && <span>Confirm</span>}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
