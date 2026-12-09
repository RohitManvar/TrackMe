import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { pushSubscribeSchema } from "@/lib/finance/validation";
import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";

export async function POST(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json();
    const parsed = pushSubscribeSchema.parse(body);
    const hdrs = await headers();
    const ua = (hdrs.get("user-agent") || "").slice(0, 250);

    await db
      .insert(pushSubscriptions)
      .values({
        userId: auth.user.id,
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        userAgent: ua,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: auth.user.id,
          p256dh: parsed.keys.p256dh,
          auth: parsed.keys.auth,
          userAgent: ua,
        },
      });

    return jsonOk({ subscribed: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const body = await req.json().catch(() => ({}));
    const schema = z.object({ endpoint: z.string().url().optional() });
    const parsed = schema.parse(body);

    if (parsed.endpoint) {
      await db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.userId, auth.user.id), eq(pushSubscriptions.endpoint, parsed.endpoint)));
    } else {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, auth.user.id));
    }

    return jsonOk({ subscribed: false });
  } catch (err) {
    return handleApiError(err);
  }
}
