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

function extractErrorDetails(err: unknown): { codes: Set<string>; message: string } {
  const codes = new Set<string>();
  const messages: string[] = [];
  let cur: unknown = err;
  for (let depth = 0; depth < 6 && cur && typeof cur === "object"; depth++) {
    const obj = cur as { code?: unknown; message?: unknown; cause?: unknown; errors?: unknown[] };
    if (typeof obj.code === "string" && obj.code) codes.add(obj.code);
    if (typeof obj.message === "string" && obj.message) messages.push(obj.message);
    if (Array.isArray(obj.errors)) {
      for (const inner of obj.errors) {
        if (inner && typeof inner === "object") {
          const innerObj = inner as { code?: unknown; message?: unknown };
          if (typeof innerObj.code === "string" && innerObj.code) codes.add(innerObj.code);
          if (typeof innerObj.message === "string" && innerObj.message) messages.push(innerObj.message);
        }
      }
    }
    cur = obj.cause;
  }
  return { codes, message: messages.join(" | ") };
}

function sanitizeMessage(msg: string): string {
  return msg
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db-url]")
    .replace(/password=[^\s&'"]+/gi, "password=[redacted]")
    .slice(0, 220);
}

export function handleApiError(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return jsonError(first?.message || "Invalid input", 400, err.issues);
  }
  if (err instanceof SyntaxError) {
    return jsonError("Invalid JSON request body.", 400);
  }
  if (err instanceof DatabaseConfigurationError) {
    return jsonError(err.message, 503);
  }

  const { codes, message } = extractErrorDetails(err);
  console.error("[API Error]", err);

  if (
    codes.has("ECONNREFUSED") ||
    codes.has("ENOTFOUND") ||
    codes.has("ETIMEDOUT") ||
    codes.has("EAI_AGAIN") ||
    codes.has("08001") ||
    codes.has("08006") ||
    codes.has("57P01") ||
    codes.has("57P03") ||
    message.includes("ECONNREFUSED") ||
    message.includes("Connection terminated")
  ) {
    return jsonError(
      "Cannot connect to PostgreSQL. Start the database (run `npm run dev` locally or `docker compose up -d`) and verify DATABASE_URL.",
      503
    );
  }

  if (codes.has("28P01") || codes.has("28000")) {
    return jsonError("PostgreSQL authentication failed. Check DATABASE_URL credentials.", 503);
  }

  if (codes.has("3D000")) {
    return jsonError("PostgreSQL database does not exist. Create the database or check DATABASE_URL.", 503);
  }

  if (codes.has("42501")) {
    return jsonError("PostgreSQL permission denied for schema or table. Check database user privileges.", 503);
  }

  if (
    codes.has("SELF_SIGNED_CERT_IN_CHAIN") ||
    codes.has("DEPTH_ZERO_SELF_SIGNED_CERT") ||
    codes.has("UNABLE_TO_VERIFY_LEAF_SIGNATURE") ||
    codes.has("ERR_TLS_CERT_ALTNAME_INVALID") ||
    codes.has("CERT_HAS_EXPIRED")
  ) {
    return jsonError("PostgreSQL SSL/TLS certificate verification failed. Check DATABASE_URL sslmode settings.", 503);
  }

  if (codes.has("23505")) {
    return jsonError("An account or record with this identifier already exists.", 409);
  }

  const codeLabel = Array.from(codes)[0] || "UNKNOWN";
  const safe = sanitizeMessage(message);
  return jsonError(
    safe ? `Server error (${codeLabel}): ${safe}` : `Server error (${codeLabel})`,
    500
  );
}

export async function requireAuth(): Promise<{ user: AuthUser } | { response: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: jsonError("Unauthorized. Please sign in.", 401) };
  }
  return { user };
}
