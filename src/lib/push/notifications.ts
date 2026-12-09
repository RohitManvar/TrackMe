"use client";

export type NotificationStatusState =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export function getBrowserNotificationStatus(): NotificationStatusState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission as NotificationStatusState;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return reg;
  } catch (err) {
    console.warn("[SW] Registration failed:", err);
    return null;
  }
}

export async function requestBackgroundSync(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if ("sync" in reg) {
      await (reg as ServiceWorkerRegistration & { sync: { register: (tag: string) => Promise<void> } }).sync.register(
        "smartspend-sync"
      );
      return true;
    }
  } catch {
    // Background Sync API not supported on all browsers (e.g. Safari/Firefox) — online listener handles fallback
  }
  return false;
}

export async function showLocalBrowserNotification(payload: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(payload.title, {
          body: payload.body,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-72.png",
          tag: payload.tag || "smartspend-alert",
          data: { url: payload.url || "/" },
        });
        return true;
      }
    }
    new Notification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      tag: payload.tag || "smartspend-alert",
    });
    return true;
  } catch (err) {
    console.warn("[Notification] Could not display notification:", err);
    return false;
  }
}

export async function enableNotificationsAndPush(): Promise<{
  permission: NotificationStatusState;
  pushSubscribed: boolean;
  reason?: string;
}> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return {
      permission: "unsupported",
      pushSubscribed: false,
      reason: "This browser does not support Web Notifications.",
    };
  }

  let permission = Notification.permission as NotificationStatusState;
  if (permission === "default") {
    permission = (await Notification.requestPermission()) as NotificationStatusState;
  }

  if (permission !== "granted") {
    return {
      permission,
      pushSubscribed: false,
      reason:
        permission === "denied"
          ? "Notifications are blocked in browser or OS settings. Allow them in site permissions to receive alerts."
          : "Notification permission was dismissed.",
    };
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return {
      permission,
      pushSubscribed: false,
      reason: "In-app and foreground notifications enabled, but PushManager is unavailable in this browser.",
    };
  }

  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    const keyRes = await fetch("/api/push/vapid-public-key");
    const { publicKey } = (await keyRes.json()) as { publicKey?: string };

    if (!publicKey) {
      return {
        permission,
        pushSubscribed: false,
        reason: "Browser notifications enabled, but server VAPID keys are not configured.",
      };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const subJson = sub.toJSON();
    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        keys: {
          p256dh: subJson.keys?.p256dh,
          auth: subJson.keys?.auth,
        },
      }),
    });

    if (!saveRes.ok) {
      return {
        permission,
        pushSubscribed: false,
        reason: "Permission granted, but failed to save push subscription to server.",
      };
    }

    return { permission, pushSubscribed: true };
  } catch (err) {
    return {
      permission,
      pushSubscribed: false,
      reason: err instanceof Error ? err.message : "Could not complete Web Push subscription.",
    };
  }
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return null;
  }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function disableWebPush(): Promise<void> {
  const sub = await getActivePushSubscription();
  if (sub) {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => null);
    await sub.unsubscribe().catch(() => null);
  }
}
