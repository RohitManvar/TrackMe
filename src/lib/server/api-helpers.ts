import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DatabaseConfigurationError } from "@/db";
import { getCurrentUser, type AuthUser } from "@/lib/auth/session";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    details !== undefined ? { error: message, details } : { error: message },
    { status }
  );
}

function extractErrorCodes(err: unknown): { codes: Set<string>; message: string } {
  const codes = new Set<string>();
  const messages: string[] = [];
  let cur: unknown = err;
  for (let depth = 0; depth < 6 && cur && typeof cur === "object"; depth++) {
    const obj = cur as { code?: unknown; message?: unknown; cause?: unknown; errors?: unknown[] };
    if (typeof obj.code === "string") codes.add(obj.code);
    if (typeof obj.message === "string") messages.push(obj.message);
    if (Array.isArray(obj.errors)) {
      for (const inner of obj.errors) {
        if (inner && typeof inner === "object" && typeof (inner as { code?: unknown }).code === "string") {
          codes.add((inner as { code: string }).code);
        }
      }
    }
    cur = obj.cause;
  }
  return { codes, message: messages.join(" | ") };
}

export function handleApiError(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return jsonError(first?.message || "Invalid input", 400, err.issues);
  }
  if (err instanceof DatabaseConfigurationError) {
    return jsonError(err.message, 503);
  }

  const { codes, message } = extractErrorCodes(err);
  console.error("[API Error]", err);

  if (
    codes.has("ECONNREFUSED") ||
    codes.has("ENOTFOUND") ||
    codes.has("ETIMEDOUT") ||
    codes.has("EAI_AGAIN") ||
    message.includes("ECONNREFUSED")
  ) {
    return jsonError(
      "Cannot connect to PostgreSQL. Start the database (run `npm run dev` which auto-starts local Postgres, or `npm run db:local` / `docker compose up -d`) and verify DATABASE_URL.",
      503
    );
  }

  if (codes.has("28P01") || codes.has("28000")) {
    return jsonError("PostgreSQL authentication failed. Check DATABASE_URL credentials.", 503);
  }

  if (codes.has("3D000")) {
    return jsonError("PostgreSQL database does not exist. Create the database or check DATABASE_URL.", 503);
  }

  if (codes.has("SELF_SIGNED_CERT_IN_CHAIN") || codes.has("DEPTH_ZERO_SELF_SIGNED_CERT")) {
    return jsonError("PostgreSQL SSL handshake failed. Check DATABASE_URL sslmode configuration.", 503);
  }

  if (codes.has("23505")) {
    return jsonError("An account or record with this identifier already exists.", 409);
  }

  return jsonError("Internal server error", 500);
}

export async function requireAuth(): Promise<{ user: AuthUser } | { response: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: jsonError("Unauthorized. Please sign in.", 401) };
  }
  return { user };
}
