"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  Check,
  DatabaseBackup,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import { useSmartSpend, type ThemeMode } from "@/components/providers/SmartSpendProvider";
import { CATEGORIES, DEFAULT_TIMEZONE, type AlertRule, type ExpenseCategory } from "@/lib/finance/constants";
import { formatINR } from "@/lib/finance/format";
import {
  disableWebPush,
  enableNotificationsAndPush,
  getActivePushSubscription,
  getBrowserNotificationStatus,
  showLocalBrowserNotification,
  type NotificationStatusState,
} from "@/lib/push/notifications";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
];

export default function SettingsPage() {
  const { config } = useSmartSpend();
  return <SettingsPageInner key={JSON.stringify(config)} />;
}

function SettingsPageInner() {
  const {
    user,
    config,
    updateBudgetConfig,
    isOnline,
    pendingSyncCount,
    isSyncing,
    lastSyncAt,
    syncOfflineQueue,
    refreshBootstrap,
    theme,
    setTheme,
    pushToast,
    logout,
  } = useSmartSpend();

  // Budget form state (initialized cleanly from current config via component key)
  const [dailyLimit, setDailyLimit] = useState(() => String(config.dailyLimit));
  const [weeklyLimit, setWeeklyLimit] = useState(() => String(config.weeklyLimit));
  const [monthlyLimit, setMonthlyLimit] = useState(() => String(config.monthlyLimit));
  const [rolloverEnabled, setRolloverEnabled] = useState(() => config.rolloverEnabled);
  const [timezone, setTimezone] = useState(() => config.timezone || DEFAULT_TIMEZONE);
  const [categoryBudgets, setCategoryBudgets] = useState<Record<string, number>>(
    () => config.categoryBudgets || {}
  );
  const [alertRules, setAlertRules] = useState<AlertRule[]>(() => config.alertRules || []);
  const [savingBudget, setSavingBudget] = useState(false);

  // Add category budget state
  const [newCat, setNewCat] = useState<ExpenseCategory>("Food");
  const [newCatLimit, setNewCatLimit] = useState("");

  // Add custom alert rule state
  const [newRuleScope, setNewRuleScope] = useState<"daily" | "weekly" | "monthly">("daily");
  const [newRuleMode, setNewRuleMode] = useState<"percentage" | "amount">("percentage");
  const [newRuleValue, setNewRuleValue] = useState("");
  const [newRuleLabel, setNewRuleLabel] = useState("");

  // Notification & Push state
  const [notifPerm, setNotifPerm] = useState<NotificationStatusState>(() => getBrowserNotificationStatus());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [busyPush, setBusyPush] = useState(false);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(display-mode: standalone)").matches : false
  );

  useEffect(() => {
    void getActivePushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));

    if (typeof window !== "undefined") {
      const handler = (e: Event) => {
        e.preventDefault();
        setInstallPrompt(e as BeforeInstallPromptEvent);
      };
      window.addEventListener("beforeinstallprompt", handler);
      return () => window.removeEventListener("beforeinstallprompt", handler);
    }
  }, []);

  const handleSaveBudgets = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const d = Number(dailyLimit);
    const w = Number(weeklyLimit);
    const m = Number(monthlyLimit);
    if (!Number.isFinite(d) || d <= 0 || !Number.isFinite(w) || w <= 0 || !Number.isFinite(m) || m <= 0) {
      pushToast({ severity: "danger", title: "Invalid Budget", message: "Daily, weekly, and monthly budgets must be > ₹0." });
      return;
    }

    setSavingBudget(true);
    const res = await updateBudgetConfig({
      dailyLimit: d,
      weeklyLimit: w,
      monthlyLimit: m,
      rolloverEnabled,
      timezone,
      categoryBudgets,
      alertRules,
    });
    setSavingBudget(false);
    if (res.ok) {
      pushToast({ severity: "success", title: "Settings Saved", message: "Budgets and alert rules updated." });
    } else {
      pushToast({ severity: "danger", title: "Save Failed", message: res.error || "Could not update settings." });
    }
  };

  const handleAddCategoryBudget = () => {
    const val = Number(newCatLimit);
    if (!Number.isFinite(val) || val <= 0) return;
    setCategoryBudgets((prev) => ({ ...prev, [newCat]: val }));
    setNewCatLimit("");
  };

  const handleRemoveCategoryBudget = (cat: string) => {
    setCategoryBudgets((prev) => {
      const next = { ...prev };
      delete next[cat];
      return next;
    });
  };

  const handleAddAlertRule = () => {
    const val = Number(newRuleValue);
    if (!Number.isFinite(val) || val <= 0) return;
    const label =
      newRuleLabel.trim() ||
      `${newRuleScope} ${newRuleMode === "percentage" ? `${val}%` : formatINR(val)} alert`;
    const rule: AlertRule = {
      id: `custom-${Date.now()}`,
      scope: newRuleScope,
      mode: newRuleMode,
      value: val,
      label,
      enabled: true,
    };
    setAlertRules((prev) => [...prev, rule]);
    setNewRuleValue("");
    setNewRuleLabel("");
  };

  const handleEnablePush = async () => {
    setBusyPush(true);
    setPushMessage(null);
    const result = await enableNotificationsAndPush();
    setNotifPerm(result.permission);
    setPushSubscribed(result.pushSubscribed);
    if (result.pushSubscribed) {
      setPushMessage("Browser notifications & Web Push enabled for background alerts.");
    } else if (result.reason) {
      setPushMessage(result.reason);
    }
    setBusyPush(false);
  };

  const handleSendTestPush = async () => {
    setBusyPush(true);
    setPushMessage(null);
    try {
      const localOk = await showLocalBrowserNotification({
        title: "SmartSpend Notification Test",
        body: `Tracking your ${formatINR(Number(dailyLimit) || 200)} daily budget.`,
        url: "/",
      });
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (data.sent > 0) {
        setPushMessage(`Web Push delivered to ${data.sent} subscribed device(s).`);
      } else if (localOk) {
        setPushMessage("Foreground browser notification shown. Subscribe to Web Push for background delivery.");
      } else {
        setPushMessage("Notifications are not permitted in this browser yet.");
      }
    } catch {
      setPushMessage("Could not test notification right now.");
    } finally {
      setBusyPush(false);
    }
  };

  const handleDisablePush = async () => {
    setBusyPush(true);
    await disableWebPush();
    setPushSubscribed(false);
    setPushMessage("Web Push subscription removed for this device.");
    setBusyPush(false);
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
      pushToast({ severity: "success", title: "SmartSpend Installed", message: "Launch SmartSpend from your home screen." });
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast({ severity: "danger", title: "Restore Failed", message: data.error || "Invalid backup file." });
        return;
      }
      await refreshBootstrap();
      pushToast({
        severity: "success",
        title: "Backup Restored",
        message: `Processed ${data.importedCount} backup transactions safely.`,
      });
    } catch {
      pushToast({ severity: "danger", title: "Invalid File", message: "Could not parse JSON backup file." });
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Settings &amp; Budgets</h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Configure budgets, smart alert thresholds, push notifications, PWA installation, and backups.
        </p>
      </div>

      {/* Budget & Midnight Reset Configuration */}
      <form onSubmit={handleSaveBudgets} className="surface-card rounded-2xl p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Daily, Weekly &amp; Monthly Budgets</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Daily budgets automatically reset at midnight in your selected timezone.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingBudget}
            data-testid="save-settings-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 transition disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{savingBudget ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label htmlFor="cfg-daily" className="block font-medium text-[var(--text-secondary)] mb-1">
              Daily Budget (₹)
            </label>
            <input
              id="cfg-daily"
              type="number"
              min="1"
              step="1"
              required
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              className="w-full rounded-xl surface-subtle px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label htmlFor="cfg-weekly" className="block font-medium text-[var(--text-secondary)] mb-1">
              Weekly Budget (₹)
            </label>
            <input
              id="cfg-weekly"
              type="number"
              min="1"
              step="1"
              required
              value={weeklyLimit}
              onChange={(e) => setWeeklyLimit(e.target.value)}
              className="w-full rounded-xl surface-subtle px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label htmlFor="cfg-monthly" className="block font-medium text-[var(--text-secondary)] mb-1">
              Monthly Budget (₹)
            </label>
            <input
              id="cfg-monthly"
              type="number"
              min="1"
              step="1"
              required
              value={monthlyLimit}
              onChange={(e) => setMonthlyLimit(e.target.value)}
              className="w-full rounded-xl surface-subtle px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="surface-subtle rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">Daily Budget Rollover</p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Off by default. When enabled, unused daily budget carries forward within the current month.
              </p>
            </div>
            <input
              id="cfg-rollover"
              type="checkbox"
              checked={rolloverEnabled}
              onChange={(e) => setRolloverEnabled(e.target.checked)}
              aria-label="Enable daily budget rollover"
              className="h-4 w-4 accent-emerald-600 shrink-0"
            />
          </div>

          <div className="surface-subtle rounded-xl p-3.5">
            <label htmlFor="cfg-tz" className="block font-medium mb-1">
              Midnight Reset Timezone
            </label>
            <select
              id="cfg-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs outline-none"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category-Specific Monthly Budgets */}
        <div className="border-t border-[var(--border-color)] pt-4 space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-semibold">Category-Specific Monthly Budgets</h3>
            <p className="text-[var(--text-muted)]">Set optional monthly caps per category (e.g. Food, Petrol).</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as ExpenseCategory)}
              aria-label="Category for budget"
              className="rounded-xl surface-subtle px-3 py-2 outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              placeholder="Monthly ₹ limit"
              value={newCatLimit}
              onChange={(e) => setNewCatLimit(e.target.value)}
              className="w-36 rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
            />
            <button
              type="button"
              onClick={handleAddCategoryBudget}
              className="inline-flex items-center gap-1 rounded-xl surface-subtle hover:border-emerald-500/40 px-3 py-2 font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add Cap
            </button>
          </div>

          {Object.keys(categoryBudgets).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {Object.entries(categoryBudgets).map(([cat, limit]) => (
                <div
                  key={cat}
                  className="inline-flex items-center gap-2 rounded-xl surface-subtle px-3 py-1.5 tabular-nums"
                >
                  <span className="font-medium">{cat}:</span>
                  <span>{formatINR(limit)}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCategoryBudget(cat)}
                    aria-label={`Remove ${cat} budget`}
                    className="text-[var(--text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Smart Spending Alert Thresholds */}
        <div className="border-t border-[var(--border-color)] pt-4 space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-semibold">Smart Spending Alert Rules</h3>
            <p className="text-[var(--text-muted)]">
              Triggered once per threshold per period (50%, 75%, 90%, 100% + automatic exceeded alert). Remember to click Save Changes above after editing.
            </p>
          </div>

          <ul className="space-y-2">
            {alertRules.map((rule) => (
              <li
                key={rule.id}
                className="surface-subtle rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) =>
                      setAlertRules((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, enabled: e.target.checked } : r))
                      )
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <div className="min-w-0">
                    <p className="font-medium truncate">{rule.label}</p>
                    <p className="text-[11px] text-[var(--text-muted)] capitalize tabular-nums">
                      {rule.scope} • {rule.mode === "percentage" ? `${rule.value}%` : formatINR(rule.value)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAlertRules((prev) => prev.filter((r) => r.id !== rule.id))}
                  aria-label={`Delete ${rule.label}`}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-2">
            <select
              value={newRuleScope}
              onChange={(e) => setNewRuleScope(e.target.value as "daily" | "weekly" | "monthly")}
              className="rounded-xl surface-subtle px-2.5 py-2 outline-none"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <select
              value={newRuleMode}
              onChange={(e) => setNewRuleMode(e.target.value as "percentage" | "amount")}
              className="rounded-xl surface-subtle px-2.5 py-2 outline-none"
            >
              <option value="percentage">% of budget</option>
              <option value="amount">Fixed ₹ amount</option>
            </select>
            <input
              type="number"
              min="1"
              placeholder={newRuleMode === "percentage" ? "e.g. 60" : "e.g. 120"}
              value={newRuleValue}
              onChange={(e) => setNewRuleValue(e.target.value)}
              className="w-28 rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
            />
            <input
              type="text"
              placeholder="Alert label"
              value={newRuleLabel}
              onChange={(e) => setNewRuleLabel(e.target.value)}
              className="flex-1 min-w-[140px] rounded-xl surface-subtle px-3 py-2 outline-none"
            />
            <button
              type="button"
              onClick={handleAddAlertRule}
              className="inline-flex items-center gap-1 rounded-xl surface-subtle hover:border-emerald-500/40 px-3 py-2 font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add Rule
            </button>
          </div>
        </div>
      </form>

      {/* Browser & Web Push Notifications */}
      <section className="surface-card rounded-2xl p-5 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-500" />
              <span>Browser &amp; Background Web Push Notifications</span>
            </h2>
            <p className="text-[var(--text-muted)] mt-0.5">
              Permission status:{" "}
              <span data-testid="notification-permission-status" className="font-semibold capitalize text-[var(--text-primary)]">
                {notifPerm}
              </span>{" "}
              • Web Push: <span className="font-semibold">{pushSubscribed ? "Subscribed" : "Not subscribed"}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyPush}
            onClick={handleEnablePush}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-3.5 py-2 transition disabled:opacity-60"
          >
            Enable Browser &amp; Push Notifications
          </button>
          <button
            type="button"
            disabled={busyPush}
            onClick={handleSendTestPush}
            className="rounded-xl surface-subtle hover:border-emerald-500/40 font-medium px-3.5 py-2"
          >
            Send Test Notification
          </button>
          {pushSubscribed && (
            <button
              type="button"
              disabled={busyPush}
              onClick={handleDisablePush}
              className="rounded-xl surface-subtle text-rose-500 font-medium px-3.5 py-2"
            >
              Unsubscribe
            </button>
          )}
        </div>

        {pushMessage && (
          <div className="rounded-xl surface-subtle px-3.5 py-2.5 text-[var(--text-secondary)]">{pushMessage}</div>
        )}

        <div className="rounded-xl bg-amber-500/8 border border-amber-500/20 p-3.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
          <p className="font-semibold flex items-center gap-1.5 text-[var(--text-primary)]">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
            <span>Notification Permission &amp; OS Limitations</span>
          </p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Browser notifications require HTTPS (or localhost) and explicit user permission grant.</li>
            <li>On iOS/iPadOS (16.4+), Web Push only works after adding SmartSpend to your Home Screen via Safari.</li>
            <li>If browser site permissions or OS Do Not Disturb / Focus modes block notifications, SmartSpend still records and displays all alerts inside the app.</li>
          </ul>
        </div>
      </section>

      {/* PWA Install & Offline Sync */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-500" />
            <span>Mobile App &amp; PWA Installation</span>
          </h2>
          {isStandalone ? (
            <p className="text-emerald-600 dark:text-emerald-400 font-medium">
              SmartSpend is running as an installed standalone app.
            </p>
          ) : installPrompt ? (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="rounded-xl bg-slate-900 dark:bg-emerald-600 text-white font-semibold px-4 py-2.5"
            >
              Install SmartSpend App
            </button>
          ) : (
            <div className="text-[var(--text-muted)] space-y-1">
              <p>
                <strong>Android (Chrome):</strong> Tap the browser menu (⋮) → <em>Install app</em> or{" "}
                <em>Add to Home screen</em>.
              </p>
              <p>
                <strong>iPhone (Safari):</strong> Tap Share → <em>Add to Home Screen</em>.
              </p>
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-sky-500" />
            <span>Offline Queue &amp; Sync</span>
          </h2>
          <p className="text-[var(--text-muted)]">
            Status: <span className="font-semibold text-[var(--text-primary)]">{isOnline ? "Online" : "Offline"}</span> •
            Pending queue: <span className="font-semibold tabular-nums">{pendingSyncCount}</span>
          </p>
          {lastSyncAt && (
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              Last synced: {new Date(lastSyncAt).toLocaleString("en-IN")}
            </p>
          )}
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={() => syncOfflineQueue()}
            className="inline-flex items-center gap-1.5 rounded-xl surface-subtle hover:border-emerald-500/40 px-3.5 py-2 font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
          </button>
        </div>
      </section>

      {/* Data Backups, Appearance & Account */}
      <section className="surface-card rounded-2xl p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <DatabaseBackup className="w-4 h-4 text-violet-500" />
          <span>Data Backups, Theme &amp; Account</span>
        </h2>

        <div className="flex flex-wrap gap-2">
          <a
            href="/api/backup"
            className="inline-flex items-center gap-1.5 rounded-xl surface-subtle hover:border-emerald-500/40 px-3.5 py-2 font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Full Backup (JSON)</span>
          </a>

          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl surface-subtle hover:border-emerald-500/40 px-3.5 py-2 font-medium">
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON Backup</span>
            <input type="file" accept="application/json,.json" onChange={handleRestoreBackup} className="sr-only" />
          </label>

          <a
            href="/api/export/csv"
            className="inline-flex items-center gap-1.5 rounded-xl surface-subtle hover:border-emerald-500/40 px-3.5 py-2 font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Expenses CSV</span>
          </a>
        </div>

        <div className="border-t border-[var(--border-color)] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-medium">Appearance:</span>
            {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className={`px-3 py-1.5 rounded-xl capitalize border font-medium ${
                  theme === mode
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-600"
                    : "surface-subtle text-[var(--text-secondary)]"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[var(--text-muted)]">{user?.email}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold px-3.5 py-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
