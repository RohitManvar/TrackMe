import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { wishlistItems } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { getLocalDateKey } from "@/lib/finance/timezone";
import { wishlistUpdateSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  getOrCreateBudgetConfig,
  listAlertLogs,
  serializeWishlistRow,
} from "@/lib/server/finance-service";
import { resolveReminderDateForPreset } from "@/lib/wishlist/reminders";
import type { ReminderPreset } from "@/lib/wishlist/types";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = wishlistUpdateSchema.parse(body);

    const existingRows = await db
      .select()
      .from(wishlistItems)
      .where(and(eq(wishlistItems.id, id), eq(wishlistItems.userId, auth.user.id), isNull(wishlistItems.deletedAt)))
      .limit(1);

    if (!existingRows.length) {
      return jsonError("Wishlist item not found", 404);
    }

    const existing = existingRows[0];
    const config = await getOrCreateBudgetConfig(auth.user.id);
    const todayKey = getLocalDateKey(new Date(), config.timezone);

    const updates: Partial<typeof wishlistItems.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.estimatedPrice !== undefined) updates.estimatedPrice = roundINR(parsed.estimatedPrice).toFixed(2);
    if (parsed.category !== undefined) updates.category = parsed.category;
    if (parsed.priority !== undefined) updates.priority = parsed.priority;
    if (parsed.targetDate !== undefined) updates.targetDate = parsed.targetDate;
    if (parsed.productUrl !== undefined) updates.productUrl = parsed.productUrl;
    if (parsed.imageUrl !== undefined) updates.imageUrl = parsed.imageUrl;
    if (parsed.notes !== undefined) updates.notes = parsed.notes;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.savingsTarget !== undefined) updates.savingsTarget = roundINR(parsed.savingsTarget).toFixed(2);
    if (parsed.savedAmount !== undefined) updates.savedAmount = roundINR(parsed.savedAmount).toFixed(2);
    if (parsed.plannedDailySaving !== undefined) {
      updates.plannedDailySaving = roundINR(parsed.plannedDailySaving).toFixed(2);
    }

    if (parsed.reminderPreset !== undefined || parsed.reminderDate !== undefined) {
      const preset = (parsed.reminderPreset ?? existing.reminderPreset) as ReminderPreset;
      const explicitDate = parsed.reminderDate !== undefined ? parsed.reminderDate : existing.reminderDate;
      updates.reminderPreset = preset;
      updates.reminderDate = resolveReminderDateForPreset(preset, explicitDate, todayKey);
    }

    const [updated] = await db
      .update(wishlistItems)
      .set(updates)
      .where(and(eq(wishlistItems.id, id), eq(wishlistItems.userId, auth.user.id)))
      .returning();

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: true });
    const alerts = await listAlertLogs(auth.user.id);

    return jsonOk({
      item: serializeWishlistRow(updated),
      wishlistSummary: evaluation.wishlistSummary,
      newlyTriggered: evaluation.newlyTriggered,
      alerts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const now = new Date();
    const deleted = await db
      .update(wishlistItems)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(wishlistItems.id, id), eq(wishlistItems.userId, auth.user.id), isNull(wishlistItems.deletedAt)))
      .returning();

    if (!deleted.length) {
      return jsonError("Wishlist item not found", 404);
    }

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: false });
    return jsonOk({
      deletedId: id,
      wishlistSummary: evaluation.wishlistSummary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
