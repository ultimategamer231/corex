// Hands one email to the email service (Resend). The key stays on the server.
import { createHash } from "node:crypto";

const RESEND = "https://api.resend.com/emails";
type Env = Record<string, string | undefined>;

export type Mail = {
  /** The same id twice is the same email: the service sends it once. */
  id: string;
  to: string;
  /** The business it comes from. */
  name: string;
  replyTo: string | null;
  subject: string;
  text: string;
  html: string;
  file?: { name: string; bytes: Uint8Array };
};
/** `busy`: today's limit, or no answer. Trying again later can help; the others need somebody. */
export type MailResult = "sent" | "address" | "setup" | "busy";

/** Whether this instance can send emails at all. */
export const canEmail = (env: Env = process.env) =>
  Boolean(env.RESEND_API_KEY && addressIn(env.EMAIL_FROM));

/** The address in "Name <address>", or the address alone. */
const addressIn = (from: string | undefined) => /[^\s<>"@]+@[^\s<>"@]+/.exec(from ?? "")?.[0];

/** Another server is for the tests, and only on this computer. */
function mailServer(env: Env): string {
  const other = env.EMAIL_TEST_SERVER;
  return other && /^http:\/\/127\.0\.0\.1:\d+$/.test(other) ? other : RESEND;
}

/** The name of a business as a sender: nothing in it can add a second address. */
export const senderName = (name: string) =>
  name
    .replace(/[\p{C}"<>\\@,;:()[\]]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 70) || "Accounts";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function sendMail(
  mail: Mail,
  env: Env = process.env,
  send: typeof fetch = fetch,
): Promise<MailResult> {
  const from = addressIn(env.EMAIL_FROM);
  if (!canEmail(env) || !from) return "setup";
  const body = JSON.stringify({
    from: `"${senderName(mail.name)}" <${from}>`,
    to: [mail.to],
    ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
    subject: mail.subject.replace(/\s+/g, " ").trim(),
    text: mail.text,
    html: mail.html,
    ...(mail.file
      ? {
          attachments: [
            { filename: mail.file.name, content: Buffer.from(mail.file.bytes).toString("base64") },
          ],
        }
      : {}),
  });
  for (let round = 1; ; round++) {
    let answer: Response;
    try {
      answer = await send(mailServer(env), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          // A better address after a mistake is another email.
          "Idempotency-Key": `${mail.id}-${createHash("sha256").update(mail.to).digest("hex").slice(0, 16)}`,
        },
        body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return "busy";
    }
    if (answer.ok) return "sent";
    const name = await answer
      .json()
      .then((read: unknown) =>
        typeof read === "object" && read !== null && "name" in read ? String(read.name) : "",
      )
      .catch(() => "");
    // An email with this id went out before; only its link was written differently.
    if (name === "invalid_idempotent_request") return "sent";
    if (answer.status === 401 || answer.status === 403) return "setup";
    if (answer.status === 400 || answer.status === 422) return "address";
    const soon = name === "rate_limit_exceeded" || answer.status >= 500;
    if (!soon || round === 3) return "busy";
    await wait(Math.min(Number(answer.headers.get("retry-after")) || 1, 3) * 1000);
  }
}
