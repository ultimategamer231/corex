// Text messages through the client's own SMS account. Corex sets the keys as environment
// variables of the deployment (README.md); they are never typed into the app or stored in
// the database. Without them, or with one missing, SMS is off and WhatsApp still works.

export type SmsResult = "sent" | "failed";
export type SmsSender = {
  /** The app's own address, for the link that stops messages. */
  address: string;
  send: (to: string, text: string) => Promise<SmsResult>;
};

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const TIMEOUT_MS = 10_000;

/** The configured sender, or null. The public demos never send anything. */
export function smsSender(env: Env = process.env, request: Fetch = fetch): SmsSender | null {
  const read = (name: string) => env[name]?.trim() ?? "";
  if (read("DEMO_MODE") === "true") return null;
  const address = httpsUrl(read("APP_URL"))?.origin;
  if (!address) return null;
  const build = read("SMS_PROVIDER") === "twilio" ? twilio(read) : other(read);
  if (!build) return null;
  return {
    address,
    async send(to, text) {
      const { url, headers, body } = build(to, text);
      try {
        const response = await request(url, {
          method: "POST",
          headers,
          body,
          // The keys go to the address Corex set and nowhere else.
          redirect: "error",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        return response.ok ? "sent" : "failed";
      } catch (error) {
        // No answer in time: it may have gone out, so it is not sent a second time.
        return (error as { name?: unknown } | null)?.name === "TimeoutError" ? "sent" : "failed";
      }
    },
  };
}

type Read = (name: string) => string;
type Request = (
  to: string,
  text: string,
) => { url: string; headers: Record<string, string>; body: string };

/** https://www.twilio.com/docs/messaging/api/message-resource */
function twilio(read: Read): Request | null {
  const account = read("TWILIO_ACCOUNT_SID");
  const token = read("TWILIO_AUTH_TOKEN");
  const from = read("SMS_FROM");
  if (!/^AC[0-9a-f]{32}$/i.test(account) || !token || !from) return null;
  return (to, text) => ({
    url: `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`,
    headers: {
      authorization: `Basic ${Buffer.from(`${account}:${token}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      To: to,
      [from.startsWith("MG") ? "MessagingServiceSid" : "From"]: from,
      Body: text,
    }).toString(),
  });
}

/**
 * Any provider that takes a JSON request: SMS_BODY is that request with {to}, {text} and
 * {from} in it. Values are put into the parsed JSON, so no name or text can change it.
 */
function other(read: Read): Request | null {
  if (read("SMS_PROVIDER") !== "http") return null;
  const url = httpsUrl(read("SMS_URL"));
  const template = json(read("SMS_BODY") || '{"to":"{to}","from":"{from}","message":"{text}"}');
  if (!url || !template) return null;
  const from = read("SMS_FROM");
  const authorization = read("SMS_AUTHORIZATION");
  return (to, text) => ({
    url: url.href,
    headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
    body: JSON.stringify(fill(template, { to, text, from })),
  });
}

function fill(value: unknown, words: Record<string, string>): unknown {
  if (typeof value === "string") {
    return value.replace(/\{(to|text|from)\}/g, (whole, key: string) => words[key] ?? whole);
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, words));
  if (typeof value === "object" && value) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, words)]));
  }
  return value;
}

function httpsUrl(text: string): URL | null {
  const url = URL.canParse(text) ? new URL(text) : null;
  return url?.protocol === "https:" ? url : null;
}

function json(text: string): object | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}
