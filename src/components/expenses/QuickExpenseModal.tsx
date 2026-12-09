"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import {
  CATEGORIES,
  PAYMENT_METHODS,
  QUICK_AMOUNTS,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/finance/constants";
import { formatINR, roundINR } from "@/lib/finance/format";
import {
  formatDateTimeLocalInput,
  getLocalDateKey,
  parseDateTimeInputInTimeZone,
} from "@/lib/finance/timezone";
import { CategoryIcon } from "@/components/shell/CategoryBadge";

export function QuickExpenseModal() {
  const { quickEntryOpen, editingExpense } = useSmartSpend();
  if (!quickEntryOpen) return null;
  return <QuickExpenseModalInner key={editingExpense?.id ?? "new"} />;
}

function QuickExpenseModalInner() {
  const {
    editingExpense,
    closeQuickEntry,
    addExpense,
    editExpense,
    config,
    metrics,
  } = useSmartSpend();

  const [amountStr, setAmountStr] = useState(() =>
    editingExpense ? String(editingExpense.amount) : ""
  );
  const [category, setCategory] = useState<ExpenseCategory>(() => {
    if (editingExpense) return editingExpense.category;
    const lastCat =
      (typeof window !== "undefined" ? localStorage.getItem("smartspend-last-cat") : null) as ExpenseCategory | null;
    return lastCat && CATEGORIES.includes(lastCat) ? lastCat : "Food";
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    if (editingExpense) return editingExpense.paymentMethod;
    const lastPay =
      (typeof window !== "undefined" ? localStorage.getItem("smartspend-last-pay") : null) as PaymentMethod | null;
    return lastPay && PAYMENT_METHODS.includes(lastPay) ? lastPay : "UPI";
  });
  const [description, setDescription] = useState(() => editingExpense?.description || "");
  const [dateTimeLocal, setDateTimeLocal] = useState(() =>
    formatDateTimeLocalInput(editingExpense ? editingExpense.occurredAt : new Date(), config.timezone)
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const amountInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingExpense) {
      const id = setTimeout(() => amountInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
  }, [editingExpense]);

  const parsedAmount = Number(amountStr);
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;

  const preview = useMemo(() => {
    if (!isValidAmount) return null;
    const occurredDate = parseDateTimeInputInTimeZone(dateTimeLocal, config.timezone);
    const occurredKey = getLocalDateKey(occurredDate, config.timezone);
    if (occurredKey !== metrics.dateKey) return null;

    const baseToday = editingExpense && getLocalDateKey(editingExpense.occurredAt, config.timezone) === metrics.dateKey
      ? roundINR(metrics.todaySpent - editingExpense.amount)
      : metrics.todaySpent;
    const nextSpent = roundINR(baseToday + parsedAmount);
    const diff = roundINR(metrics.effectiveDailyLimit - nextSpent);
    return {
      nextSpent,
      diff,
      over: diff < 0,
      pct: metrics.effectiveDailyLimit > 0 ? Math.round((nextSpent / metrics.effectiveDailyLimit) * 100) : 100,
    };
  }, [isValidAmount, parsedAmount, dateTimeLocal, config.timezone, metrics, editingExpense]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidAmount) {
      setError("Please enter an amount greater than ₹0.");
      return;
    }

    setSaving(true);
    setError(null);
    const occurredAt = parseDateTimeInputInTimeZone(dateTimeLocal, config.timezone).toISOString();

    if (typeof window !== "undefined") {
      localStorage.setItem("smartspend-last-cat", category);
      localStorage.setItem("smartspend-last-pay", paymentMethod);
    }

    const res = editingExpense
      ? await editExpense(editingExpense, {
          amount: roundINR(parsedAmount),
          category,
          description: description.trim(),
          paymentMethod,
          occurredAt,
        })
      : await addExpense({
          amount: roundINR(parsedAmount),
          category,
          description: description.trim(),
          paymentMethod,
          occurredAt,
        });

    setSaving(false);
    if (!res.ok) {
      setError(res.error || "Could not save expense.");
      return;
    }
    closeQuickEntry();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeQuickEntry();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingExpense ? "Edit Expense" : "Quick Add Expense"}
        className="w-full sm:max-w-lg surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl animate-slide-up max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              {editingExpense ? "Edit Transaction" : "Quick Expense Entry"}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Daily limit: <span className="tabular-nums font-medium">{formatINR(metrics.effectiveDailyLimit)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={closeQuickEntry}
            aria-label="Close modal"
            className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Amount Field */}
          <div>
            <label htmlFor="quick-amount" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Amount (₹) *
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-4 text-2xl font-semibold text-[var(--text-muted)]">₹</span>
              <input
                ref={amountInputRef}
                id="quick-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl surface-subtle pl-10 pr-4 py-3.5 text-2xl font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
            </div>

            {/* Quick Amount Buttons */}
            <div className="grid grid-cols-6 gap-1.5 mt-2.5">
              {QUICK_AMOUNTS.map((amt) => {
                const active = Number(amountStr) === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountStr(String(amt))}
                    className={`py-2 rounded-xl text-xs font-semibold tabular-nums transition border ${
                      active
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "surface-subtle hover:border-emerald-500/40 text-[var(--text-primary)]"
                    }`}
                  >
                    ₹{amt}
                  </button>
                );
              })}
            </div>

            {/* Live Budget Impact Preview */}
            {preview && (
              <div
                className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-medium flex items-center justify-between tabular-nums ${
                  preview.over
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                    : preview.pct >= 75
                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                      : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                }`}
              >
                <span>
                  Today after save: {formatINR(preview.nextSpent)} / {formatINR(metrics.effectiveDailyLimit)} ({preview.pct}%)
                </span>
                <span>
                  {preview.over ? `Over by ${formatINR(Math.abs(preview.diff))}` : `${formatINR(preview.diff)} left`}
                </span>
              </div>
            )}
          </div>

          {/* Categories */}
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Category</span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition border ${
                      selected
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-600"
                        : "surface-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <CategoryIcon category={cat} className="w-3.5 h-3.5" />
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Payment Method</span>
            <div className="grid grid-cols-4 gap-2">
              {PAYMENT_METHODS.map((pm) => {
                const selected = paymentMethod === pm;
                return (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentMethod(pm)}
                    className={`py-2 rounded-xl text-xs font-medium border transition ${
                      selected
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                        : "surface-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {pm}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Description + Date/Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="quick-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Note (Optional)
              </label>
              <input
                id="quick-desc"
                type="text"
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Tea & samosa"
                className="w-full rounded-xl surface-subtle px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div>
              <label htmlFor="quick-dt" className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] mb-1">
                <Clock className="w-3 h-3" />
                <span>Date &amp; Time</span>
              </label>
              <input
                id="quick-dt"
                type="datetime-local"
                required
                value={dateTimeLocal}
                onChange={(e) => setDateTimeLocal(e.target.value)}
                className="w-full rounded-xl surface-subtle px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 tabular-nums"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <div className="pt-1 flex gap-2.5 pb-safe">
            <button
              type="button"
              onClick={closeQuickEntry}
              className="px-4 py-3 rounded-xl surface-subtle text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "Saving..." : editingExpense ? "Save Changes" : "Save Expense"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
