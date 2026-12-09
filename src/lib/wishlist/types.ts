import type { ExpenseCategory } from "@/lib/finance/constants";

export const WISHLIST_PRIORITIES = ["High", "Medium", "Low"] as const;
export type WishlistPriority = (typeof WISHLIST_PRIORITIES)[number];

export const WISHLIST_STATUSES = [
  "Planned",
  "Saved For",
  "Purchased",
  "Postponed",
  "Cancelled",
] as const;
export type WishlistStatus = (typeof WISHLIST_STATUSES)[number];

export const REMINDER_PRESETS = ["none", "specific", "7d", "15d", "30d", "monthly"] as const;
export type ReminderPreset = (typeof REMINDER_PRESETS)[number];

export interface WishlistItemRecord {
  id: string;
  clientId?: string | null;
  name: string;
  estimatedPrice: number;
  category: ExpenseCategory;
  priority: WishlistPriority;
  targetDate: string | null; // YYYY-MM-DD
  productUrl: string;
  imageUrl: string;
  notes: string;
  reminderDate: string | null; // YYYY-MM-DD
  reminderPreset: ReminderPreset;
  status: WishlistStatus;
  savingsTarget: number;
  savedAmount: number;
  plannedDailySaving: number;
  purchasedAmount: number | null;
  purchasedAt: string | null;
  purchasedExpenseId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface WishlistDashboardSummary {
  totalWishlistValue: number;
  plannedCount: number;
  savedForCount: number;
  purchasedCount: number;
  postponedCount: number;
  cancelledCount: number;
  totalSavingsAccumulated: number;
  totalRemainingToSave: number;
  upcomingReminders: Array<{
    itemId: string;
    itemName: string;
    type: "due_today" | "upcoming" | "overdue" | "monthly" | "milestone_ready";
    dateKey: string | null;
    message: string;
  }>;
}
