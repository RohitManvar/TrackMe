import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { generateSmartInsights } from "@/lib/finance/insights";
import { expenseUpdateSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  listActiveExpenses,
  listAlertLogs,
  serializeExpenseRow,
} from "@/lib/server/finance-service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildOwnershipWhere(userId: string, idOrClientId: string) {
  const idMatch = UUID_RE.test(idOrClientId)
    ? or(eq(expenses.id, idOrClientId), eq(expenses.clientId, idOrClientId))
    : eq(expenses.clientId, idOrClientId);
  return and(eq(expenses.userId, userId), idMatch, isNull(expenses.deletedAt));
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = expenseUpdateSchema.parse(body);

    const updates: Partial<typeof expenses.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.amount !== undefined) updates.amount = roundINR(parsed.amount).toFixed(2);
    if (parsed.category !== undefined) updates.category = parsed.category;
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.paymentMethod !== undefined) updates.paymentMethod = parsed.paymentMethod;
    if (parsed.occurredAt !== undefined) updates.occurredAt = new Date(parsed.occurredAt);

    const updated = await db
      .update(expenses)
      .set(updates)
      .where(buildOwnershipWhere(auth.user.id, id))
      .returning();

    if (!updated.length) {
      return jsonError("Transaction not found", 404);
    }

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: true });
    const allExpenses = await listActiveExpenses(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);
    const insights = generateSmartInsights(allExpenses, evaluation.metrics);

    return jsonOk({
      expense: serializeExpenseRow(updated[0]),
      metrics: evaluation.metrics,
      newlyTriggered: evaluation.newlyTriggered,
      liveBanner: evaluation.liveBanner,
      alerts,
      insights,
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
      .update(expenses)
      .set({ deletedAt: now, updatedAt: now })
      .where(buildOwnershipWhere(auth.user.id, id))
      .returning();

    if (!deleted.length) {
      return jsonError("Transaction not found", 404);
    }

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: false });
    const allExpenses = await listActiveExpenses(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);
    const insights = generateSmartInsights(allExpenses, evaluation.metrics);

    return jsonOk({
      deletedId: deleted[0].id,
      metrics: evaluation.metrics,
      liveBanner: evaluation.liveBanner,
      alerts,
      insights,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
