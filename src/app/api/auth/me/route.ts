import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/server/api-helpers";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Not authenticated", 401);
    return jsonOk({ user });
  } catch (err) {
    return handleApiError(err);
  }
}
