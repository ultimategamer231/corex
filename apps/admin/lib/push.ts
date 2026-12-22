import { createPrivateKey, createSign } from "node:crypto";
import { z } from "zod";
import { fcmBody, type PushMessage } from "./push-messages";
import type { AdminDb } from "./supabase";

// Sends phone notifications through Firebase Cloud Messaging's HTTP v1 API, signed with
// node:crypto (docs/admin-android-plan.md, 4.3). FCM_SERVICE_ACCOUNT holds the Firebase
// service account's JSON key; without it nothing is sent.

const TIMEOUT_MS = 8_000;
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

const accountSchema = z.object({
  project_id: z.string().regex(/^[a-z0-9-]{4,40}$/),
  client_email: z.email(),
  private_key: z.string().includes("PRIVATE KEY"),
});
export type ServiceAccount = z.infer<typeof accountSchema>;

/** The Firebase key from the environment, or null when it is missing or unreadable. */
export function serviceAccountFrom(value: string | undefined): ServiceAccount | null {
  if (!value?.trim()) return null;
  try {
    const account = accountSchema.parse(JSON.parse(value));
    createPrivateKey(account.private_key);
    return account;
  } catch {
    return null;
  }
}

/** Google's servers, or a fake one on this machine for the end-to-end tests. */
function servers(env: Record<string, string | undefined>) {
  const fake = env.FCM_TEST_SERVER;
  if (fake && /^http:\/\/127\.0\.0\.1:\d+$/.test(fake))
    return { token: `${fake}/token`, fcm: fake };
  return { token: "https://oauth2.googleapis.com/token", fcm: "https://fcm.googleapis.com" };
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed request Google exchanges for a one-hour access token. */
export function signedAssertion(account: ServiceAccount, audience: string, now: number): string {
  const issued = Math.floor(now / 1000);
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope: SCOPE,
    aud: audience,
    iat: issued,
    exp: issued + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(account.private_key, "base64url");
  return `${body}.${signature}`;
}

let cached: { email: string; token: string; until: number } | null = null;

async function accessToken(account: ServiceAccount, url: string, fetcher: typeof fetch) {
  const now = Date.now();
  if (cached?.email === account.client_email && cached.until > now) return cached.token;
  const response = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signedAssertion(account, url, now),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google refused the Firebase key (${response.status})`);
  const answer = z
    .object({ access_token: z.string().min(1), expires_in: z.number() })
    .parse(await response.json());
  cached = {
    email: account.client_email,
    token: answer.access_token,
    until: now + Math.max(0, answer.expires_in - 300) * 1000,
  };
  return cached.token;
}

/** For tests: forget the access token. */
export function forgetAccessToken(): void {
  cached = null;
}

export type PushOutcome = {
  /** "off": no usable Firebase key. "repeat": already sent. "failed": nothing got out. */
  status: "sent" | "off" | "repeat" | "failed";
  sent: number;
  failed: number;
  /** Phones whose app was uninstalled; their push token was deleted. */
  gone: number;
};

const nothing = (status: PushOutcome["status"]): PushOutcome => ({
  status,
  sent: 0,
  failed: 0,
  gone: 0,
});

/** True when Firebase says this token's app is gone for good. */
async function isGone(response: Response): Promise<boolean> {
  if (response.status !== 404) return false;
  const body = (await response.json().catch(() => null)) as {
    error?: { details?: { errorCode?: string }[] };
  } | null;
  return body?.error?.details?.some((d) => d.errorCode === "UNREGISTERED") ?? false;
}

/**
 * Sends `message` to every phone that should get it (notification_targets). Never throws:
 * a notification must not break the payment, lead or check that caused it. With `once`,
 * a second call with the same key on the same day sends nothing.
 */
export async function sendPush(
  service: AdminDb,
  message: PushMessage,
  options: {
    except?: string;
    only?: string;
    once?: string;
    env?: Record<string, string | undefined>;
    fetcher?: typeof fetch;
  } = {},
): Promise<PushOutcome> {
  const env = options.env ?? process.env;
  const fetcher = options.fetcher ?? fetch;
  try {
    const account = serviceAccountFrom(env.FCM_SERVICE_ACCOUNT);
    if (!account) return nothing("off");
    const targets = await service.rpc("notification_targets", {
      p_kind: message.kind,
      p_except: options.except,
      p_only: options.only,
    });
    if (targets.error) return nothing("failed");
    if (targets.data.length === 0) return nothing("sent");
    if (options.once) {
      const first = await service.rpc("hit_rate_limit", {
        p_key: `push:${options.once}`,
        p_limit: 1,
        p_window_seconds: 86_400,
      });
      if (first.error) return nothing("failed");
      if (first.data !== true) return nothing("repeat");
    }
    const { token: tokenUrl, fcm } = servers(env);
    const access = await accessToken(account, tokenUrl, fetcher);
    const results = await Promise.all(
      targets.data.map(async ({ device_id: id, push_token: token }) => {
        try {
          const response = await fetcher(`${fcm}/v1/projects/${account.project_id}/messages:send`, {
            method: "POST",
            headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
            body: JSON.stringify(fcmBody(message, token)),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          if (response.ok) return "sent";
          if (response.status === 401) forgetAccessToken();
          if (!(await isGone(response))) return "failed";
          // Only this token: the phone may have sent a new one meanwhile.
          await service
            .from("admin_devices")
            .update({ push_token: null })
            .eq("id", id)
            .eq("push_token", token);
          return "gone";
        } catch {
          return "failed";
        }
      }),
    );
    const count = (what: string) => results.filter((r) => r === what).length;
    const outcome = { sent: count("sent"), failed: count("failed"), gone: count("gone") };
    return { status: outcome.sent === 0 && outcome.failed > 0 ? "failed" : "sent", ...outcome };
  } catch {
    return nothing("failed");
  }
}
