import { describe, expect, it } from "vitest";
import {
  computeSavingsProgress,
  computeWishlistSummary,
  evaluateWishlistReminderAlerts,
  resolveReminderDateForPreset,
} from "@/lib/wishlist/reminders";
import type { WishlistItemRecord } from "@/lib/wishlist/types";

function makeWishlistItem(overrides: Partial<WishlistItemRecord>): WishlistItemRecord {
  return {
    id: overrides.id || "wl-1",
    name: overrides.name || "Running Shoes",
    estimatedPrice: overrides.estimatedPrice ?? 3500,
    category: overrides.category || "Shopping",
    priority: overrides.priority || "High",
    targetDate: overrides.targetDate ?? "2026-12-20",
    productUrl: overrides.productUrl || "",
    imageUrl: overrides.imageUrl || "",
    notes: overrides.notes || "",
    reminderDate: overrides.reminderDate ?? null,
    reminderPreset: overrides.reminderPreset || "none",
    status: overrides.status || "Planned",
    savingsTarget: overrides.savingsTarget ?? 3500,
    savedAmount: overrides.savedAmount ?? 1000,
    plannedDailySaving: overrides.plannedDailySaving ?? 50,
    purchasedAmount: overrides.purchasedAmount ?? null,
    purchasedAt: overrides.purchasedAt ?? null,
    purchasedExpenseId: overrides.purchasedExpenseId ?? null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
  };
}

describe("Wishlist Savings Tracker & Reminders", () => {
  it("calculates target, saved, remaining, and estimated days accurately", () => {
    const item = makeWishlistItem({
      savingsTarget: 3500,
      savedAmount: 1000,
      plannedDailySaving: 50,
    });
    const prog = computeSavingsProgress(item);
    expect(prog.target).toBe(3500);
    expect(prog.saved).toBe(1000);
    expect(prog.remaining).toBe(2500);
    expect(prog.estimatedDays).toBe(50);
    expect(prog.pct).toBe(28.6);
    expect(prog.isGoalReached).toBe(false);
  });

  it("resolves 7d, 15d, 30d reminder presets cleanly", () => {
    expect(resolveReminderDateForPreset("7d", null, "2026-12-09")).toBe("2026-12-16");
    expect(resolveReminderDateForPreset("15d", null, "2026-12-09")).toBe("2026-12-24");
    expect(resolveReminderDateForPreset("30d", null, "2026-12-09")).toBe("2027-01-08");
  });

  it("detects overdue, due-today, monthly, and milestone reminders without duplicates", () => {
    const now = new Date("2026-12-09T09:00:00.000Z"); // 2026-12-09 IST
    const items = [
      makeWishlistItem({
        id: "overdue-1",
        name: "Desk Lamp",
        targetDate: "2026-12-05",
        savedAmount: 500,
        savingsTarget: 1000,
      }),
      makeWishlistItem({
        id: "monthly-1",
        name: "Book Bundle",
        targetDate: "2027-01-15",
        reminderPreset: "monthly",
        reminderDate: "2026-11-09",
        savedAmount: 1000,
        savingsTarget: 1000,
      }),
      makeWishlistItem({
        id: "purchased-1",
        name: "Keyboard",
        status: "Purchased",
        estimatedPrice: 2000,
        purchasedAmount: 1950,
      }),
    ];

    const summary = computeWishlistSummary(items, { now, timezone: "Asia/Kolkata" });
    expect(summary.totalWishlistValue).toBe(7000); // Purchased item excluded from active planning value
    expect(summary.purchasedCount).toBe(1);
    expect(summary.upcomingReminders.some((r) => r.type === "overdue" && r.itemId === "overdue-1")).toBe(true);
    expect(summary.upcomingReminders.some((r) => r.type === "monthly" && r.itemId === "monthly-1")).toBe(true);

    const existing = new Set<string>();
    const alerts = evaluateWishlistReminderAlerts(items, existing, { now, timezone: "Asia/Kolkata" });
    expect(alerts.some((a) => a.ruleKey === "wishlist:overdue-1:overdue")).toBe(true);
    expect(alerts.some((a) => a.ruleKey === "wishlist:overdue-1:milestone:50")).toBe(true);
    expect(alerts.some((a) => a.ruleKey === "wishlist:monthly-1:monthly")).toBe(true);

    for (const a of alerts) existing.add(`${a.ruleKey}::${a.periodKey}`);
    const dupAlerts = evaluateWishlistReminderAlerts(items, existing, { now, timezone: "Asia/Kolkata" });
    expect(dupAlerts).toEqual([]);
  });
});
