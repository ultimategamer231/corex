// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { answerQuestion } from "./answer";
import { grounded, instructions, isLive, liveAssistant, monthlyLimit } from "./live";
import { id, menu, setting } from "./sample";
import { scripted } from "./scripted";
import type { Turn } from "./types";

describe("the live assistant", () => {
  const answer = (text: string, items: number[] = []) =>
    grounded({ text, items }, "I have $20", menu);

  it("is off without a key, and always off in a demo", () => {
    expect(isLive({})).toBe(false);
    expect(isLive({ ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(isLive({ ANTHROPIC_API_KEY: "k", DEMO_MODE: "true" })).toBe(false);
    expect(monthlyLimit({})).toBe(1000);
    expect(monthlyLimit({ ASSISTANT_MONTHLY_LIMIT: "0" })).toBe(0);
    expect(monthlyLimit({ ASSISTANT_MONTHLY_LIMIT: "-5" })).toBe(1000);
  });

  it("drops an answer with a dish, price or link that is not on the menu", () => {
    expect(answer("Try the **Beef Burger** at $12.", [7])).toEqual({
      text: "Try the **Beef Burger** at $12.",
      items: [id("Beef Burger")],
    });
    expect(answer("With $20 you can get the **Beef Burger**.", [7])).not.toBeNull();
    expect(answer("Try the **Lobster Roll**.")).toBeNull();
    expect(answer("The **Beef Burger** is $9.")).toBeNull();
    expect(answer("The **Beef Burger** is 9 dollars.")).toBeNull();
    expect(answer("Order at https://example.com")).toBeNull();
    expect(answer("Try the **Beef Burger.")).toBeNull();
    expect(answer("Nice choice.", [99, 8])).toEqual({ text: "Nice choice.", items: [] });
  });

  it("drops a wrong price, a sold out dish, and a dish the guest does not eat", () => {
    // $14 is a price on the menu, but not the burger's.
    expect(answer("The **Beef Burger** is $14.")).toBeNull();
    expect(answer("**Beef Burger** is $12 and **Kanya** is $4.")).not.toBeNull();
    expect(answer("Try the **Grilled Snapper**.")).toBeNull();
    expect(answer("The **Grilled Snapper** is sold out today.")).not.toBeNull();
    expect(answer("Our vegan dishes are **Garden Salad** and **Beef Burger**.")).toBeNull();
    const meatless = (text: string) =>
      grounded({ text, items: [] }, "What can I have? I don't eat meat", menu);
    expect(meatless("Try the **Beef Burger**.")).toBeNull();
    expect(meatless("Try the **Garden Salad**.")).not.toBeNull();
  });

  it("does not send an earlier answer about the guest's card", async () => {
    const live = vi.fn((_q: string, _history: Turn[]) => Promise.resolve(null));
    const past = [
      { question: "How many stamps do I have?", answer: "You have 3 stamps.", items: [] },
      { question: "What is good?", answer: "Try the **Kanya**.", items: [] },
    ];
    await answerQuestion(
      "Something sweet?",
      past,
      setting,
      () => Promise.resolve(true),
      () => Promise.resolve({ ask: live }),
    );
    expect(live.mock.calls[0]?.[1]).toEqual([past[1]]);
  });

  it("sends the menu and the question, and nothing about the guest", async () => {
    let sent = "";
    const fetcher = vi.fn((_url: unknown, init?: RequestInit) => {
      sent = String(init?.body);
      return Promise.resolve(
        Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "m",
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
          content: [
            { type: "thinking", thinking: "", signature: "s" },
            { type: "text", text: JSON.stringify({ text: "Try the **Kanya**.", items: [9] }) },
          ],
        }),
      );
    });
    const live = await liveAssistant({ ANTHROPIC_API_KEY: "k" }, fetcher as typeof fetch);
    const reply = await live?.ask("Something sweet?", [], setting);
    expect(reply).toEqual({ text: "Try the **Kanya**.", items: [id("Kanya")] });
    const body = JSON.parse(sent) as { system: { text: string; cache_control?: unknown }[] };
    expect(body.system[0]?.cache_control).toEqual({ type: "ephemeral" });
    expect(sent).not.toContain("3 stamps");
    expect(instructions(setting)).toBe(body.system[0]?.text);
  });

  it("falls back to the built-in answer when it fails, is used up or is wrong", async () => {
    const yes = () => Promise.resolve(true);
    const built = scripted("Something sweet?", [], setting).text;
    const live = (ask: () => Promise<null>) => () => Promise.resolve({ ask });
    const failing = live(() => Promise.reject(new Error("no credit")));
    const wrong = live(() => Promise.resolve(null));
    expect((await answerQuestion("Something sweet?", [], setting, yes, failing)).text).toBe(built);
    expect((await answerQuestion("Something sweet?", [], setting, yes, wrong)).text).toBe(built);
    const never = vi.fn(() => Promise.resolve(null));
    const no = () => Promise.resolve(false);
    await answerQuestion("Something sweet?", [], setting, no, live(never));
    // Allergies and the card never reach it, even with questions left.
    await answerQuestion("Is the burger gluten free?", [], setting, yes, live(never));
    await answerQuestion("How many stamps do I have?", [], setting, yes, live(never));
    expect(never).not.toHaveBeenCalled();
  });

  it("adds the reminder when an answer touches on allergies", async () => {
    const live = () =>
      Promise.resolve({
        ask: () => Promise.resolve({ text: "It lists its allergens.", items: [] }),
      });
    const a = await answerQuestion("What is good?", [], setting, () => Promise.resolve(true), live);
    expect(a.text).toContain("please confirm with your waiter");
  });
});
