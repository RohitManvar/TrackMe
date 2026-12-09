import { revokeCurrentSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/server/api-helpers";

export async function POST() {
  try {
    await revokeCurrentSession();
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
