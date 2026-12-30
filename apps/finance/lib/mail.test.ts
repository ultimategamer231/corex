// @vitest-environment node
// Emails of documents and reminders (FIN-21, FIN-23): what is sent, and what a failure means.
import { describe, expect, it, vi } from "vitest";
import type { InvoiceDoc } from "./document";
import { figuresOf, fill, firstWords, letter, subjectOf } from "./letter";
import { canEmail, type Mail, sendMail, senderName } from "./mail";
import { showFor } from "./show";

const ENV = { RESEND_API_KEY: "test", EMAIL_FROM: "Corex <books@example.com>" };
const MAIL: Mail = {
  id: "11111111-1111-4111-8111-111111111111",
  to: "ruth@example.com",
  name: "Palm Store",
  replyTo: "palm@example.com",
  subject: "Invoice 12",
  text: "Hello",
  html: "<p>Hello</p>",
  file: { name: "12.pdf", bytes: Buffer.from("pdf") },
};
const answers = (...list: [number, object?][]) => {
  const left = [...list];
  return vi.fn<typeof fetch>(() => {
    const [status, body] = left.shift() ?? [500];
    return Promise.resolve(new Response(JSON.stringify(body ?? {}), { status }));
  });
};

describe("handing an email over", () => {
  it("comes from the business, answers go to it, and the PDF is with it", async () => {
    const send = answers([200]);
    expect(await sendMail(MAIL, ENV, send)).toBe("sent");
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(init?.body as string)).toEqual({
      from: '"Palm Store" <books@example.com>',
      to: ["ruth@example.com"],
      reply_to: "palm@example.com",
      subject: "Invoice 12",
      text: "Hello",
      html: "<p>Hello</p>",
      attachments: [{ filename: "12.pdf", content: Buffer.from("pdf").toString("base64") }],
    });
  });

  it("uses the same key for the same email, and another one for a corrected address", async () => {
    const key = async (mail: Mail) => {
      const send = answers([200]);
      await sendMail(mail, ENV, send);
      return new Headers(send.mock.calls[0]?.[1]?.headers).get("Idempotency-Key");
    };
    expect(await key(MAIL)).toBe(await key({ ...MAIL, html: "another link" }));
    expect(await key(MAIL)).not.toBe(await key({ ...MAIL, to: "r@example.com" }));
  });

  it("says who can help when it does not work", async () => {
    const result = (...list: [number, object?][]) => sendMail(MAIL, ENV, answers(...list));
    expect(await result([422])).toBe("address");
    expect(await result([401])).toBe("setup");
    expect(await result([403, { name: "validation_error" }])).toBe("setup");
    expect(await result([429, { name: "daily_quota_exceeded" }])).toBe("busy");
    // The first try arrived, only its answer got lost.
    expect(await result([409, { name: "invalid_idempotent_request" }])).toBe("sent");
    expect(await sendMail(MAIL, ENV, () => Promise.reject(new Error("no net")))).toBe("busy");
  });

  it("waits a moment when too many go out at once", async () => {
    vi.useFakeTimers();
    const send = answers([429, { name: "rate_limit_exceeded" }], [200]);
    const sent = sendMail(MAIL, ENV, send);
    await vi.runAllTimersAsync();
    expect(await sent).toBe("sent");
    expect(send).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("sends nothing without a key, and never to another server than the service", async () => {
    const send = answers([200]);
    expect(await sendMail(MAIL, {}, send)).toBe("setup");
    expect(send).not.toHaveBeenCalled();
    expect(canEmail({ RESEND_API_KEY: "x", EMAIL_FROM: "nobody" })).toBe(false);
    await sendMail(MAIL, { ...ENV, EMAIL_TEST_SERVER: "https://evil.example" }, send);
    expect(send.mock.calls[0]?.[0]).toBe("https://api.resend.com/emails");
  });

  it("lets no name add an address or a line", () => {
    expect(senderName('Evil" <boss@bank.com>,\r\nBcc: x')).toBe("Evil boss bank.com Bcc x");
    expect(senderName('"<>')).toBe("Accounts");
  });
});

describe("the words of an email", () => {
  const show = showFor("LR");
  const doc = {
    kind: "invoice",
    number: "12",
    status: "issued",
    currency: "USD",
    due: "2026-03-31",
    open: 12_550,
    paper: {
      seller: { name: "Palm & Sons", phone: "0770", email: null },
      buyer: { name: "Ruth <b>{amount}</b>" },
      look: { color: "#ffee00" },
    },
  } as unknown as InvoiceDoc;

  it("fills in the figures once, also when a name has brackets in it", () => {
    const text = fill("Hello {name}, {amount} of {number} by {day}. {other}", figuresOf(doc, show));
    expect(text).toBe("Hello Ruth <b>{amount}</b>, US$125.50 of 12 by 31 Mar 2026. {other}");
  });

  it("writes nothing from a person into the page as code", () => {
    const mail = letter(doc, firstWords(doc, show), 'https://x.example/d/a"b', show);
    expect(mail.html).toContain("Ruth &lt;b&gt;");
    expect(mail.html).toContain("Palm &amp; Sons");
    expect(mail.html).not.toContain('a"b');
    expect(mail.text).toContain("https://x.example/d/a");
    expect(mail.text).toContain("US$125.50");
    // Yellow words on white could not be read.
    expect(mail.html).not.toContain("color:#ffee00");
    expect(subjectOf(doc)).toBe("Invoice 12 from Palm & Sons");
  });
});
