// The one email that Corex Tools sends by itself: the code. It has no name in it, and no link.
// Anybody can type a stranger's address, so nothing that was typed is passed on to it.
const RESEND = "https://api.resend.com/emails";

/** Another address is for the tests, and only on this computer. */
function mailServer(env: Record<string, string | undefined>): string {
  const other = env.EMAIL_TEST_SERVER;
  return other && /^http:\/\/127\.0\.0\.1:\d+$/.test(other) ? other : RESEND;
}

export function codeMail(code: string) {
  // The code comes first, so that it can be read in the notification of a phone.
  const subject = `${code} is your Corex Tools code`;
  const lines = [
    "Type this code on the page where you asked for it. It works once, for 10 minutes.",
    "You did not ask for a code? Then somebody typed your address by mistake. You can delete this email. Never give the code to anybody, not even to someone who says they are from Corex.",
  ];
  const paragraphs = lines.map((line) => `<p style="margin:0 0 16px">${line}</p>`).join("");
  return {
    subject,
    text: [`Your code: ${code}`, ...lines, "Corex Tools"].join("\n\n"),
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0f1f1e"><h1 style="margin:0 0 8px;font-size:18px">Your code</h1><p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px">${code}</p>${paragraphs}<p style="margin:24px 0 0;font-size:13px;color:#5b6b6a">Corex Tools</p></body></html>`,
  };
}

/**
 * Why an email was not sent, for the server's log. Only the number and Resend's short name of
 * the problem ("invalid_api_key"): its sentence can repeat the address that was typed.
 */
function logRefused(why: string) {
  process.stderr.write(`[accounts] email not sent: ${why}\n`);
}

/** False when the email could not be handed over. A code never gets into a log of the server. */
export async function sendCode(
  to: string,
  code: string,
  env: Record<string, string | undefined> = process.env,
  send: typeof fetch = fetch,
): Promise<boolean> {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env;
  const mail = codeMail(code);
  if (!key || !from) {
    // Only for `pnpm dev`, where there is no email.
    if (env.NODE_ENV !== "development") {
      logRefused(`${key ? "EMAIL_FROM" : "RESEND_API_KEY"} is empty`);
      return false;
    }
    process.stdout.write(`\n[email not sent] ${to}: ${mail.subject}\n\n`);
    return true;
  }
  try {
    const response = await send(mailServer(env), {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return true;
    const { name } = (await response.json().catch(() => ({}))) as { name?: unknown };
    const known = typeof name === "string" && /^[a-z_]{1,60}$/.test(name) ? ` ${name}` : "";
    logRefused(`${response.status}${known}`);
    return false;
  } catch {
    logRefused("Resend did not answer");
    return false;
  }
}
