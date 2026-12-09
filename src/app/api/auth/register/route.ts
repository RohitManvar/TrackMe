import { eq } from "drizzle-orm";
import { db, ensureDatabaseSchema } from "@/db";
import { budgetConfigs, users } from "@/db/schema";
import { createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import {
  DEFAULT_ALERT_RULES,
  DEFAULT_DAILY_LIMIT,
  DEFAULT_MONTHLY_LIMIT,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEKLY_LIMIT,
} from "@/lib/finance/constants";
import { registerSchema } from "@/lib/finance/validation";
import { handleApiError, jsonError, jsonOk } from "@/lib/server/api-helpers";
import { getBootstrapPayload } from "@/lib/server/finance-service";

export async function POST(req: Request) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const parsed = registerSchema.parse(body);

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    if (existing.length > 0) {
      return jsonError("An account with this email already exists. Please sign in.", 409);
    }

    const passwordHash = await hashPassword(parsed.password);
    const createdUser = await db.transaction(async (tx) => {
      const [insertedUser] = await tx
        .insert(users)
        .values({
          name: parsed.name,
          email: parsed.email,
          passwordHash,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          createdAt: users.createdAt,
        });

      await tx.insert(budgetConfigs).values({
        userId: insertedUser.id,
        dailyLimit: DEFAULT_DAILY_LIMIT.toFixed(2),
        weeklyLimit: DEFAULT_WEEKLY_LIMIT.toFixed(2),
        monthlyLimit: DEFAULT_MONTHLY_LIMIT.toFixed(2),
        rolloverEnabled: false,
        timezone: DEFAULT_TIMEZONE,
        categoryBudgets: {},
        alertRules: DEFAULT_ALERT_RULES,
      });

      return insertedUser;
    });

    await createSession(createdUser.id);

    const authUser = {
      id: createdUser.id,
      email: createdUser.email,
      name: createdUser.name,
      createdAt: createdUser.createdAt.toISOString(),
    };
    const bootstrap = await getBootstrapPayload(authUser);
    return jsonOk(bootstrap, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
