import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { expenseCreateSchema } from "@/lib/finance/validation";
import { generateSmartInsights } from "@/lib/finance/insights";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  listActiveExpenses,
  listAlertLogs,
  serializeExpenseRow,
} from "@/lib/server/finance-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const list = await listActiveExpenses(auth.user.id);
    return jsonOk({ expenses: list });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const parsed = expenseCreateSchema.parse(body);
    const amount = roundINR(parsed.amount);
    const occurredAt = new Date(parsed.occurredAt);
    const clientId = parsed.clientId || null;

    let insertedRow: typeof expenses.$inferSelect | undefined;

    if (clientId) {
      const existing = await db
        .select()
        .from(expenses)
        .where(and(eq(expenses.userId, auth.user.id), eq(expenses.clientId, clientId)))
        .limit(1);
      if (existing.length > 0) {
        insertedRow = existing[0];
      }
    }

    if (!insertedRow) {
      const [created] = await db
        .insert(expenses)
        .values({
          ...(parsed.id ? { id: parsed.id } : {}),
          userId: auth.user.id,
          clientId,
          amount: amount.toFixed(2),
          category: parsed.category,
          description: parsed.description,
          paymentMethod: parsed.paymentMethod,
          occurredAt,
        })
        .onConflictDoNothing()
        .returning();

      if (created) {
        insertedRow = created;
      } else if (clientId) {
        const existing = await db
          .select()
          .from(expenses)
          .where(and(eq(expenses.userId, auth.user.id), eq(expenses.clientId, clientId), isNull(expenses.deletedAt)))
          .limit(1);
        insertedRow = existing[0];
      }
    }

    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: true });
    const allExpenses = await listActiveExpenses(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);
    const insights = generateSmartInsights(allExpenses, evaluation.metrics);

    return jsonOk(
      {
        expense: insertedRow ? serializeExpenseRow(insertedRow) : null,
        metrics: evaluation.metrics,
        newlyTriggered: evaluation.newlyTriggered,
        liveBanner: evaluation.liveBanner,
        alerts,
        insights,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
