import { db } from "@/db";
import { wishlistItems } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { getLocalDateKey } from "@/lib/finance/timezone";
import { wishlistCreateSchema } from "@/lib/finance/validation";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  getOrCreateBudgetConfig,
  listActiveWishlist,
  listAlertLogs,
  serializeWishlistRow,
} from "@/lib/server/finance-service";
import { resolveReminderDateForPreset } from "@/lib/wishlist/reminders";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: false });
    const items = await listActiveWishlist(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);

    return jsonOk({
      items,
      wishlistSummary: evaluation.wishlistSummary,
      alerts,
      newlyTriggered: evaluation.newlyTriggered,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const parsed = wishlistCreateSchema.parse(body);
    const config = await getOrCreateBudgetConfig(auth.user.id);
    const todayKey = getLocalDateKey(new Date(), config.timezone);

    const resolvedReminderDate = resolveReminderDateForPreset(
      parsed.reminderPreset,
      parsed.reminderDate,
      todayKey
    );

    const savingsTarget = roundINR(parsed.savingsTarget ?? parsed.estimatedPrice);
    const savedAmount = roundINR(parsed.savedAmount ?? 0);
    const status =
      parsed.status === "Planned" && savedAmount > 0 ? "Saved For" : parsed.status;

    const [created] = await db
      .insert(wishlistItems)
      .values({
        userId: auth.user.id,
        clientId: parsed.clientId || null,
        name: parsed.name,
        estimatedPrice: roundINR(parsed.estimatedPrice).toFixed(2),
        category: parsed.category,
        priority: parsed.priority,
        targetDate: parsed.targetDate,
        productUrl: parsed.productUrl,
        imageUrl: parsed.imageUrl,
        notes: parsed.notes,
        reminderDate: resolvedReminderDate,
        reminderPreset: parsed.reminderPreset,
        status,
        savingsTarget: savingsTarget.toFixed(2),
        savedAmount: savedAmount.toFixed(2),
        plannedDailySaving: roundINR(parsed.plannedDailySaving ?? 50).toFixed(2),
      })
      .returning();

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: true });
    const alerts = await listAlertLogs(auth.user.id);

    return jsonOk(
      {
        item: serializeWishlistRow(created),
        wishlistSummary: evaluation.wishlistSummary,
        newlyTriggered: evaluation.newlyTriggered,
        alerts,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
