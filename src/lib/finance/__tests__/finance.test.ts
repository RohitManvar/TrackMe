import { describe, expect, it } from "vitest";
import { computeAnalytics, buildTransactionsCsv } from "@/lib/finance/analytics";
import { evaluateSpendingAlerts } from "@/lib/finance/alerts";
import { computeDashboardMetrics } from "@/lib/finance/calculations";
import { DEFAULT_ALERT_RULES } from "@/lib/finance/constants";
import { generateSmartInsights } from "@/lib/finance/insights";
import {
  getLocalDateKey,
  getMsUntilLocalMidnight,
  parseDateTimeInputInTimeZone,
} from "@/lib/finance/timezone";
import type { BudgetConfigData, ExpenseRecord } from "@/lib/finance/types";

const BASE_CONFIG: BudgetConfigData = {
  dailyLimit: 200,
  weeklyLimit: 1400,
  monthlyLimit: 6000,
  rolloverEnabled: false,
  timezone: "Asia/Kolkata",
  categoryBudgets: {},
  alertRules: DEFAULT_ALERT_RULES,
};

function makeExpense(overrides: Partial<ExpenseRecord>): ExpenseRecord {
  return {
    id: overrides.id || "exp-1",
    amount: overrides.amount ?? 50,
    category: overrides.category ?? "Food",
    description: overrides.description ?? "",
    paymentMethod: overrides.paymentMethod ?? "UPI",
    occurredAt: overrides.occurredAt ?? "2026-12-09T09:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-09T09:00:00.000Z",
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe("Timezone & Midnight Reset (Asia/Kolkata)", () => {
  it("resolves IST date boundary accurately across UTC day rollover", () => {
    // 2026-12-09 23:45 IST === 2026-12-09 18:15 UTC
    const beforeMidnightIst = new Date("2026-12-09T18:15:00.000Z");
    // 2026-12-10 00:05 IST === 2026-12-09 18:35 UTC
    const afterMidnightIst = new Date("2026-12-09T18:35:00.000Z");

    expect(getLocalDateKey(beforeMidnightIst, "Asia/Kolkata")).toBe("2026-12-09");
    expect(getLocalDateKey(afterMidnightIst, "Asia/Kolkata")).toBe("2026-12-10");
  });

  it("parses datetime-local strings in Asia/Kolkata accurately", () => {
    const parsed = parseDateTimeInputInTimeZone("2026-12-09T00:00", "Asia/Kolkata");
    // 00:00 IST is 18:30 UTC previous day
    expect(parsed.toISOString()).toBe("2026-12-08T18:30:00.000Z");
  });

  it("computes remaining milliseconds until IST midnight", () => {
    const now = new Date("2026-12-09T18:29:00.000Z"); // 23:59:00 IST
    const ms = getMsUntilLocalMidnight(now, "Asia/Kolkata");
    expect(ms).toBe(60_000);
  });
});

describe("Daily Budget, Rollover & Calculations", () => {
  it("computes remaining budget, utilization, and excludes deleted expenses", () => {
    const now = new Date("2026-12-09T10:00:00.000Z"); // 15:30 IST on Dec 9
    const expenses = [
      makeExpense({ id: "1", amount: 100, occurredAt: "2026-12-09T04:00:00.000Z" }),
      makeExpense({ id: "2", amount: 50, occurredAt: "2026-12-09T08:00:00.000Z" }),
      makeExpense({ id: "3", amount: 90, occurredAt: "2026-12-09T09:00:00.000Z", deletedAt: "2026-12-09T09:05:00.000Z" }),
    ];

    const m = computeDashboardMetrics(expenses, BASE_CONFIG, {
      now,
      userCreatedAt: "2026-12-09T00:00:00.000Z",
    });

    expect(m.todaySpent).toBe(150);
    expect(m.dailyRemaining).toBe(50);
    expect(m.dailyUtilizationPct).toBe(75);
    expect(m.todayTransactionCount).toBe(2);
    expect(m.exceededBy).toBe(0);
  });

  it("resets daily budget at midnight IST and does not carry forward unused budget unless rollover enabled", () => {
    const day1Expense = makeExpense({ id: "1", amount: 120, occurredAt: "2026-12-08T10:00:00.000Z" });
    const day2Now = new Date("2026-12-09T02:00:00.000Z"); // Dec 9 07:30 IST

    const noRollover = computeDashboardMetrics([day1Expense], BASE_CONFIG, {
      now: day2Now,
      userCreatedAt: "2026-12-08T01:00:00.000Z",
    });
    expect(noRollover.todaySpent).toBe(0);
    expect(noRollover.effectiveDailyLimit).toBe(200);
    expect(noRollover.rolloverCarryover).toBe(0);

    const withRollover = computeDashboardMetrics(
      [day1Expense],
      { ...BASE_CONFIG, rolloverEnabled: true },
      { now: day2Now, userCreatedAt: "2026-12-08T01:00:00.000Z" }
    );
    expect(withRollover.rolloverCarryover).toBe(80);
    expect(withRollover.effectiveDailyLimit).toBe(280);
    expect(withRollover.dailyRemaining).toBe(280);
  });

  it("avoids floating point drift using paise math", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const expenses = [
      makeExpense({ id: "1", amount: 100.1, occurredAt: "2026-12-09T05:00:00.000Z" }),
      makeExpense({ id: "2", amount: 99.9, occurredAt: "2026-12-09T06:00:00.000Z" }),
    ];
    const m = computeDashboardMetrics(expenses, BASE_CONFIG, { now });
    expect(m.todaySpent).toBe(200);
    expect(m.dailyRemaining).toBe(0);
    expect(m.exceededBy).toBe(0);
  });
});

describe("Smart Spending Alerts & Deduplication", () => {
  it("triggers exact messages for 75%, 100%, and exceeded thresholds and prevents duplicates", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const existing = new Set<string>();

    // Step 1: Spend ₹150 (75%)
    const m150 = computeDashboardMetrics(
      [makeExpense({ id: "1", amount: 150, occurredAt: "2026-12-09T05:00:00.000Z" })],
      BASE_CONFIG,
      { now }
    );
    const res150 = evaluateSpendingAlerts(m150, BASE_CONFIG, existing);
    const notify150 = res150.newAlerts.filter((a) => a.shouldNotify);
    expect(notify150.length).toBe(1);
    expect(notify150[0].message).toContain("You have spent ₹150 today. Only ₹50 remaining.");
    for (const a of res150.newAlerts) existing.add(`${a.ruleKey}::${a.periodKey}`);

    // Step 2: Re-evaluating at same ₹150 produces zero duplicate notifications
    const res150Dup = evaluateSpendingAlerts(m150, BASE_CONFIG, existing);
    expect(res150Dup.newAlerts.length).toBe(0);

    // Step 3: Reach ₹200 (100%)
    const m200 = computeDashboardMetrics(
      [
        makeExpense({ id: "1", amount: 150, occurredAt: "2026-12-09T05:00:00.000Z" }),
        makeExpense({ id: "2", amount: 50, occurredAt: "2026-12-09T06:00:00.000Z" }),
      ],
      BASE_CONFIG,
      { now }
    );
    const res200 = evaluateSpendingAlerts(m200, BASE_CONFIG, existing);
    const notify200 = res200.newAlerts.filter((a) => a.shouldNotify);
    expect(notify200[0].message).toBe("Warning! You have reached your ₹200 daily budget.");
    for (const a of res200.newAlerts) existing.add(`${a.ruleKey}::${a.periodKey}`);

    // Step 4: Exceed to ₹245
    const m245 = computeDashboardMetrics(
      [
        makeExpense({ id: "1", amount: 150, occurredAt: "2026-12-09T05:00:00.000Z" }),
        makeExpense({ id: "2", amount: 50, occurredAt: "2026-12-09T06:00:00.000Z" }),
        makeExpense({ id: "3", amount: 45, occurredAt: "2026-12-09T07:00:00.000Z" }),
      ],
      BASE_CONFIG,
      { now }
    );
    const res245 = evaluateSpendingAlerts(m245, BASE_CONFIG, existing);
    const notify245 = res245.newAlerts.filter((a) => a.shouldNotify);
    expect(notify245[0].message).toBe("Budget exceeded by ₹45. Your total spending today is ₹245.");
  });
});

describe("Analytics, Insights & CSV Export", () => {
  it("generates strictly factual insights and zero fake recommendations when empty", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const emptyMetrics = computeDashboardMetrics([], BASE_CONFIG, { now });
    expect(generateSmartInsights([], emptyMetrics)).toEqual([]);

    const expenses = [
      // Previous week Food = 100
      makeExpense({ id: "p1", amount: 100, category: "Food", occurredAt: "2026-12-02T06:00:00.000Z" }),
      // Current week Food = 130 (+30%), Petrol = 220 (exceeded day)
      makeExpense({ id: "c1", amount: 130, category: "Food", occurredAt: "2026-12-08T06:00:00.000Z" }),
      makeExpense({ id: "c2", amount: 220, category: "Petrol", occurredAt: "2026-12-09T06:00:00.000Z" }),
    ];

    const analytics = computeAnalytics(expenses, BASE_CONFIG, {
      now,
      userCreatedAt: "2026-12-01T00:00:00.000Z",
    });
    const insights = generateSmartInsights(expenses, analytics.metrics);

    expect(analytics.metrics.daysExceededThisMonth).toBe(1);
    expect(analytics.metrics.highestSpendingDay).toEqual({ dateKey: "2026-12-09", amount: 220 });
    expect(insights.some((i) => i.message.includes("Petrol is your highest expense category"))).toBe(true);
    expect(insights.some((i) => i.message.includes("30% more on Food"))).toBe(true);

    const csv = buildTransactionsCsv(expenses, "Asia/Kolkata");
    expect(csv).toContain("Petrol");
    expect(csv).toContain("220.00");
  });
});
