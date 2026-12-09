import { eq } from "drizzle-orm";
import { db } from "@/db";
import { budgetConfigs } from "@/db/schema";
import { roundINR } from "@/lib/finance/format";
import { generateSmartInsights } from "@/lib/finance/insights";
import { budgetConfigUpdateSchema } from "@/lib/finance/validation";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import {
  evaluateAndPersistAllAlerts,
  getOrCreateBudgetConfig,
  listActiveExpenses,
  listAlertLogs,
} from "@/lib/server/finance-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const config = await getOrCreateBudgetConfig(auth.user.id);
    return jsonOk({ config });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const parsed = budgetConfigUpdateSchema.parse(body);

    const sanitizedCatBudgets: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.categoryBudgets)) {
      if (v > 0) sanitizedCatBudgets[k] = roundINR(v);
    }

    await getOrCreateBudgetConfig(auth.user.id);

    await db
      .update(budgetConfigs)
      .set({
        dailyLimit: roundINR(parsed.dailyLimit).toFixed(2),
        weeklyLimit: roundINR(parsed.weeklyLimit).toFixed(2),
        monthlyLimit: roundINR(parsed.monthlyLimit).toFixed(2),
        rolloverEnabled: parsed.rolloverEnabled,
        timezone: parsed.timezone,
        categoryBudgets: sanitizedCatBudgets,
        alertRules: parsed.alertRules,
        updatedAt: new Date(),
      })
      .where(eq(budgetConfigs.userId, auth.user.id));

    const config = await getOrCreateBudgetConfig(auth.user.id);
    const evaluation = await evaluateAndPersistAllAlerts(auth.user, { sendPush: false });
    const allExpenses = await listActiveExpenses(auth.user.id);
    const alerts = await listAlertLogs(auth.user.id);
    const insights = generateSmartInsights(allExpenses, evaluation.metrics);

    return jsonOk({
      config,
      metrics: evaluation.metrics,
      liveBanner: evaluation.liveBanner,
      alerts,
      insights,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
