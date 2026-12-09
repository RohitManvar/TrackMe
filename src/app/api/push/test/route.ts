import { handleApiError, jsonOk, requireAuth } from "@/lib/server/api-helpers";
import { sendWebPushToUser } from "@/lib/push/webpush";

export async function POST() {
  try {
    const auth = await requireAuth();
    if ("response" in auth) return auth.response;

    const result = await sendWebPushToUser(auth.user.id, {
      title: "SmartSpend Test Alert",
      body: "Push notifications are active for your daily ₹200 budget tracker.",
      url: "/settings",
      tag: "smartspend-test",
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
