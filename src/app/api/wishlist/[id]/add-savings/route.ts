import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { wishlistItems } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { wishlistSavingsAddSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  listAlertLogs,
  serializeWishlistRow,
} from "@/lib/server/finance-service";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = wishlistSavingsAddSchema.parse(body);

    const existingRows = await db
      .select()
      .from(wishlistItems)
      .where(and(eq(wishlistItems.id, id), eq(wishlistItems.userId, auth.user.id), isNull(wishlistItems.deletedAt)))
      .limit(1);

    if (!existingRows.length) {
      return jsonError("Wishlist item not found", 404);
    }

    const current = existingRows[0];
    if (current.status === "Purchased" || current.status === "Cancelled") {
      return jsonError(`Cannot add savings to a ${current.status.toLowerCase()} item`, 400);
    }

    const newSaved = roundINR(Number(current.savedAmount) + parsed.addAmount);
    const nextStatus = current.status === "Planned" ? "Saved For" : current.status;

    const [updated] = await db
      .update(wishlistItems)
      .set({
        savedAmount: newSaved.toFixed(2),
        status: nextStatus,
        updatedAt: new Date(),
      })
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
