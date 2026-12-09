"use client";

import React, { useMemo, useState } from "react";
import {
  BellRing,
  Calendar,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  PauseCircle,
  Pencil,
  PiggyBank,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { useSmartSpend } from "@/components/providers/SmartSpendProvider";
import { CategoryBadge } from "@/components/shell/CategoryBadge";
import { CATEGORIES, PAYMENT_METHODS, type ExpenseCategory, type PaymentMethod } from "@/lib/finance/constants";
import { formatINR } from "@/lib/finance/format";
import { formatDateTimeLocalInput, parseDateTimeInputInTimeZone } from "@/lib/finance/timezone";
import { showLocalBrowserNotification } from "@/lib/push/notifications";
import { computeSavingsProgress } from "@/lib/wishlist/reminders";
import {
  WISHLIST_PRIORITIES,
  WISHLIST_STATUSES,
  type ReminderPreset,
  type WishlistItemRecord,
  type WishlistPriority,
  type WishlistStatus,
} from "@/lib/wishlist/types";

type StatusFilter = "ALL" | WishlistStatus;

function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 320;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas unavailable"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

export default function WishlistPage() {
  const {
    wishlist,
    wishlistSummary,
    setWishlistState,
    refreshBootstrap,
    config,
    pushToast,
  } = useSmartSpend();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WishlistItemRecord | null>(null);
  const [name, setName] = useState("");
  const [estimatedPrice, setEstimatedPrice] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Shopping");
  const [priority, setPriority] = useState<WishlistPriority>("Medium");
  const [targetDate, setTargetDate] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset>("none");
  const [reminderDate, setReminderDate] = useState("");
  const [statusVal, setStatusVal] = useState<WishlistStatus>("Planned");
  const [savingsTarget, setSavingsTarget] = useState("");
  const [savedAmount, setSavedAmount] = useState("0");
  const [plannedDailySaving, setPlannedDailySaving] = useState("50");
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Mark as Purchased modal state
  const [purchaseItem, setPurchaseItem] = useState<WishlistItemRecord | null>(null);
  const [actualAmount, setActualAmount] = useState("");
  const [purchaseDt, setPurchaseDt] = useState("");
  const [purchaseMethod, setPurchaseMethod] = useState<PaymentMethod>("UPI");
  const [purchaseNotes, setPurchaseNotes] = useState("");
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);

  // Custom savings input per item
  const [customSaveMap, setCustomSaveMap] = useState<Record<string, string>>({});

  const filteredItems = useMemo(() => {
    return wishlist.filter((item) => {
      if (item.deletedAt) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [wishlist, statusFilter, priorityFilter]);

  const openCreateModal = () => {
    setEditingItem(null);
    setName("");
    setEstimatedPrice("");
    setCategory("Shopping");
    setPriority("Medium");
    setTargetDate("");
    setProductUrl("");
    setImageUrl("");
    setNotes("");
    setReminderPreset("none");
    setReminderDate("");
    setStatusVal("Planned");
    setSavingsTarget("");
    setSavedAmount("0");
    setPlannedDailySaving("50");
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (item: WishlistItemRecord) => {
    setEditingItem(item);
    setName(item.name);
    setEstimatedPrice(String(item.estimatedPrice));
    setCategory(item.category);
    setPriority(item.priority);
    setTargetDate(item.targetDate || "");
    setProductUrl(item.productUrl || "");
    setImageUrl(item.imageUrl || "");
    setNotes(item.notes || "");
    setReminderPreset(item.reminderPreset);
    setReminderDate(item.reminderDate || "");
    setStatusVal(item.status);
    setSavingsTarget(String(item.savingsTarget));
    setSavedAmount(String(item.savedAmount));
    setPlannedDailySaving(String(item.plannedDailySaving));
    setFormError(null);
    setFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setImageUrl(compressed);
    } catch {
      setFormError("Could not process image file. Try a smaller PNG/JPEG.");
    }
  };

  const notifyAlerts = async (
    triggered?: Array<{ title: string; message: string; severity: "info" | "warning" | "danger" }>
  ) => {
    if (!triggered?.length) return;
    for (const a of triggered) {
      pushToast({ severity: a.severity, title: a.title, message: a.message });
      await showLocalBrowserNotification({ title: a.title, body: a.message, url: "/wishlist" });
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const est = Number(estimatedPrice);
    if (!Number.isFinite(est) || est <= 0) {
      setFormError("Estimated price must be greater than ₹0.");
      return;
    }

    const targetNum = savingsTarget.trim() ? Number(savingsTarget) : est;
    const savedNum = savedAmount.trim() ? Number(savedAmount) : 0;
    const dailyNum = plannedDailySaving.trim() ? Number(plannedDailySaving) : 50;

    setSavingForm(true);
    try {
      const payload = {
        name: name.trim(),
        estimatedPrice: est,
        category,
        priority,
        targetDate: targetDate || null,
        productUrl: productUrl.trim(),
        imageUrl: imageUrl.trim(),
        notes: notes.trim(),
        reminderPreset,
        reminderDate: reminderDate || null,
        status: statusVal,
        savingsTarget: targetNum,
        savedAmount: savedNum,
        plannedDailySaving: dailyNum,
      };

      const res = await fetch(editingItem ? `/api/wishlist/${editingItem.id}` : "/api/wishlist", {
        method: editingItem ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not save wishlist item.");
        return;
      }

      if (editingItem) {
        setWishlistState((prev) => prev.map((it) => (it.id === editingItem.id ? data.item : it)));
      } else {
        setWishlistState((prev) => [data.item, ...prev]);
      }
      await notifyAlerts(data.newlyTriggered);
      setFormOpen(false);
    } catch {
      setFormError("Network error while saving item.");
    } finally {
      setSavingForm(false);
    }
  };

  const handleAddSavings = async (item: WishlistItemRecord, addAmount: number) => {
    if (!Number.isFinite(addAmount) || addAmount <= 0) return;
    try {
      const res = await fetch(`/api/wishlist/${item.id}/add-savings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addAmount }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast({ severity: "danger", title: "Could not add savings", message: data.error || "Error" });
        return;
      }
      setWishlistState((prev) => prev.map((it) => (it.id === item.id ? data.item : it)));
      setCustomSaveMap((prev) => ({ ...prev, [item.id]: "" }));
      await notifyAlerts(data.newlyTriggered);
    } catch {
      pushToast({ severity: "danger", title: "Offline", message: "Connect to the internet to update wishlist savings." });
    }
  };

  const handleQuickStatus = async (item: WishlistItemRecord, nextStatus: WishlistStatus) => {
    try {
      const res = await fetch(`/api/wishlist/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (res.ok) {
        setWishlistState((prev) => prev.map((it) => (it.id === item.id ? data.item : it)));
      }
    } catch {
      pushToast({ severity: "danger", title: "Offline", message: "Could not update item status while offline." });
    }
  };

  const handleDeleteItem = async (item: WishlistItemRecord) => {
    try {
      const res = await fetch(`/api/wishlist/${item.id}`, { method: "DELETE" });
      if (res.ok) {
        setWishlistState((prev) => prev.filter((it) => it.id !== item.id));
      }
    } catch {
      pushToast({ severity: "danger", title: "Offline", message: "Could not delete item while offline." });
    }
  };

  const openPurchaseModal = (item: WishlistItemRecord) => {
    setPurchaseItem(item);
    setActualAmount(String(item.estimatedPrice));
    setPurchaseDt(formatDateTimeLocalInput(new Date(), config.timezone));
    setPurchaseMethod("UPI");
    setPurchaseNotes(`Wishlist purchase: ${item.name}`);
    setPurchaseError(null);
  };

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseItem) return;
    const amt = Number(actualAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPurchaseError("Actual purchase amount must be greater than ₹0.");
      return;
    }

    setPurchasing(true);
    setPurchaseError(null);
    try {
      const occurredAt = parseDateTimeInputInTimeZone(purchaseDt, config.timezone).toISOString();
      const res = await fetch(`/api/wishlist/${purchaseItem.id}/purchase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualAmount: amt,
          occurredAt,
          paymentMethod: purchaseMethod,
          notes: purchaseNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPurchaseError(data.error || "Failed to record purchase");
        return;
      }

      await refreshBootstrap();
      await notifyAlerts(data.newlyTriggered);
      pushToast({
        severity: "success",
        title: "Purchased & Recorded",
        message: `${purchaseItem.name} (${formatINR(amt)}) added to your expense history.`,
      });
      setPurchaseItem(null);
    } catch {
      setPurchaseError("Network error while recording purchase.");
    } finally {
      setPurchasing(false);
    }
  };

  const priorityBadgeClass = (p: WishlistPriority) =>
    p === "High"
      ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
      : p === "Medium"
        ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
        : "bg-slate-500/12 text-slate-600 dark:text-slate-400";

  const statusBadgeClass = (s: WishlistStatus) =>
    s === "Purchased"
      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      : s === "Saved For"
        ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
        : s === "Postponed"
          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
          : s === "Cancelled"
            ? "bg-slate-500/15 text-slate-500"
            : "bg-violet-500/15 text-violet-600 dark:text-violet-400";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Wishlist &amp; Purchase Planner</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Save intentionally for future items without counting them against today&apos;s {formatINR(config.dailyLimit)} spending limit until purchased.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          data-testid="add-wishlist-btn"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add Wishlist Item</span>
        </button>
      </div>

      {/* Wishlist Dashboard KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Wishlist Value</p>
          <p data-testid="wishlist-total-value" className="text-base font-semibold tabular-nums mt-1">
            {formatINR(wishlistSummary.totalWishlistValue)}
          </p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Planned Items</p>
          <p data-testid="wishlist-planned-count" className="text-base font-semibold tabular-nums mt-1">
            {wishlistSummary.plannedCount + wishlistSummary.savedForCount}
          </p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Total Saved</p>
          <p data-testid="wishlist-total-saved" className="text-base font-semibold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {formatINR(wishlistSummary.totalSavingsAccumulated)}
          </p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Reminders</p>
          <p className="text-base font-semibold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {wishlistSummary.upcomingReminders.length}
          </p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Purchased</p>
          <p className="text-base font-semibold tabular-nums mt-1">{wishlistSummary.purchasedCount}</p>
        </div>
        <div className="surface-card rounded-2xl p-3.5">
          <p className="text-[11px] text-[var(--text-muted)]">Postponed</p>
          <p className="text-base font-semibold tabular-nums mt-1">{wishlistSummary.postponedCount}</p>
        </div>
      </div>

      {/* Upcoming & Overdue Reminders */}
      {wishlistSummary.upcomingReminders.length > 0 && (
        <section className="surface-card rounded-2xl p-4 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5 text-amber-500" />
            <span>Active &amp; Upcoming Purchase Reminders</span>
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {wishlistSummary.upcomingReminders.map((rem, idx) => (
              <li
                key={`${rem.itemId}-${rem.type}-${idx}`}
                className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-start gap-2.5 ${
                  rem.type === "overdue"
                    ? "bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300"
                    : rem.type === "milestone_ready"
                      ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                      : "surface-subtle"
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{rem.itemName}</p>
                  <p className="opacity-90 mt-0.5">{rem.message}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", ...WISHLIST_STATUSES] as StatusFilter[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                statusFilter === st
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-600"
                  : "surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {st === "ALL" ? "All Items" : st}
            </button>
          ))}
        </div>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
          className="rounded-xl surface-card px-3 py-1.5 text-xs outline-none"
        >
          <option value="ALL">All Priorities</option>
          {WISHLIST_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p} Priority
            </option>
          ))}
        </select>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center space-y-2">
          <PiggyBank className="w-8 h-8 text-emerald-500 mx-auto" />
          <p className="text-sm font-medium">No wishlist items in this view</p>
          <p className="text-xs text-[var(--text-muted)]">
            Add things you want to buy later (e.g. Running Shoes ₹3,500) to track savings and avoid impulse spending.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const prog = computeSavingsProgress(item);
            const isPurchased = item.status === "Purchased";
            const isClosed = isPurchased || item.status === "Cancelled";
            return (
              <article
                key={item.id}
                data-testid={`wishlist-card-${item.id}`}
                className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {item.imageUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-12 w-12 rounded-xl object-cover border border-[var(--border-color)] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-semibold truncate">{item.name}</h3>
                          {item.productUrl && (
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open link for ${item.name}`}
                              className="text-emerald-600 dark:text-emerald-400 hover:opacity-80"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                          <CategoryBadge category={item.category} />
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${priorityBadgeClass(item.priority)}`}>
                            {item.priority}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${statusBadgeClass(item.status)}`}>
                            {item.status}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-base font-semibold tabular-nums">{formatINR(item.estimatedPrice)}</p>
                      {item.targetDate && (
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums">Target {item.targetDate}</p>
                      )}
                    </div>
                  </div>

                  {item.notes && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.notes}</p>
                  )}

                  {/* Savings Progress Tracker */}
                  <div className="surface-subtle rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-medium">
                        Saved {formatINR(prog.saved)} / {formatINR(prog.target)}
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{prog.pct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${prog.pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>Remaining: {formatINR(prog.remaining)}</span>
                      <span>
                        {prog.isGoalReached
                          ? "Savings target reached!"
                          : prog.estimatedDays !== null
                            ? `Est. ${prog.estimatedDays} days at ${formatINR(item.plannedDailySaving)}/day`
                            : "Set daily saving plan"}
                      </span>
                    </div>

                    {!isClosed && (
                      <div className="pt-1 flex flex-wrap items-center gap-1.5">
                        {[50, 100, 500].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => handleAddSavings(item, amt)}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-emerald-500/40 text-[11px] font-medium tabular-nums"
                          >
                            +₹{amt}
                          </button>
                        ))}
                        <div className="flex items-center gap-1 ml-auto">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            placeholder="₹ Add"
                            value={customSaveMap[item.id] || ""}
                            onChange={(e) =>
                              setCustomSaveMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="w-20 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] px-2 py-1 text-[11px] tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddSavings(item, Number(customSaveMap[item.id]))}
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-medium"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Reminder Info */}
                  {(item.reminderDate || item.reminderPreset !== "none") && (
                    <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                      <BellRing className="w-3 h-3 text-amber-500" />
                      <span>
                        Reminder: {item.reminderPreset === "monthly" ? "Monthly" : item.reminderPreset}
                        {item.reminderDate ? ` (${item.reminderDate})` : ""}
                      </span>
                    </p>
                  )}

                  {isPurchased && item.purchasedAmount !== null && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="tabular-nums">
                        Purchased for {formatINR(item.purchasedAmount)} &amp; recorded in Expense History.
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      aria-label={`Edit ${item.name}`}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(item, item.status === "Postponed" ? "Planned" : "Postponed")}
                        title={item.status === "Postponed" ? "Resume to Planned" : "Postpone"}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-amber-500"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      aria-label={`Delete ${item.name}`}
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {!isPurchased && (
                    <button
                      type="button"
                      onClick={() => openPurchaseModal(item)}
                      data-testid={`mark-purchased-${item.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:opacity-90 text-white text-xs font-semibold px-3 py-1.5 transition"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Mark Purchased</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Wishlist Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFormOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingItem ? "Edit Wishlist Item" : "New Wishlist Item"}
            className="w-full sm:max-w-xl surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
              <h2 className="text-base font-semibold">
                {editingItem ? "Edit Wishlist Item" : "New Wishlist Item"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wl-name" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Item Name *
                  </label>
                  <input
                    id="wl-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Running Shoes"
                    className="w-full rounded-xl surface-subtle px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label htmlFor="wl-price" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Estimated Price (₹) *
                  </label>
                  <input
                    id="wl-price"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={estimatedPrice}
                    onChange={(e) => {
                      setEstimatedPrice(e.target.value);
                      if (!editingItem && !savingsTarget) setSavingsTarget(e.target.value);
                    }}
                    placeholder="3500"
                    className="w-full rounded-xl surface-subtle px-3 py-2.5 text-sm tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="wl-cat" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Category
                  </label>
                  <select
                    id="wl-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="wl-prio" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Priority
                  </label>
                  <select
                    id="wl-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as WishlistPriority)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  >
                    {WISHLIST_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="wl-status" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Status
                  </label>
                  <select
                    id="wl-status"
                    value={statusVal}
                    onChange={(e) => setStatusVal(e.target.value as WishlistStatus)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  >
                    {WISHLIST_STATUSES.filter((s) => s !== "Purchased").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Savings Planner Fields */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="wl-target" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Savings Target (₹)
                  </label>
                  <input
                    id="wl-target"
                    type="number"
                    min="1"
                    step="0.01"
                    value={savingsTarget}
                    onChange={(e) => setSavingsTarget(e.target.value)}
                    placeholder={estimatedPrice || "3500"}
                    className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="wl-saved" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Saved So Far (₹)
                  </label>
                  <input
                    id="wl-saved"
                    type="number"
                    min="0"
                    step="0.01"
                    value={savedAmount}
                    onChange={(e) => setSavedAmount(e.target.value)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="wl-daily" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Planned ₹/day
                  </label>
                  <input
                    id="wl-daily"
                    type="number"
                    min="0"
                    step="1"
                    value={plannedDailySaving}
                    onChange={(e) => setPlannedDailySaving(e.target.value)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                  />
                </div>
              </div>

              {/* Target Date + Reminder Preset */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="wl-tdate" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Target Purchase Date
                  </label>
                  <input
                    id="wl-tdate"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="wl-rpreset" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Reminder Schedule
                  </label>
                  <select
                    id="wl-rpreset"
                    value={reminderPreset}
                    onChange={(e) => setReminderPreset(e.target.value as ReminderPreset)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  >
                    <option value="none">No reminder</option>
                    <option value="specific">Specific date</option>
                    <option value="7d">After 7 days</option>
                    <option value="15d">After 15 days</option>
                    <option value="30d">After 30 days</option>
                    <option value="monthly">Monthly reminder</option>
                  </select>
                </div>
                {(reminderPreset === "specific" || reminderPreset === "monthly") && (
                  <div>
                    <label htmlFor="wl-rdate" className="block font-medium text-[var(--text-secondary)] mb-1">
                      Reminder Date
                    </label>
                    <input
                      id="wl-rdate"
                      type="date"
                      value={reminderDate}
                      onChange={(e) => setReminderDate(e.target.value)}
                      className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Product URL & Optional Image */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wl-url" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Product URL (Optional)
                  </label>
                  <input
                    id="wl-url"
                    type="url"
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="wl-img" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Image URL or Upload (Optional)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="wl-img"
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... or upload"
                      className="flex-1 rounded-xl surface-subtle px-3 py-2 outline-none"
                    />
                    <label className="cursor-pointer rounded-xl surface-subtle px-2.5 py-2 flex items-center gap-1 hover:border-emerald-500/40">
                      <ImagePlus className="w-4 h-4" />
                      <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="wl-notes" className="block font-medium text-[var(--text-secondary)] mb-1">
                  Notes
                </label>
                <textarea
                  id="wl-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Why you want it, wait for sale, size/color details..."
                  className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                />
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-rose-600 dark:text-rose-400">
                  {formError}
                </div>
              )}

              <div className="flex gap-2.5 pt-1 pb-safe">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl surface-subtle font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  {savingForm ? "Saving..." : editingItem ? "Save Changes" : "Save to Wishlist"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark as Purchased Modal */}
      {purchaseItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPurchaseItem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Complete Purchase"
            className="w-full sm:max-w-md surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
              <div>
                <h2 className="text-base font-semibold">Complete Purchase</h2>
                <p className="text-xs text-[var(--text-muted)]">{purchaseItem.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPurchaseItem(null)}
                className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPurchase} className="p-5 space-y-4 text-xs">
              <p className="text-[var(--text-secondary)]">
                Confirming this purchase creates a real transaction in your Expense History and updates today&apos;s,
                weekly, and monthly totals.
              </p>

              <div>
                <label htmlFor="pur-amt" className="block font-medium text-[var(--text-secondary)] mb-1">
                  Actual Purchase Amount (₹) *
                </label>
                <input
                  id="pur-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={actualAmount}
                  onChange={(e) => setActualAmount(e.target.value)}
                  className="w-full rounded-xl surface-subtle px-3 py-2.5 text-base font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-dt" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Purchase Date &amp; Time *
                  </label>
                  <input
                    id="pur-dt"
                    type="datetime-local"
                    required
                    value={purchaseDt}
                    onChange={(e) => setPurchaseDt(e.target.value)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="pur-pay" className="block font-medium text-[var(--text-secondary)] mb-1">
                    Payment Method
                  </label>
                  <select
                    id="pur-pay"
                    value={purchaseMethod}
                    onChange={(e) => setPurchaseMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="pur-note" className="block font-medium text-[var(--text-secondary)] mb-1">
                  Transaction Note
                </label>
                <input
                  id="pur-note"
                  type="text"
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                  className="w-full rounded-xl surface-subtle px-3 py-2 outline-none"
                />
              </div>

              {purchaseError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-rose-600 dark:text-rose-400">
                  {purchaseError}
                </div>
              )}

              <div className="flex gap-2.5 pt-1 pb-safe">
                <button
                  type="button"
                  onClick={() => setPurchaseItem(null)}
                  className="px-4 py-2.5 rounded-xl surface-subtle font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={purchasing}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  {purchasing ? "Recording..." : "Confirm Purchase & Log Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
