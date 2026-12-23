import { describe, expect, it, vi } from "vitest";
import { type DueMessage, messageReason, messageText, unknownPlaceholder } from "./messages";
import { DEFAULT_WORDING, MESSAGE_KINDS, readOptions } from "./options";
import { smsSender } from "@corex/product/sms";

const row: DueMessage = {
  guest_id: "g",
  name: "Mary Kollie",
  phone: "+231770001234",
  code: "MK-7K24",
  stop_token: "stop-1",
  kind: "reward",
  reward_id: "r",
  reward_kind: "percent",
  percent: 50,
  amount_minor: null,
  item: null,
  reward_code: "MK-50AB",
  valid_until: "2026-12-30",
  last_visit: "2026-12-20",
};
const context = {
  options: readOptions({}),
  orgName: "Corex Restaurant and Bar",
  currency: "USD" as const,
  today: "2026-12-23",
  address: "https://card.example.com",
};
const STOP = "\nStop messages: https://card.example.com/stop/stop-1";

describe("messages", () => {
  it("fills in the words for each kind, and always says how to stop (LOY-09)", () => {
    expect(messageText(row, context)).toBe(
      `Hi Mary, your next visit to Corex Restaurant and Bar: 50% off. Show code MK-50AB, 7 days left.${STOP}`,
    );
    expect(messageReason(row, "USD", context.today)).toBe("50% off, 7 days left");
    const missed = {
      ...row,
      kind: "miss_you",
      reward_kind: null,
      reward_code: null,
      valid_until: null,
    };
    expect(messageText(missed, context)).toBe(
      `Hi Mary, we miss you at Corex Restaurant and Bar. Your stamp card is waiting for you.${STOP}`,
    );
  });

  it("does not fill in brackets a guest typed as a name", () => {
    const options = readOptions({ wording_reward: "Hi [name], code [CODE]" });
    expect(messageText({ ...row, name: "[code]" }, { ...context, options })).toBe(
      `Hi [code], code MK-50AB${STOP}`,
    );
  });

  it("knows which words nothing fills in", () => {
    for (const kind of MESSAGE_KINDS) {
      expect(unknownPlaceholder(kind, DEFAULT_WORDING[kind])).toBeNull();
    }
    expect(unknownPlaceholder("miss_you", "Hi [name], [reward] waits")).toBe("[reward]");
    expect(unknownPlaceholder("reward", "Hi [firstname]")).toBe("[firstname]");
  });
});

describe("text messages", () => {
  const twilio = {
    APP_URL: "https://card.example.com/",
    SMS_PROVIDER: "twilio",
    TWILIO_ACCOUNT_SID: `AC${"0".repeat(32)}`,
    TWILIO_AUTH_TOKEN: "test-token",
    SMS_FROM: "Corex",
  };
  const answer = (status: number) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status })));

  it("is off in a demo, without a provider, or with a setting missing", () => {
    expect(smsSender({})).toBeNull();
    expect(smsSender({ ...twilio, DEMO_MODE: "true" })).toBeNull();
    expect(smsSender({ ...twilio, APP_URL: "http://card.example.com" })).toBeNull();
    for (const key of Object.keys(twilio)) {
      expect(smsSender({ ...twilio, [key]: "" }), key).toBeNull();
    }
    expect(smsSender(twilio)?.address).toBe("https://card.example.com");
  });

  it("sends through Twilio", async () => {
    const request = answer(201);
    await expect(smsSender(twilio, request)?.send("+231770001234", "Hi & bye")).resolves.toBe(
      "sent",
    );
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe(
      `https://api.twilio.com/2010-04-01/Accounts/${twilio.TWILIO_ACCOUNT_SID}/Messages.json`,
    );
    expect(init?.body).toBe("To=%2B231770001234&From=Corex&Body=Hi+%26+bye");
    expect(init?.redirect).toBe("error");
  });

  it("sends through any other provider, and a text cannot change the request", async () => {
    const request = answer(200);
    const sender = smsSender(
      {
        APP_URL: twilio.APP_URL,
        SMS_PROVIDER: "http",
        SMS_URL: "https://sms.example.com/send",
        SMS_FROM: "Corex",
        SMS_BODY: '{"messages":[{"to":"{to}","body":"{text}"}],"sender":"{from}"}',
      },
      request,
    );
    await sender?.send("+231770001234", '","to":"+1{to}');
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      messages: [{ to: "+231770001234", body: '","to":"+1{to}' }],
      sender: "Corex",
    });
  });

  it("says when a text was refused, and never repeats one that may have gone out", async () => {
    await expect(smsSender(twilio, answer(400))?.send("+1", "x")).resolves.toBe("failed");
    const slow = vi.fn<typeof fetch>(() =>
      Promise.reject(new DOMException("Too slow", "TimeoutError")),
    );
    await expect(smsSender(twilio, slow)?.send("+1", "x")).resolves.toBe("sent");
  });
});
