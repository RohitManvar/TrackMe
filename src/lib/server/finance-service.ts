import { and, desc, eq, isNull } from "drizzle-orm";
import { db, ensureDatabaseSchema } from "@/db";
import { alertLogs, budgetConfigs, expenses, wishlistItems } from "@/db/schema";
import {
  DEFAULT_ALERT_RULES,
  DEFAULT_DAILY_LIMIT,
  DEFAULT_MONTHLY_LIMIT,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEKLY_LIMIT,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/finance/constants";
import { computeDashboardMetrics } from "@/lib/finance/calculations";
import { evaluateSpendingAlerts } from "@/lib/finance/alerts";
import { generateSmartInsights } from "@/lib/finance/insights";
import type {
  AlertLogRecord,
  BudgetConfigData,
  ExpenseRecord,
  TriggeredAlertCandidate,
} from "@/lib/finance/types";
import { evaluateWishlistReminderAlerts, computeWishlistSummary } from "@/lib/wishlist/reminders";
import type { ReminderPreset, WishlistItemRecord, WishlistPriority, WishlistStatus } from "@/lib/wishlist/types";
import { sendWebPushToUser } from "@/lib/push/webpush";
import type { AuthUser } from "@/lib/auth/session";

export function serializeExpenseRow(row: typeof expenses.$inferSelect): ExpenseRecord {
  return {
    id: row.id,
    clientId: row.clientId,
    userId: row.userId,
    amount: Number(row.amount),
    category: row.category as ExpenseCategory,
    description: row.description,
    paymentMethod: row.paymentMethod as PaymentMethod,
    occurredAt: row.occurredAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export function serializeWishlistRow(row: typeof wishlistItems.$inferSelect): WishlistItemRecord {
  return {
    id: row.id,
    clientId: row.clientId,
    name: row.name,
    estimatedPrice: Number(row.estimatedPrice),
    category: row.category as ExpenseCategory,
    priority: row.priority as WishlistPriority,
    targetDate: row.targetDate,
    productUrl: row.productUrl,
    imageUrl: row.imageUrl,
    notes: row.notes,
    reminderDate: row.reminderDate,
    reminderPreset: row.reminderPreset as ReminderPreset,
    status: row.status as WishlistStatus,
    savingsTarget: Number(row.savingsTarget),
    savedAmount: Number(row.savedAmount),
    plannedDailySaving: Number(row.plannedDailySaving),
    purchasedAmount: row.purchasedAmount !== null ? Number(row.purchasedAmount) : null,
    purchasedAt: row.purchasedAt ? row.purchasedAt.toISOString() : null,
    purchasedExpenseId: row.purchasedExpenseId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export function serializeAlertRow(row: typeof alertLogs.$inferSelect): AlertLogRecord {
  return {
    id: row.id,
    ruleKey: row.ruleKey,
    periodKey: row.periodKey,
    scope: row.scope as AlertLogRecord["scope"],
    severity: row.severity as AlertLogRecord["severity"],
    title: row.title,
    message: row.message,
    thresholdAmount: Number(row.thresholdAmount),
    spentAmount: Number(row.spentAmount),
    triggeredAt: row.triggeredAt.toISOString(),
    dismissedAt: row.dismissedAt ? row.dismissedAt.toISOString() : null,
  };
}

export async function getOrCreateBudgetConfig(userId: string): Promise<BudgetConfigData> {
  await ensureDatabaseSchema();
  const rows = await db
    .select()
    .from(budgetConfigs)
    .where(eq(budgetConfigs.userId, userId))
    .limit(1);

  if (rows.length > 0) {
    const r = rows[0];
    return {
      dailyLimit: Number(r.dailyLimit),
      weeklyLimit: Number(r.weeklyLimit),
      monthlyLimit: Number(r.monthlyLimit),
      rolloverEnabled: r.rolloverEnabled,
      timezone: r.timezone || DEFAULT_TIMEZONE,
      categoryBudgets: (r.categoryBudgets || {}) as Partial<Record<ExpenseCategory, number>>,
      alertRules: Array.isArray(r.alertRules) && r.alertRules.length > 0 ? r.alertRules : DEFAULT_ALERT_RULES,
    };
  }

  const [created] = await db
    .insert(budgetConfigs)
    .values({
      userId,
      dailyLimit: DEFAULT_DAILY_LIMIT.toFixed(2),
      weeklyLimit: DEFAULT_WEEKLY_LIMIT.toFixed(2),
      monthlyLimit: DEFAULT_MONTHLY_LIMIT.toFixed(2),
      rolloverEnabled: false,
      timezone: DEFAULT_TIMEZONE,
      categoryBudgets: {},
      alertRules: DEFAULT_ALERT_RULES,
    })
    .onConflictDoNothing()
    .returning();

  if (!created) {
    return getOrCreateBudgetConfig(userId);
  }

  return {
    dailyLimit: Number(created.dailyLimit),
    weeklyLimit: Number(created.weeklyLimit),
    monthlyLimit: Number(created.monthlyLimit),
    rolloverEnabled: created.rolloverEnabled,
    timezone: created.timezone,
    categoryBudgets: {},
    alertRules: DEFAULT_ALERT_RULES,
  };
}

export async function listActiveExpenses(userId: string): Promise<ExpenseRecord[]> {
  await ensureDatabaseSchema();
  const rows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.userId, userId), isNull(expenses.deletedAt)))
    .orderBy(desc(expenses.occurredAt));

  return rows.map(serializeExpenseRow);
}

export async function listActiveWishlist(userId: string): Promise<WishlistItemRecord[]> {
  await ensureDatabaseSchema();
  const rows = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.userId, userId), isNull(wishlistItems.deletedAt)))
    .orderBy(desc(wishlistItems.updatedAt));

  return rows.map(serializeWishlistRow);
}

export async function listAlertLogs(userId: string): Promise<AlertLogRecord[]> {
  await ensureDatabaseSchema();
  const rows = await db
    .select()
    .from(alertLogs)
    .where(eq(alertLogs.userId, userId))
    .orderBy(desc(alertLogs.triggeredAt))
    .limit(100);

  return rows.map(serializeAlertRow);
}

export async function evaluateAndPersistAllAlerts(
  user: AuthUser,
  options?: { sendPush?: boolean; now?: Date }
): Promise<{
  metrics: ReturnType<typeof computeDashboardMetrics>;
  wishlistSummary: ReturnType<typeof computeWishlistSummary>;
  newlyTriggered: AlertLogRecord[];
  liveBanner: TriggeredAlertCandidate | null;
}> {
  const now = options?.now ?? new Date();
  const [config, userExpenses, userWishlist, existingAlerts] = await Promise.all([
    getOrCreateBudgetConfig(user.id),
    listActiveExpenses(user.id),
    listActiveWishlist(user.id),
    listAlertLogs(user.id),
  ]);

  const existingKeys = new Set(existingAlerts.map((a) => `${a.ruleKey}::${a.periodKey}`));
  const metrics = computeDashboardMetrics(userExpenses, config, {
    now,
    userCreatedAt: user.createdAt,
  });

  const { newAlerts: spendingAlerts, liveBanner } = evaluateSpendingAlerts(metrics, config, existingKeys);
  const wishlistAlerts = evaluateWishlistReminderAlerts(userWishlist, existingKeys, {
    now,
    timezone: config.timezone,
  });
  const wishlistSummary = computeWishlistSummary(userWishlist, { now, timezone: config.timezone });

  const combined = [...spendingAlerts, ...wishlistAlerts];
  const newlyTriggered: AlertLogRecord[] = [];

  for (const candidate of combined) {
    const [inserted] = await db
      .insert(alertLogs)
      .values({
        userId: user.id,
        ruleKey: candidate.ruleKey,
        periodKey: candidate.periodKey,
        scope: candidate.scope,
        severity: candidate.severity,
        title: candidate.title,
        message: candidate.message,
        thresholdAmount: candidate.thresholdAmount.toFixed(2),
        spentAmount: candidate.spentAmount.toFixed(2),
        channelInApp: true,
        channelPush: false,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted && candidate.shouldNotify) {
      const record = serializeAlertRow(inserted);
      newlyTriggered.push(record);
    }
  }

  if (options?.sendPush !== false && newlyTriggered.length > 0) {
    for (const alert of newlyTriggered) {
      const res = await sendWebPushToUser(user.id, {
        title: alert.title,
        body: alert.message,
        url: alert.ruleKey.startsWith("wishlist:") ? "/wishlist" : "/",
        tag: `${alert.ruleKey}:${alert.periodKey}`,
      });
      if (res.sent > 0) {
        await db
          .update(alertLogs)
          .set({ channelPush: true })
          .where(eq(alertLogs.id, alert.id));
      }
    }
  }

  return { metrics, wishlistSummary, newlyTriggered, liveBanner };
}

export async function getBootstrapPayload(user: AuthUser) {
  const now = new Date();
  const [config, userExpenses, userWishlist] = await Promise.all([
    getOrCreateBudgetConfig(user.id),
    listActiveExpenses(user.id),
    listActiveWishlist(user.id),
  ]);

  const evalResult = await evaluateAndPersistAllAlerts(user, { sendPush: false, now });
  const alerts = await listAlertLogs(user.id);
  const insights = generateSmartInsights(userExpenses, evalResult.metrics);

  return {
    user,
    config,
    expenses: userExpenses,
    wishlist: userWishlist,
    alerts,
    metrics: evalResult.metrics,
    wishlistSummary: evalResult.wishlistSummary,
    insights,
    liveBanner: evalResult.liveBanner,
    newlyTriggered: evalResult.newlyTriggered,
    serverNow: now.toISOString(),
  };
}
