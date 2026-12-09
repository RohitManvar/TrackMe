import { formatINR, roundINR } from "@/lib/finance/format";
import { addDaysToDateKey, diffDaysDateKeys, getLocalDateKey, normalizeTimeZone } from "@/lib/finance/timezone";
import type { TriggeredAlertCandidate } from "@/lib/finance/types";
import type { ReminderPreset, WishlistDashboardSummary, WishlistItemRecord } from "./types";

export function resolveReminderDateForPreset(
  preset: ReminderPreset,
  explicitDate: string | null | undefined,
  baseDateKey: string
): string | null {
  if (preset === "none") return null;
  if (preset === "7d") return addDaysToDateKey(baseDateKey, 7);
  if (preset === "15d") return addDaysToDateKey(baseDateKey, 15);
  if (preset === "30d") return addDaysToDateKey(baseDateKey, 30);
  if (preset === "monthly") return explicitDate || addDaysToDateKey(baseDateKey, 30);
  return explicitDate || null;
}

export function computeSavingsProgress(item: Pick<WishlistItemRecord, "savingsTarget" | "savedAmount" | "plannedDailySaving">) {
  const target = Math.max(0, roundINR(item.savingsTarget));
  const saved = Math.max(0, roundINR(item.savedAmount));
  const remaining = Math.max(0, roundINR(target - saved));
  const pct = target > 0 ? Math.min(100, Math.round((saved / target) * 1000) / 10) : 100;
  const dailyPlan = Math.max(0, roundINR(item.plannedDailySaving));
  const estimatedDays = remaining === 0 ? 0 : dailyPlan > 0 ? Math.ceil(remaining / dailyPlan) : null;

  return {
    target,
    saved,
    remaining,
    pct,
    estimatedDays,
    isGoalReached: target > 0 && remaining === 0,
  };
}

export function isMonthlyReminderDueToday(reminderDate: string | null, todayKey: string): boolean {
  if (!reminderDate) return false;
  if (todayKey < reminderDate) return false;
  const targetDay = Number(reminderDate.split("-")[2]);
  const todayDay = Number(todayKey.split("-")[2]);
  // Handle months shorter than targetDay (e.g., 31st -> last day of Feb/Apr)
  const [y, m] = todayKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return todayDay === Math.min(targetDay, lastDay);
}

export function computeWishlistSummary(
  items: WishlistItemRecord[],
  options?: { now?: Date; timezone?: string }
): WishlistDashboardSummary {
  const now = options?.now ?? new Date();
  const tz = normalizeTimeZone(options?.timezone);
  const todayKey = getLocalDateKey(now, tz);

  let totalWishlistValue = 0;
  let plannedCount = 0;
  let savedForCount = 0;
  let purchasedCount = 0;
  let postponedCount = 0;
  let cancelledCount = 0;
  let totalSavingsAccumulated = 0;
  let totalRemainingToSave = 0;
  const upcomingReminders: WishlistDashboardSummary["upcomingReminders"] = [];

  for (const item of items) {
    if (item.deletedAt) continue;

    if (item.status === "Planned") plannedCount += 1;
    else if (item.status === "Saved For") savedForCount += 1;
    else if (item.status === "Purchased") purchasedCount += 1;
    else if (item.status === "Postponed") postponedCount += 1;
    else if (item.status === "Cancelled") cancelledCount += 1;

    const isActiveForPlanning = item.status === "Planned" || item.status === "Saved For" || item.status === "Postponed";
    if (isActiveForPlanning) {
      totalWishlistValue = roundINR(totalWishlistValue + item.estimatedPrice);
    }

    if (item.status === "Planned" || item.status === "Saved For") {
      const progress = computeSavingsProgress(item);
      totalSavingsAccumulated = roundINR(totalSavingsAccumulated + progress.saved);
      totalRemainingToSave = roundINR(totalRemainingToSave + progress.remaining);

      if (progress.isGoalReached) {
        upcomingReminders.push({
          itemId: item.id,
          itemName: item.name,
          type: "milestone_ready",
          dateKey: item.targetDate,
          message: `${item.name} savings target (${formatINR(progress.target)}) reached! Ready to purchase.`,
        });
      }

      const isOverdueTarget = item.targetDate && item.targetDate < todayKey;
      const isOverdueReminder =
        item.reminderPreset !== "monthly" && item.reminderDate && item.reminderDate < todayKey;

      if (isOverdueTarget || isOverdueReminder) {
        const overdueDate = item.targetDate && item.targetDate < todayKey ? item.targetDate : item.reminderDate!;
        const daysLate = diffDaysDateKeys(overdueDate, todayKey);
        upcomingReminders.push({
          itemId: item.id,
          itemName: item.name,
          type: "overdue",
          dateKey: overdueDate,
          message: `Overdue by ${daysLate} ${daysLate === 1 ? "day" : "days"} (planned for ${overdueDate}).`,
        });
      } else if (item.reminderPreset === "monthly" && isMonthlyReminderDueToday(item.reminderDate, todayKey)) {
        upcomingReminders.push({
          itemId: item.id,
          itemName: item.name,
          type: "monthly",
          dateKey: todayKey,
          message: `Monthly purchase reminder for ${item.name} (${formatINR(item.estimatedPrice)}).`,
        });
      } else if (item.reminderDate === todayKey || item.targetDate === todayKey) {
        upcomingReminders.push({
          itemId: item.id,
          itemName: item.name,
          type: "due_today",
          dateKey: todayKey,
          message: `Reminder today for ${item.name} (${formatINR(item.estimatedPrice)}).`,
        });
      } else {
        const nextDate = item.reminderDate || item.targetDate;
        if (nextDate && nextDate > todayKey && diffDaysDateKeys(todayKey, nextDate) <= 7) {
          const daysAway = diffDaysDateKeys(todayKey, nextDate);
          upcomingReminders.push({
            itemId: item.id,
            itemName: item.name,
            type: "upcoming",
            dateKey: nextDate,
            message: `In ${daysAway} ${daysAway === 1 ? "day" : "days"} (${nextDate}) — ${formatINR(item.estimatedPrice)}.`,
          });
        }
      }
    }
  }

  return {
    totalWishlistValue,
    plannedCount,
    savedForCount,
    purchasedCount,
    postponedCount,
    cancelledCount,
    totalSavingsAccumulated,
    totalRemainingToSave,
    upcomingReminders,
  };
}

export function evaluateWishlistReminderAlerts(
  items: WishlistItemRecord[],
  existingKeys: Set<string>,
  options?: { now?: Date; timezone?: string }
): TriggeredAlertCandidate[] {
  const now = options?.now ?? new Date();
  const tz = normalizeTimeZone(options?.timezone);
  const todayKey = getLocalDateKey(now, tz);
  const monthKey = todayKey.slice(0, 7);
  const alerts: TriggeredAlertCandidate[] = [];

  for (const item of items) {
    if (item.deletedAt) continue;
    if (item.status !== "Planned" && item.status !== "Saved For") continue;

    // 1. Savings milestone reminders (50%, 75%, 100%)
    const progress = computeSavingsProgress(item);
    if (progress.target > 0 && progress.saved > 0) {
      const milestones = [100, 75, 50];
      const crossed = milestones.find((m) => progress.pct >= m);
      if (crossed) {
        const ruleKey = `wishlist:${item.id}:milestone:${crossed}`;
        const dedup = `${ruleKey}::milestone`;
        if (!existingKeys.has(dedup)) {
          alerts.push({
            ruleKey,
            periodKey: "milestone",
            scope: "category", // stored cleanly in alert_logs
            severity: crossed === 100 ? "info" : "info",
            title:
              crossed === 100
                ? `Savings Goal Reached: ${item.name}`
                : `${crossed}% Saved for ${item.name}`,
            message:
              crossed === 100
                ? `You've saved ${formatINR(progress.saved)} for ${item.name}! Ready to purchase.`
                : `You've saved ${formatINR(progress.saved)} of ${formatINR(progress.target)} (${progress.pct}%) for ${item.name}. Only ${formatINR(progress.remaining)} to go.`,
            thresholdAmount: roundINR((progress.target * crossed) / 100),
            spentAmount: progress.saved,
            shouldNotify: true,
          });
        }
      }
    }

    // 2. Overdue purchase reminder (once per day)
    const isOverdueTarget = item.targetDate && item.targetDate < todayKey;
    const isOverdueRem = item.reminderPreset !== "monthly" && item.reminderDate && item.reminderDate < todayKey;
    if (isOverdueTarget || isOverdueRem) {
      const ruleKey = `wishlist:${item.id}:overdue`;
      const dedup = `${ruleKey}::${todayKey}`;
      if (!existingKeys.has(dedup)) {
        alerts.push({
          ruleKey,
          periodKey: todayKey,
          scope: "daily",
          severity: "warning",
          title: `Overdue Purchase Reminder: ${item.name}`,
          message: `Your planned purchase "${item.name}" (${formatINR(item.estimatedPrice)}) is past its scheduled date.`,
          thresholdAmount: item.estimatedPrice,
          spentAmount: item.savedAmount,
          shouldNotify: true,
        });
      }
    }

    // 3. Due today / Monthly reminder
    if (item.reminderPreset === "monthly" && isMonthlyReminderDueToday(item.reminderDate, todayKey)) {
      const ruleKey = `wishlist:${item.id}:monthly`;
      const dedup = `${ruleKey}::${monthKey}`;
      if (!existingKeys.has(dedup)) {
        alerts.push({
          ruleKey,
          periodKey: monthKey,
          scope: "monthly",
          severity: "info",
          title: `Monthly Wishlist Reminder: ${item.name}`,
          message: `Monthly check-in for "${item.name}" (${formatINR(item.estimatedPrice)}). Saved: ${formatINR(item.savedAmount)}.`,
          thresholdAmount: item.estimatedPrice,
          spentAmount: item.savedAmount,
          shouldNotify: true,
        });
      }
    } else if (item.reminderDate === todayKey || item.targetDate === todayKey) {
      const ruleKey = `wishlist:${item.id}:due`;
      const dedup = `${ruleKey}::${todayKey}`;
      if (!existingKeys.has(dedup)) {
        alerts.push({
          ruleKey,
          periodKey: todayKey,
          scope: "daily",
          severity: "info",
          title: `Purchase Reminder: ${item.name}`,
          message: `Scheduled reminder for "${item.name}" (${formatINR(item.estimatedPrice)}). Saved: ${formatINR(item.savedAmount)}.`,
          thresholdAmount: item.estimatedPrice,
          spentAmount: item.savedAmount,
          shouldNotify: true,
        });
      }
    }
  }

  return alerts;
}
