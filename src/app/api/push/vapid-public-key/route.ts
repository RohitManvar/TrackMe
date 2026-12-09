import { getPublicVapidKey } from "@/lib/push/webpush";
import { jsonOk } from "@/lib/server/api-helpers";

export async function GET() {
  return jsonOk({ publicKey: getPublicVapidKey() });
}
