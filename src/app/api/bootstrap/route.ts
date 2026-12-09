import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import { getBootstrapPayload } from "@/lib/server/finance-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const payload = await getBootstrapPayload(auth.user);
    return jsonOk(payload);
  } catch (err) {
    return handleApiError(err);
  }
}
