import { z } from "zod";
import { CATEGORIES, DEFAULT_TIMEZONE, PAYMENT_METHODS } from "./constants";
import { isValidTimeZone } from "./timezone";
import { REMINDER_PRESETS, WISHLIST_PRIORITIES, WISHLIST_STATUSES } from "@/lib/wishlist/types";

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Name is too long"),
  email: z.string().trim().toLowerCase().email("Valid email address is required").max(160),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email address is required"),
  password: z.string().min(1, "Password is required"),
});

export const expenseCreateSchema = z.object({
  id: z.string().uuid().optional(),
  clientId: z.string().min(4).max(100).optional(),
  amount: z
    .number({ error: "Amount must be a number" })
    .finite("Amount must be finite")
    .positive("Amount must be greater than ₹0")
    .max(10_000_000, "Amount exceeds maximum allowed limit"),
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(240, "Description must be 240 characters or fewer").optional().default(""),
  paymentMethod: z.enum(PAYMENT_METHODS).default("UPI"),
  occurredAt: z
    .string()
    .refine((val) => !Number.isNaN(new Date(val).getTime()), "Invalid date and time"),
});

export const expenseUpdateSchema = z.object({
  amount: z
    .number({ error: "Amount must be a number" })
    .finite()
    .positive("Amount must be greater than ₹0")
    .max(10_000_000)
    .optional(),
  category: z.enum(CATEGORIES).optional(),
  description: z.string().trim().max(240).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  occurredAt: z
    .string()
    .refine((val) => !Number.isNaN(new Date(val).getTime()), "Invalid date and time")
    .optional(),
});

export const alertRuleSchema = z.object({
  id: z.string().min(1).max(64),
  scope: z.enum(["daily", "weekly", "monthly"]),
  mode: z.enum(["percentage", "amount"]),
  value: z.number().finite().positive().max(10_000_000),
  label: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
});

export const budgetConfigUpdateSchema = z.object({
  dailyLimit: z.number().finite().positive("Daily limit must be positive").max(1_000_000),
  weeklyLimit: z.number().finite().positive("Weekly limit must be positive").max(5_000_000),
  monthlyLimit: z.number().finite().positive("Monthly limit must be positive").max(20_000_000),
  rolloverEnabled: z.boolean(),
  timezone: z.string().refine(isValidTimeZone, `Invalid IANA timezone (e.g. ${DEFAULT_TIMEZONE})`),
  categoryBudgets: z.record(z.string(), z.number().finite().nonnegative().max(10_000_000)).default({}),
  alertRules: z.array(alertRuleSchema).max(30),
});

export const syncOperationSchema = z.discriminatedUnion("type", [
  z.object({
    opId: z.string().min(1).max(120),
    type: z.literal("CREATE"),
    clientId: z.string().min(4).max(100),
    createdAtMs: z.number().finite(),
    payload: expenseCreateSchema,
  }),
  z.object({
    opId: z.string().min(1).max(120),
    type: z.literal("UPDATE"),
    expenseId: z.string().min(1).max(120),
    createdAtMs: z.number().finite(),
    payload: expenseUpdateSchema,
  }),
  z.object({
    opId: z.string().min(1).max(120),
    type: z.literal("DELETE"),
    expenseId: z.string().min(1).max(120),
    createdAtMs: z.number().finite(),
  }),
]);

export const syncBatchSchema = z.object({
  operations: z.array(syncOperationSchema).max(500),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export const backupImportSchema = z.object({
  version: z.number().optional(),
  budgetConfig: budgetConfigUpdateSchema.optional(),
  expenses: z.array(expenseCreateSchema).max(50_000),
});

const optionalDateKeySchema = z
  .union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    z.literal(""),
    z.null(),
  ])
  .optional()
  .transform((v) => (v ? v : null));

const optionalProductUrlSchema = z
  .union([
    z
      .string()
      .trim()
      .max(1000)
      .refine((v) => /^https?:\/\//i.test(v), "URL must start with http:// or https://"),
    z.literal(""),
    z.null(),
  ])
  .optional()
  .transform((v) => (v ? v : ""));

const optionalImageUrlSchema = z
  .union([
    z
      .string()
      .trim()
      .max(300_000)
      .refine(
        (v) => /^https?:\/\//i.test(v) || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(v),
        "Image must be a valid HTTP(S) URL or PNG/JPEG/WebP data image"
      ),
    z.literal(""),
    z.null(),
  ])
  .optional()
  .transform((v) => (v ? v : ""));

export const wishlistCreateSchema = z.object({
  clientId: z.string().min(4).max(100).optional(),
  name: z.string().trim().min(1, "Item name is required").max(120),
  estimatedPrice: z.number().finite().positive("Estimated price must be positive").max(10_000_000),
  category: z.enum(CATEGORIES),
  priority: z.enum(WISHLIST_PRIORITIES).default("Medium"),
  targetDate: optionalDateKeySchema,
  productUrl: optionalProductUrlSchema,
  imageUrl: optionalImageUrlSchema,
  notes: z.string().trim().max(500).optional().default(""),
  reminderDate: optionalDateKeySchema,
  reminderPreset: z.enum(REMINDER_PRESETS).default("none"),
  status: z.enum(WISHLIST_STATUSES).default("Planned"),
  savingsTarget: z.number().finite().positive("Savings target must be positive").max(10_000_000).optional(),
  savedAmount: z.number().finite().nonnegative().max(10_000_000).default(0),
  plannedDailySaving: z.number().finite().nonnegative().max(1_000_000).default(50),
});

export const wishlistUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  estimatedPrice: z.number().finite().positive().max(10_000_000).optional(),
  category: z.enum(CATEGORIES).optional(),
  priority: z.enum(WISHLIST_PRIORITIES).optional(),
  targetDate: optionalDateKeySchema,
  productUrl: optionalProductUrlSchema,
  imageUrl: optionalImageUrlSchema,
  notes: z.string().trim().max(500).optional(),
  reminderDate: optionalDateKeySchema,
  reminderPreset: z.enum(REMINDER_PRESETS).optional(),
  status: z.enum(WISHLIST_STATUSES).optional(),
  savingsTarget: z.number().finite().positive().max(10_000_000).optional(),
  savedAmount: z.number().finite().nonnegative().max(10_000_000).optional(),
  plannedDailySaving: z.number().finite().nonnegative().max(1_000_000).optional(),
});

export const wishlistSavingsAddSchema = z.object({
  addAmount: z.number().finite().positive("Amount to add must be positive").max(10_000_000),
});

export const wishlistPurchaseSchema = z.object({
  actualAmount: z.number().finite().positive("Purchase amount must be greater than ₹0").max(10_000_000),
  occurredAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid purchase date"),
  paymentMethod: z.enum(PAYMENT_METHODS).default("UPI"),
  notes: z.string().trim().max(240).optional(),
});
