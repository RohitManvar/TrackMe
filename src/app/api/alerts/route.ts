import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { alertLogs } from "@/db/schema";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import { listAlertLogs } from "@/lib/server/finance-service";

const dismissSchema = z.object({
  alertId: z.string().uuid().optional(),
  dismissAll: z.boolean().optional(),
});

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const alerts = await listAlertLogs(auth.user.id);
    return jsonOk({ alerts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const parsed = dismissSchema.parse(body);
    const now = new Date();

    if (parsed.dismissAll) {
      await db
        .update(alertLogs)
        .set({ dismissedAt: now })
        .where(and(eq(alertLogs.userId, auth.user.id), isNull(alertLogs.dismissedAt)));
    } else if (parsed.alertId) {
      await db
        .update(alertLogs)
        .set({ dismissedAt: now })
        .where(and(eq(alertLogs.userId, auth.user.id), eq(alertLogs.id, parsed.alertId)));
    }

    const alerts = await listAlertLogs(auth.user.id);
    return jsonOk({ alerts });
  } catch (err) {
    return handleApiError(err);
  }
}
