import {
  boolean,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AlertRule } from "@/lib/finance/constants";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)]
);

export const budgetConfigs = pgTable("budget_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  dailyLimit: numeric("daily_limit", { precision: 12, scale: 2 }).default("200.00").notNull(),
  weeklyLimit: numeric("weekly_limit", { precision: 12, scale: 2 }).default("1400.00").notNull(),
  monthlyLimit: numeric("monthly_limit", { precision: 12, scale: 2 }).default("6000.00").notNull(),
  rolloverEnabled: boolean("rollover_enabled").default(false).notNull(),
  timezone: text("timezone").default("Asia/Kolkata").notNull(),
  categoryBudgets: jsonb("category_budgets").$type<Record<string, number>>().default({}).notNull(),
  alertRules: jsonb("alert_rules").$type<AlertRule[]>().default([]).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    category: text("category").notNull(),
    description: text("description").default("").notNull(),
    paymentMethod: text("payment_method").default("UPI").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("expenses_user_occurred_idx").on(t.userId, t.occurredAt),
    uniqueIndex("expenses_user_client_id_uidx").on(t.userId, t.clientId),
  ]
);

export const alertLogs = pgTable(
  "alert_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ruleKey: text("rule_key").notNull(),
    periodKey: text("period_key").notNull(),
    scope: text("scope").notNull(),
    severity: text("severity").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    thresholdAmount: numeric("threshold_amount", { precision: 12, scale: 2 }).notNull(),
    spentAmount: numeric("spent_amount", { precision: 12, scale: 2 }).notNull(),
    channelInApp: boolean("channel_in_app").default(true).notNull(),
    channelPush: boolean("channel_push").default(false).notNull(),
    triggeredAt: timestamp("triggered_at", { withTimezone: true }).defaultNow().notNull(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("alert_logs_user_rule_period_uidx").on(t.userId, t.ruleKey, t.periodKey),
    index("alert_logs_user_triggered_idx").on(t.userId, t.triggeredAt),
  ]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)]
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id"),
    name: text("name").notNull(),
    estimatedPrice: numeric("estimated_price", { precision: 12, scale: 2 }).notNull(),
    category: text("category").notNull(),
    priority: text("priority").default("Medium").notNull(),
    targetDate: text("target_date"),
    productUrl: text("product_url").default("").notNull(),
    imageUrl: text("image_url").default("").notNull(),
    notes: text("notes").default("").notNull(),
    reminderDate: text("reminder_date"),
    reminderPreset: text("reminder_preset").default("none").notNull(),
    status: text("status").default("Planned").notNull(),
    savingsTarget: numeric("savings_target", { precision: 12, scale: 2 }).notNull(),
    savedAmount: numeric("saved_amount", { precision: 12, scale: 2 }).default("0.00").notNull(),
    plannedDailySaving: numeric("planned_daily_saving", { precision: 12, scale: 2 }).default("50.00").notNull(),
    purchasedAmount: numeric("purchased_amount", { precision: 12, scale: 2 }),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }),
    purchasedExpenseId: uuid("purchased_expense_id").references(() => expenses.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("wishlist_items_user_status_idx").on(t.userId, t.status),
    uniqueIndex("wishlist_items_user_client_uidx").on(t.userId, t.clientId),
  ]
);
