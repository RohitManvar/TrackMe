import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { budgetConfigs, expenses } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { backupImportSchema } from "@/lib/finance/validation";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  getBootstrapPayload,
  getOrCreateBudgetConfig,
  listActiveExpenses,
  listActiveWishlist,
} from "@/lib/server/finance-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const [config, expensesList, wishlist] = await Promise.all([
      getOrCreateBudgetConfig(auth.user.id),
      listActiveExpenses(auth.user.id),
      listActiveWishlist(auth.user.id),
    ]);

    const backup = {
      app: "SmartSpend",
      version: 2,
      exportedAt: new Date().toISOString(),
      budgetConfig: config,
      expenses: expensesList,
      wishlist,
    };

    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="smartspend-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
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
    const parsed = backupImportSchema.parse(body);

    await db.transaction(async (tx) => {
      if (parsed.budgetConfig) {
        await getOrCreateBudgetConfig(auth.user.id);
        await tx
          .update(budgetConfigs)
          .set({
            dailyLimit: roundINR(parsed.budgetConfig.dailyLimit).toFixed(2),
            weeklyLimit: roundINR(parsed.budgetConfig.weeklyLimit).toFixed(2),
            monthlyLimit: roundINR(parsed.budgetConfig.monthlyLimit).toFixed(2),
            rolloverEnabled: parsed.budgetConfig.rolloverEnabled,
            timezone: parsed.budgetConfig.timezone,
            categoryBudgets: parsed.budgetConfig.categoryBudgets,
            alertRules: parsed.budgetConfig.alertRules,
            updatedAt: new Date(),
          })
          .where(eq(budgetConfigs.userId, auth.user.id));
      }

      for (const exp of parsed.expenses) {
        const clientId = exp.clientId || `backup-${exp.id || `${exp.occurredAt}-${exp.amount}-${exp.category}`}`;
        await tx
          .insert(expenses)
          .values({
            userId: auth.user.id,
            clientId,
            amount: roundINR(exp.amount).toFixed(2),
            category: exp.category,
            description: exp.description || "",
            paymentMethod: exp.paymentMethod || "UPI",
            occurredAt: new Date(exp.occurredAt),
          })
          .onConflictDoNothing();
      }
    });

    const bootstrap = await getBootstrapPayload(auth.user);
    return jsonOk({ importedCount: parsed.expenses.length, bootstrap });
  } catch (err) {
    return handleApiError(err);
  }
}
