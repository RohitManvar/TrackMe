import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { expenses, wishlistItems } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { generateSmartInsights } from "@/lib/finance/insights";
import { wishlistPurchaseSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  listActiveExpenses,
  listAlertLogs,
  serializeExpenseRow,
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
    const parsed = wishlistPurchaseSchema.parse(body);
    const occurredAt = new Date(parsed.occurredAt);
    const actualAmount = roundINR(parsed.actualAmount);

    const txResult = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(wishlistItems)
        .where(
          and(
            eq(wishlistItems.id, id),
            eq(wishlistItems.userId, auth.user.id),
            isNull(wishlistItems.deletedAt)
          )
        )
        .limit(1);

      if (!existingRows.length) {
        return { ok: false as const, error: "Wishlist item not found", status: 404 as const };
      }

      const item = existingRows[0];
      if (item.status === "Purchased") {
        return { ok: false as const, error: "Item is already marked as Purchased", status: 409 as const };
      }

      const description =
        parsed.notes?.trim() || `Wishlist purchase: ${item.name}`;

      const [createdExpense] = await tx
        .insert(expenses)
        .values({
          userId: auth.user.id,
          clientId: `wishlist-purchase-${item.id}`,
          amount: actualAmount.toFixed(2),
          category: item.category,
          description,
          paymentMethod: parsed.paymentMethod,
          occurredAt,
        })
        .returning();

      const [updatedItem] = await tx
        .update(wishlistItems)
        .set({
          status: "Purchased",
          purchasedAmount: actualAmount.toFixed(2),
          purchasedAt: occurredAt,
          purchasedExpenseId: createdExpense.id,
          updatedAt: new Date(),
        })
        .where(and(eq(wishlistItems.id, item.id), eq(wishlistItems.userId, auth.user.id)))
        .returning();

      return { ok: true as const, createdExpense, updatedItem };
    });

    if (!txResult.ok) {
      return jsonError(txResult.error, txResult.status);
    }

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: true });
    const allExpenses = await listActiveExpenses(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);
    const insights = generateSmartInsights(allExpenses, evaluation.metrics);

    return jsonOk({
      item: serializeWishlistRow(txResult.updatedItem),
      expense: serializeExpenseRow(txResult.createdExpense),
      metrics: evaluation.metrics,
      wishlistSummary: evaluation.wishlistSummary,
      newlyTriggered: evaluation.newlyTriggered,
      liveBanner: evaluation.liveBanner,
      alerts,
      insights,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
