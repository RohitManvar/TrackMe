import { computeAnalytics } from "@/lib/finance/analytics";
import { generateSmartInsights } from "@/lib/finance/insights";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import { getOrCreateBudgetConfig, listActiveExpenses } from "@/lib/server/finance-service";

export async function GET(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const url = new URL(req.url);
    const monthKeyParam = url.searchParams.get("monthKey") || undefined;
    const daysParam = Number(url.searchParams.get("daysWindow") || "14");
    const daysWindow = daysParam === 30 || daysParam === 7 ? daysParam : 14;

    const [config, expensesList] = await Promise.all([
      getOrCreateBudgetConfig(auth.user.id),
      listActiveExpenses(auth.user.id),
    ]);

    const analytics = computeAnalytics(expensesList, config, {
      userCreatedAt: auth.user.createdAt,
      monthKey: monthKeyParam && /^\d{4}-\d{2}$/.test(monthKeyParam) ? monthKeyParam : undefined,
      daysWindow,
    });
    const insights = generateSmartInsights(expensesList, analytics.metrics);

    return jsonOk({ analytics, insights });
  } catch (err) {
    return handleApiError(err);
  }
}
