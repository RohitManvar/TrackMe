"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookmarkCheck,
  CloudOff,
  History,
  Home,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { QuickExpenseModal } from "@/components/expenses/QuickExpenseModal";
import { formatINR } from "@/lib/finance/format";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/history", label: "History", icon: History },
  { href: "/wishlist", label: "Wishlist", icon: BookmarkCheck },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    status,
    user,
    metrics,
    isOnline,
    pendingSyncCount,
    isSyncing,
    syncOfflineQueue,
    toasts,
    dismissToast,
    openQuickEntry,
    theme,
    setTheme,
  } = useSmartSpend();

  // Keyboard shortcut: press "n" or Cmd/Ctrl+K outside inputs to open Quick Expense
  useEffect(() => {
    if (status !== "ready") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openQuickEntry();
      } else if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openQuickEntry();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [status, openQuickEntry]);

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <span className="text-lg font-semibold text-emerald-500">₹</span>
          </div>
          <p className="text-xs font-medium text-[var(--text-muted)]">Loading SmartSpend...</p>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <AuthScreen />;
  }

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const progressTone =
    metrics.exceededBy > 0
      ? "bg-rose-500"
      : metrics.dailyUtilizationPct >= 75
        ? "bg-amber-500"
        : "bg-emerald-500";

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-5 justify-between z-30">
        <div className="space-y-6">
          <div className="flex items-center justify-between px-2">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center font-semibold text-base shadow-xs">
                ₹
              </div>
              <div>
                <p className="text-sm font-semibold tracking-tight leading-none">SmartSpend</p>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 truncate max-w-[130px]">{user?.name}</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => openQuickEntry()}
            className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white text-sm font-medium flex items-center justify-center gap-2 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
            <kbd className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-white/20 font-mono">N</kbd>
          </button>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-emerald-500" : ""}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Daily Limit Summary + Sync Status */}
        <div className="space-y-3">
          <div className="surface-subtle rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)]">Today</span>
              <span className="font-semibold tabular-nums">
                {formatINR(metrics.todaySpent)} / {formatINR(metrics.effectiveDailyLimit)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressTone}`}
                style={{ width: `${Math.min(100, metrics.dailyUtilizationPct)}%` }}
              />
            </div>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {metrics.exceededBy > 0
                ? `Exceeded by ${formatINR(metrics.exceededBy)}`
                : `${formatINR(metrics.remainingClamped)} remaining`}
            </p>
          </div>

          {(!isOnline || pendingSyncCount > 0) && (
            <button
              type="button"
              onClick={() => syncOfflineQueue()}
              className="w-full rounded-xl surface-subtle px-3 py-2 text-xs flex items-center justify-between gap-2 text-amber-600 dark:text-amber-400"
            >
              <span className="flex items-center gap-1.5">
                {isOnline ? <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} /> : <CloudOff className="w-3.5 h-3.5" />}
                <span>{isOnline ? "Sync pending" : "Offline mode"}</span>
              </span>
              {pendingSyncCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 font-semibold tabular-nums">
                  {pendingSyncCount}
                </span>
              )}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--bg-card)]/90 backdrop-blur-md px-4 py-3 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center font-semibold text-sm">
            ₹
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight block leading-none">SmartSpend</span>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {metrics.exceededBy > 0
                ? `Over by ${formatINR(metrics.exceededBy)}`
                : `${formatINR(metrics.remainingClamped)} left today`}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5">
          {(!isOnline || pendingSyncCount > 0) && (
            <button
              type="button"
              onClick={() => syncOfflineQueue()}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400"
            >
              {isOnline ? <RefreshCw className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`} /> : <CloudOff className="w-3 h-3" />}
              <span>{pendingSyncCount > 0 ? `${pendingSyncCount} queued` : "Offline"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-10">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-7">{children}</div>
      </main>

      {/* Prominent Floating + Action Button (Mobile & Quick Access) */}
      <button
        type="button"
        onClick={() => openQuickEntry()}
        aria-label="Quick Add Expense"
        data-testid="fab-add-expense"
        className="fixed z-40 bottom-20 right-4 md:bottom-7 md:right-7 h-14 w-14 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-xl shadow-emerald-600/25 flex items-center justify-center transition"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-color)] bg-[var(--bg-card)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center py-2.5 gap-1 text-[11px] font-medium transition ${
                  active ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--text-muted)]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* In-App Notification Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed z-50 top-4 right-4 left-4 sm:left-auto sm:w-96 flex flex-col gap-2 pointer-events-none">
          {toasts.map((toast) => {
            const tone =
              toast.severity === "danger"
                ? "border-rose-500/40 bg-rose-950/95 text-rose-50"
                : toast.severity === "warning"
                  ? "border-amber-500/40 bg-amber-950/95 text-amber-50"
                  : toast.severity === "success"
                    ? "border-emerald-500/40 bg-emerald-950/95 text-emerald-50"
                    : "border-slate-700 bg-slate-900/95 text-slate-50";
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto rounded-2xl border p-3.5 shadow-xl animate-slide-up flex items-start justify-between gap-3 ${tone}`}
              >
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold">{toast.title}</p>
                  <p className="opacity-90 mt-0.5">{toast.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <QuickExpenseModal />
    </div>
  );
}
