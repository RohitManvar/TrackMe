import { eq } from "drizzle-orm";
import { db, ensureDatabaseSchema } from "@/db";
import { users } from "@/db/schema";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { loginSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk } from "@/lib/server/api-helpers";
import { getBootstrapPayload } from "@/lib/server/finance-service";

export async function POST(req: Request) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    if (!rows.length) {
      return jsonError("Invalid email or password", 401);
    }

    const user = rows[0];
    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      return jsonError("Invalid email or password", 401);
    }

    await createSession(user.id);
    const authUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt.toISOString(),
    };
    const bootstrap = await getBootstrapPayload(authUser);
    return jsonOk(bootstrap, 200);
  } catch (err) {
    return handleApiError(err);
  }
}
