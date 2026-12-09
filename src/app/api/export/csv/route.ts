import { NextResponse } from "next/server";
import { buildTransactionsCsv } from "@/lib/finance/analytics";
import { getLocalDateKey } from "@/lib/finance/timezone";
import { handleApiError, requireAuth } from "@/lib/server/api-helpers";
import { getOrCreateBudgetConfig, listActiveExpenses } from "@/lib/server/finance-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const [config, expensesList] = await Promise.all([
      getOrCreateBudgetConfig(auth.user.id),
      listActiveExpenses(auth.user.id),
    ]);

    const csv = buildTransactionsCsv(expensesList, config.timezone);
    const dateStamp = getLocalDateKey(new Date(), config.timezone);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smartspend-expenses-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
