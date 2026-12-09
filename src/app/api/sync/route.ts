import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { syncBatchSchema } from "@/lib/finance/validation";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import { evaluateAndPersistAllAlerts, getBootstrapPayload } from "@/lib/server/finance-service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const { operations } = syncBatchSchema.parse(body);

    const sortedOps = [...operations].sort((a, b) => a.createdAtMs - b.createdAtMs);
    const acknowledgedOpIds: string[] = [];
    const clientToServerId: Record<string, string> = {};

    await db.transaction(async (tx) => {
      for (const op of sortedOps) {
        if (op.type === "CREATE") {
          const amount = roundINR(op.payload.amount);
          const existing = await tx
            .select({ id: expenses.id })
            .from(expenses)
            .where(and(eq(expenses.userId, auth.user.id), eq(expenses.clientId, op.clientId)))
            .limit(1);

          if (existing.length > 0) {
            clientToServerId[op.clientId] = existing[0].id;
            acknowledgedOpIds.push(op.opId);
            continue;
          }

          const [inserted] = await tx
            .insert(expenses)
            .values({
              ...(op.payload.id && UUID_RE.test(op.payload.id) ? { id: op.payload.id } : {}),
              userId: auth.user.id,
              clientId: op.clientId,
              amount: amount.toFixed(2),
              category: op.payload.category,
              description: op.payload.description || "",
              paymentMethod: op.payload.paymentMethod || "UPI",
              occurredAt: new Date(op.payload.occurredAt),
            })
            .onConflictDoNothing()
            .returning({ id: expenses.id });

          if (inserted) {
            clientToServerId[op.clientId] = inserted.id;
          }
          acknowledgedOpIds.push(op.opId);
        } else if (op.type === "UPDATE") {
          const targetId = clientToServerId[op.expenseId] || op.expenseId;
          const whereClause = UUID_RE.test(targetId)
            ? and(eq(expenses.userId, auth.user.id), or(eq(expenses.id, targetId), eq(expenses.clientId, targetId)))
            : and(eq(expenses.userId, auth.user.id), eq(expenses.clientId, targetId));

          const updates: Partial<typeof expenses.$inferInsert> = {
            updatedAt: new Date(),
          };
          if (op.payload.amount !== undefined) updates.amount = roundINR(op.payload.amount).toFixed(2);
          if (op.payload.category !== undefined) updates.category = op.payload.category;
          if (op.payload.description !== undefined) updates.description = op.payload.description;
          if (op.payload.paymentMethod !== undefined) updates.paymentMethod = op.payload.paymentMethod;
          if (op.payload.occurredAt !== undefined) updates.occurredAt = new Date(op.payload.occurredAt);

          await tx.update(expenses).set(updates).where(whereClause);
          acknowledgedOpIds.push(op.opId);
        } else if (op.type === "DELETE") {
          const targetId = clientToServerId[op.expenseId] || op.expenseId;
          const whereClause = UUID_RE.test(targetId)
            ? and(eq(expenses.userId, auth.user.id), or(eq(expenses.id, targetId), eq(expenses.clientId, targetId)))
            : and(eq(expenses.userId, auth.user.id), eq(expenses.clientId, targetId));

          const now = new Date();
          await tx
            .update(expenses)
            .set({ deletedAt: now, updatedAt: now })
            .where(whereClause);
          acknowledgedOpIds.push(op.opId);
        }
      }
    });

    const evalRes = await evaluateAndPersistAllAlerts(auth.user, { sendPush: sortedOps.length > 0 });
    const bootstrap = await getBootstrapPayload(auth.user);

    return jsonOk({
      acknowledgedOpIds,
      clientToServerId,
      newlyTriggered: evalRes.newlyTriggered,
      bootstrap,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
