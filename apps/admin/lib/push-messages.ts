import type { NotificationKind } from "./app-device";

// What phone notifications say (docs/admin-android-plan.md, Section 4). They pass through
// Google, so no client names, amounts or phone numbers (decision A4): the builders below
// accept only what may be shown, and the details load in the admin after unlocking.

export type PushKind = NotificationKind | "test";

export type PushMessage = {
  kind: PushKind;
  title: string;
  body: string;
  /** Admin page opened by a tap; the app refuses anything outside the admin. */
  path: string;
  /** A newer message with the same tag replaces the older one on the phone. */
  tag: string;
  /** Not delivered after this long, for example to a phone that was off. */
  ttlSeconds: number;
  priority: "HIGH" | "NORMAL";
};

const HOUR = 3600;
const DAY = 24 * HOUR;

export function newLeadMessage(leadId: string): PushMessage {
  return {
    kind: "new_leads",
    title: "New website lead",
    body: "Tap to open the lead.",
    path: `/leads/${leadId}`,
    tag: `lead-${leadId}`,
    ttlSeconds: 7 * DAY,
    priority: "HIGH",
  };
}

/** `recordedBy` is a team member's name, never a client's. */
export function paymentMessage(
  invoiceId: string,
  paymentId: string,
  recordedBy: string,
): PushMessage {
  return {
    kind: "payments",
    title: "Payment recorded",
    body: `${recordedBy} recorded a payment. Tap to see it.`,
    path: `/invoices/${invoiceId}`,
    tag: `payment-${paymentId}`,
    ttlSeconds: 7 * DAY,
    priority: "HIGH",
  };
}

export function systemsMessage(down: number, up: number): PushMessage {
  const title =
    down > 0
      ? down === 1
        ? "A system is down"
        : `${down} systems are down`
      : up === 1
        ? "A system is back up"
        : `${up} systems are back up`;
  return {
    kind: "systems",
    title,
    body: "Tap to see which in System status.",
    path: "/status",
    tag: "systems",
    // An old alert would mislead: the state has probably changed since.
    ttlSeconds: HOUR,
    priority: "HIGH",
  };
}

/** The day before and the last day: time to check whether the money came in (END-04). */
export function closingMessage(systems: number): PushMessage {
  return {
    // On by default, unlike the daily summary: it is about a payment.
    kind: "payments",
    title: systems === 1 ? "A client closes soon" : `${systems} clients close soon`,
    body: "Today or tomorrow is their last day, and it is not paid. Check for the money.",
    path: "/#attention-h",
    tag: "closing",
    ttlSeconds: 12 * HOUR,
    priority: "HIGH",
  };
}

export function dailyMessage(items: number): PushMessage {
  return {
    kind: "daily_summary",
    title: "Today in Corex Admin",
    body: items === 1 ? "1 item needs your attention." : `${items} items need your attention.`,
    path: "/#attention-h",
    tag: "daily",
    ttlSeconds: 12 * HOUR,
    priority: "NORMAL",
  };
}

export function testMessage(): PushMessage {
  return {
    kind: "test",
    title: "Notifications work",
    body: "This phone receives Corex Admin notifications.",
    path: "/settings/phones",
    tag: "test",
    ttlSeconds: HOUR,
    priority: "HIGH",
  };
}

/** Android channel of each kind (apps/admin-android Notifications.kt); "general" for tests. */
export function channelOf(kind: PushKind): string {
  return kind === "test" ? "general" : kind;
}

/** Body of Firebase's `messages:send` (HTTP v1). */
export function fcmBody(message: PushMessage, token: string) {
  return {
    message: {
      token,
      notification: { title: message.title, body: message.body },
      data: { path: message.path },
      android: {
        priority: message.priority,
        ttl: `${message.ttlSeconds}s`,
        notification: {
          channel_id: channelOf(message.kind),
          tag: message.tag,
          // A locked phone set to hide sensitive content shows only "Corex Admin".
          visibility: "PRIVATE",
        },
      },
    },
  };
}
