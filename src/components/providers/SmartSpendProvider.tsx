"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import type { AuthUser } from "@/lib/auth/session";
import { computeDashboardMetrics } from "@/lib/finance/calculations";
import { evaluateSpendingAlerts } from "@/lib/finance/alerts";
import { generateSmartInsights } from "@/lib/finance/insights";
import { getMsUntilLocalMidnight } from "@/lib/finance/timezone";
import {
  DEFAULT_ALERT_RULES,
  DEFAULT_DAILY_LIMIT,
  DEFAULT_MONTHLY_LIMIT,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEKLY_LIMIT,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/finance/constants";
import type {
  AlertLogRecord,
  BudgetConfigData,
  DailyProgressMetrics,
  ExpenseRecord,
  SmartInsight,
  TriggeredAlertCandidate,
} from "@/lib/finance/types";
import { computeWishlistSummary } from "@/lib/wishlist/reminders";
import type { WishlistDashboardSummary, WishlistItemRecord } from "@/lib/wishlist/types";
import {
  clearAcknowledgedOps,
  clearAllOfflineData,
  getPendingSyncOps,
  loadOfflineBootstrap,
  queueOfflineExpenseCreate,
  queueOfflineExpenseDelete,
  queueOfflineExpenseUpdate,
  saveOfflineBootstrap,
} from "@/lib/offline/db";
import {
  registerServiceWorker,
  requestBackgroundSync,
  showLocalBrowserNotification,
} from "@/lib/push/notifications";

export interface ToastItem {
  id: string;
  severity: "info" | "warning" | "danger" | "success";
  title: string;
  message: string;
}

export interface BootstrapResponse {
  user: AuthUser;
  config: BudgetConfigData;
  expenses: ExpenseRecord[];
  wishlist: WishlistItemRecord[];
  alerts: AlertLogRecord[];
  metrics: DailyProgressMetrics;
  wishlistSummary: WishlistDashboardSummary;
  insights: SmartInsight[];
  liveBanner: TriggeredAlertCandidate | null;
  newlyTriggered?: AlertLogRecord[];
  serverNow?: string;
}

export type ThemeMode = "light" | "dark" | "system";

interface SmartSpendContextValue {
  status: "loading" | "unauthenticated" | "ready";
  user: AuthUser | null;
  config: BudgetConfigData;
  expenses: ExpenseRecord[];
  wishlist: WishlistItemRecord[];
  alerts: AlertLogRecord[];
  metrics: DailyProgressMetrics;
  wishlistSummary: WishlistDashboardSummary;
  insights: SmartInsight[];
  liveBanner: TriggeredAlertCandidate | null;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  lastSyncAt: string | null;
  toasts: ToastItem[];
  quickEntryOpen: boolean;
  editingExpense: ExpenseRecord | null;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  openQuickEntry: (expense?: ExpenseRecord | null) => void;
  closeQuickEntry: () => void;
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastItem, "id">) => void;
  applyBootstrap: (data: BootstrapResponse) => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  syncOfflineQueue: () => Promise<void>;
  addExpense: (input: {
    amount: number;
    category: ExpenseCategory;
    description: string;
    paymentMethod: PaymentMethod;
    occurredAt: string;
  }) => Promise<{ ok: boolean; offline?: boolean; error?: string }>;
  editExpense: (
    expense: ExpenseRecord,
    updates: {
      amount?: number;
      category?: ExpenseCategory;
      description?: string;
      paymentMethod?: PaymentMethod;
      occurredAt?: string;
    }
  ) => Promise<{ ok: boolean; offline?: boolean; error?: string }>;
  removeExpense: (expense: ExpenseRecord) => Promise<{ ok: boolean; offline?: boolean; error?: string }>;
  updateBudgetConfig: (nextConfig: BudgetConfigData) => Promise<{ ok: boolean; error?: string }>;
  dismissAlert: (alertId?: string) => Promise<void>;
  setWishlistState: React.Dispatch<React.SetStateAction<WishlistItemRecord[]>>;
  logout: () => Promise<void>;
}

const DEFAULT_CONFIG: BudgetConfigData = {
  dailyLimit: DEFAULT_DAILY_LIMIT,
  weeklyLimit: DEFAULT_WEEKLY_LIMIT,
  monthlyLimit: DEFAULT_MONTHLY_LIMIT,
  rolloverEnabled: false,
  timezone: DEFAULT_TIMEZONE,
  categoryBudgets: {},
  alertRules: DEFAULT_ALERT_RULES,
};

const SmartSpendContext = createContext<SmartSpendContextValue | null>(null);

function subscribeOnlineStatus(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function subscribeThemeStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("smartspend-theme-change", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("smartspend-theme-change", cb);
  };
}

function getThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") return "system";
  const stored = localStorage.getItem("smartspend-theme");
  return stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
}

export function SmartSpendProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "unauthenticated" | "ready">("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [config, setConfig] = useState<BudgetConfigData>(DEFAULT_CONFIG);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItemRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertLogRecord[]>([]);
  const isOnline = useSyncExternalStore(subscribeOnlineStatus, getOnlineSnapshot, () => true);
  const theme = useSyncExternalStore(subscribeThemeStorage, getThemeSnapshot, () => "system" as ThemeMode);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [quickEntryOpen, setQuickEntryOpen] = useState<boolean>(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [clockNowIso, setClockNowIso] = useState<string>("2026-01-01T00:00:00.000Z");

  const syncingRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  const notifyTriggeredAlerts = useCallback(
    async (triggered: Array<{ title: string; message: string; severity: "info" | "warning" | "danger"; ruleKey?: string; periodKey?: string }>) => {
      for (const item of triggered) {
        pushToast({
          severity: item.severity,
          title: item.title,
          message: item.message,
        });
        await showLocalBrowserNotification({
          title: item.title,
          body: item.message,
          tag: item.ruleKey && item.periodKey ? `${item.ruleKey}:${item.periodKey}` : undefined,
          url: item.ruleKey?.startsWith("wishlist:") ? "/wishlist" : "/",
        });
      }
    },
    [pushToast]
  );

  // Derived real-time metrics, banner, wishlist summary, and insights
  const computed = useMemo(() => {
    const now = new Date(clockNowIso);
    const metrics = computeDashboardMetrics(expenses, config, {
      now,
      userCreatedAt: user?.createdAt,
    });
    const existingKeys = new Set(alerts.map((a) => `${a.ruleKey}::${a.periodKey}`));
    const { liveBanner } = evaluateSpendingAlerts(metrics, config, existingKeys);
    const wishlistSummary = computeWishlistSummary(wishlist, { now, timezone: config.timezone });
    const insights = generateSmartInsights(expenses, metrics);
    return { metrics, liveBanner, wishlistSummary, insights };
  }, [expenses, config, alerts, wishlist, user?.createdAt, clockNowIso]);

  const applyBootstrap = useCallback(
    async (data: BootstrapResponse) => {
      setUser(data.user);
      setConfig(data.config);
      setExpenses(data.expenses);
      setWishlist(data.wishlist);
      setAlerts(data.alerts);
      setClockNowIso(data.serverNow || new Date().toISOString());
      setStatus("ready");
      setLastSyncAt(new Date().toISOString());

      await saveOfflineBootstrap({
        user: data.user,
        config: data.config,
        expenses: data.expenses,
        wishlist: data.wishlist,
        alerts: data.alerts,
      }).catch(() => null);

      const pending = await getPendingSyncOps().catch(() => []);
      setPendingSyncCount(pending.length);

      if (data.newlyTriggered && data.newlyTriggered.length > 0) {
        await notifyTriggeredAlerts(data.newlyTriggered);
      }
    },
    [notifyTriggeredAlerts]
  );

  const syncOfflineQueue = useCallback(async () => {
    if (syncingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const ops = await getPendingSyncOps();
      setPendingSyncCount(ops.length);
      if (ops.length === 0) return;

      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operations: ops }),
      });

      if (res.ok) {
        const data = await res.json();
        const ackIds: string[] = Array.isArray(data.acknowledgedOpIds) ? data.acknowledgedOpIds : [];
        await clearAcknowledgedOps(ackIds);
        setPendingSyncCount(Math.max(0, ops.length - ackIds.length));

        if (data.bootstrap) {
          await applyBootstrap(data.bootstrap);
        }
        if (ackIds.length > 0) {
          pushToast({
            severity: "success",
            title: "Offline Expenses Synced",
            message: `${ackIds.length} offline ${ackIds.length === 1 ? "change" : "changes"} synced to your PostgreSQL account.`,
          });
        }
      }
    } catch {
      // Keep ops queued safely until connectivity stabilizes
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [applyBootstrap, pushToast]);

  const refreshBootstrap = useCallback(async () => {
    try {
      // Flush pending offline ops first so server doesn't overwrite un-synced local edits
      const ops = await getPendingSyncOps().catch(() => []);
      if (ops.length > 0 && navigator.onLine) {
        await syncOfflineQueue();
        return;
      }

      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (res.status === 401) {
        setStatus("unauthenticated");
        setUser(null);
        return;
      }
      if (res.ok) {
        const data: BootstrapResponse = await res.json();
        await applyBootstrap(data);
        return;
      }
    } catch {
      // Network error -> attempt offline load below
    }

    const offline = await loadOfflineBootstrap().catch(() => null);
    if (offline?.snapshot) {
      setUser(offline.snapshot.user);
      setConfig(offline.snapshot.config);
      setExpenses(offline.expenses);
      setWishlist(offline.snapshot.wishlist);
      setAlerts(offline.snapshot.alerts);
      setLastSyncAt(offline.snapshot.lastSyncAt);
      setPendingSyncCount(offline.pendingOps.length);
      setClockNowIso(new Date().toISOString());
      setStatus("ready");
    } else {
      setStatus("unauthenticated");
    }
  }, [applyBootstrap, syncOfflineQueue]);

  // Theme DOM sync
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("smartspend-theme", next);
      window.dispatchEvent(new Event("smartspend-theme-change"));
    }
  }, []);

  // Initial load, Service Worker registration, online/offline sync, and SW messages
  useEffect(() => {
    let active = true;
    void (async () => {
      await registerServiceWorker();
      if (active) await refreshBootstrap();
    })();

    const handleOnline = () => {
      void syncOfflineQueue();
    };
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "SMARTSPEND_SYNC_COMPLETED") {
        void refreshBootstrap();
      }
    };

    window.addEventListener("online", handleOnline);
    navigator.serviceWorker?.addEventListener("message", handleSwMessage);

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      navigator.serviceWorker?.removeEventListener("message", handleSwMessage);
    };
  }, [refreshBootstrap, syncOfflineQueue]);

  // Automatic Midnight Reset Watcher (Asia/Kolkata or configured timezone)
  useEffect(() => {
    if (status !== "ready") return;
    const msUntilMidnight = getMsUntilLocalMidnight(new Date(), config.timezone);
    const timer = setTimeout(() => {
      setClockNowIso(new Date().toISOString());
      void refreshBootstrap();
    }, Math.min(msUntilMidnight + 1500, 2_147_483_000));
    return () => clearTimeout(timer);
  }, [status, config.timezone, clockNowIso, refreshBootstrap]);

  const openQuickEntry = useCallback((expense?: ExpenseRecord | null) => {
    setEditingExpense(expense ?? null);
    setQuickEntryOpen(true);
  }, []);

  const closeQuickEntry = useCallback(() => {
    setQuickEntryOpen(false);
    setEditingExpense(null);
  }, []);

  const evaluateOfflineAlertLocally = useCallback(
    async (nextExpenses: ExpenseRecord[]) => {
      const nextMetrics = computeDashboardMetrics(nextExpenses, config, {
        now: new Date(),
        userCreatedAt: user?.createdAt,
      });
      const existingKeys = new Set(alerts.map((a) => `${a.ruleKey}::${a.periodKey}`));
      const { newAlerts } = evaluateSpendingAlerts(nextMetrics, config, existingKeys);
      const toNotify = newAlerts.filter((a) => a.shouldNotify);
      if (newAlerts.length > 0) {
        const synthesized: AlertLogRecord[] = newAlerts.map((c) => ({
          id: `offline-${c.ruleKey}-${c.periodKey}`,
          ruleKey: c.ruleKey,
          periodKey: c.periodKey,
          scope: c.scope,
          severity: c.severity,
          title: c.title,
          message: c.message,
          thresholdAmount: c.thresholdAmount,
          spentAmount: c.spentAmount,
          triggeredAt: new Date().toISOString(),
          dismissedAt: null,
        }));
        setAlerts((prev) => [...synthesized, ...prev]);
      }
      if (toNotify.length > 0) {
        await notifyTriggeredAlerts(toNotify);
      }
    },
    [config, user?.createdAt, alerts, notifyTriggeredAlerts]
  );

  const addExpense: SmartSpendContextValue["addExpense"] = useCallback(
    async (input) => {
      const clientId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const optimistic: ExpenseRecord = {
        id: clientId,
        clientId,
        userId: user?.id,
        amount: input.amount,
        category: input.category,
        description: input.description,
        paymentMethod: input.paymentMethod,
        occurredAt: input.occurredAt,
        updatedAt: new Date().toISOString(),
        pendingSync: true,
      };

      if (navigator.onLine) {
        try {
          const res = await fetch("/api/expenses", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...input, clientId }),
          });
          if (res.ok) {
            const data = await res.json();
            const saved: ExpenseRecord = data.expense;
            const nextList = [saved, ...expenses].sort(
              (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
            );
            setExpenses(nextList);
            if (data.alerts) setAlerts(data.alerts);
            if (user) {
              await saveOfflineBootstrap({
                user,
                config,
                expenses: nextList,
                wishlist,
                alerts: data.alerts || alerts,
              }).catch(() => null);
            }
            if (data.newlyTriggered && data.newlyTriggered.length > 0) {
              await notifyTriggeredAlerts(data.newlyTriggered);
            }
            return { ok: true, offline: false };
          }
          if (res.status >= 400 && res.status < 500) {
            const errJson = await res.json().catch(() => ({}));
            return { ok: false, error: errJson.error || "Invalid expense entry" };
          }
        } catch {
          // Network failure -> fall through to offline queue
        }
      }

      // Offline save + queue
      await queueOfflineExpenseCreate(optimistic);
      const nextList = [optimistic, ...expenses].sort(
        (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
      );
      setExpenses(nextList);
      const ops = await getPendingSyncOps();
      setPendingSyncCount(ops.length);
      await requestBackgroundSync();
      await evaluateOfflineAlertLocally(nextList);
      pushToast({
        severity: "info",
        title: "Saved Offline",
        message: "Expense stored safely in IndexedDB and queued for automatic sync.",
      });
      return { ok: true, offline: true };
    },
    [user, expenses, config, wishlist, alerts, notifyTriggeredAlerts, evaluateOfflineAlertLocally, pushToast]
  );

  const editExpense: SmartSpendContextValue["editExpense"] = useCallback(
    async (expense, updates) => {
      const targetId = expense.id;
      if (navigator.onLine) {
        try {
          const res = await fetch(`/api/expenses/${encodeURIComponent(targetId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updates),
          });
          if (res.ok) {
            const data = await res.json();
            const updated: ExpenseRecord = data.expense;
            const nextList = expenses
              .map((e) => (e.id === expense.id ? updated : e))
              .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
            setExpenses(nextList);
            if (data.alerts) setAlerts(data.alerts);
            if (user) {
              await saveOfflineBootstrap({
                user,
                config,
                expenses: nextList,
                wishlist,
                alerts: data.alerts || alerts,
              }).catch(() => null);
            }
            if (data.newlyTriggered && data.newlyTriggered.length > 0) {
              await notifyTriggeredAlerts(data.newlyTriggered);
            }
            return { ok: true, offline: false };
          }
          if (res.status >= 400 && res.status < 500) {
            const errJson = await res.json().catch(() => ({}));
            return { ok: false, error: errJson.error || "Failed to update expense" };
          }
        } catch {
          // Offline fallback
        }
      }

      await queueOfflineExpenseUpdate(expense, updates);
      const nextList = expenses
        .map((e) => (e.id === expense.id ? { ...e, ...updates, pendingSync: true } : e))
        .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
      setExpenses(nextList);
      const ops = await getPendingSyncOps();
      setPendingSyncCount(ops.length);
      await requestBackgroundSync();
      await evaluateOfflineAlertLocally(nextList);
      return { ok: true, offline: true };
    },
    [expenses, user, config, wishlist, alerts, notifyTriggeredAlerts, evaluateOfflineAlertLocally]
  );

  const removeExpense: SmartSpendContextValue["removeExpense"] = useCallback(
    async (expense) => {
      if (navigator.onLine) {
        try {
          const res = await fetch(`/api/expenses/${encodeURIComponent(expense.id)}`, {
            method: "DELETE",
          });
          if (res.ok) {
            const data = await res.json();
            const nextList = expenses.filter((e) => e.id !== expense.id);
            setExpenses(nextList);
            if (data.alerts) setAlerts(data.alerts);
            if (user) {
              await saveOfflineBootstrap({
                user,
                config,
                expenses: nextList,
                wishlist,
                alerts: data.alerts || alerts,
              }).catch(() => null);
            }
            return { ok: true, offline: false };
          }
        } catch {
          // Offline fallback
        }
      }

      await queueOfflineExpenseDelete(expense);
      const nextList = expenses.filter((e) => e.id !== expense.id);
      setExpenses(nextList);
      const ops = await getPendingSyncOps();
      setPendingSyncCount(ops.length);
      await requestBackgroundSync();
      return { ok: true, offline: true };
    },
    [expenses, user, config, wishlist, alerts]
  );

  const updateBudgetConfig: SmartSpendContextValue["updateBudgetConfig"] = useCallback(
    async (nextConfig) => {
      try {
        const res = await fetch("/api/budget", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextConfig),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || "Failed to save settings" };

        setConfig(data.config);
        if (data.alerts) setAlerts(data.alerts);
        if (user) {
          await saveOfflineBootstrap({
            user,
            config: data.config,
            expenses,
            wishlist,
            alerts: data.alerts || alerts,
          }).catch(() => null);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error while saving settings" };
      }
    },
    [user, expenses, wishlist, alerts]
  );

  const dismissAlert = useCallback(
    async (alertId?: string) => {
      try {
        const res = await fetch("/api/alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(alertId ? { alertId } : { dismissAll: true }),
        });
        if (res.ok) {
          const data = await res.json();
          setAlerts(data.alerts);
        }
      } catch {
        // Optimistic local dismiss
        setAlerts((prev) =>
          prev.map((a) => (!alertId || a.id === alertId ? { ...a, dismissedAt: new Date().toISOString() } : a))
        );
      }
    },
    []
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    await clearAllOfflineData().catch(() => null);
    setUser(null);
    setExpenses([]);
    setWishlist([]);
    setAlerts([]);
    setPendingSyncCount(0);
    setStatus("unauthenticated");
    router.push("/");
  }, [router]);

  const value: SmartSpendContextValue = {
    status,
    user,
    config,
    expenses,
    wishlist,
    alerts,
    metrics: computed.metrics,
    wishlistSummary: computed.wishlistSummary,
    insights: computed.insights,
    liveBanner: computed.liveBanner,
    isOnline,
    pendingSyncCount,
    isSyncing,
    lastSyncAt,
    toasts,
    quickEntryOpen,
    editingExpense,
    theme,
    setTheme,
    openQuickEntry,
    closeQuickEntry,
    dismissToast,
    pushToast,
    applyBootstrap,
    refreshBootstrap,
    syncOfflineQueue,
    addExpense,
    editExpense,
    removeExpense,
    updateBudgetConfig,
    dismissAlert,
    setWishlistState: setWishlist,
    logout,
  };

  return <SmartSpendContext.Provider value={value}>{children}</SmartSpendContext.Provider>;
}

export function useSmartSpend() {
  const ctx = useContext(SmartSpendContext);
  if (!ctx) {
    throw new Error("useSmartSpend must be used inside SmartSpendProvider");
  }
  return ctx;
}
