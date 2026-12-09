import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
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

export function handleApiError(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return jsonError(first?.message || "Invalid input", 400, err.issues);
  }
  console.error("[API Error]", err);
  return jsonError("Internal server error", 500);
}

export async function requireAuth(): Promise<{ user: AuthUser } | { response: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: jsonError("Unauthorized. Please sign in.", 401) };
  }
  return { user };
}
