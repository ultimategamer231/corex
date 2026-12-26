"use server";

import { closedForGuests } from "@corex/product/subscription";
import { type Answer, answerQuestion, askSchema } from "@/lib/assistant/answer";
import { assistantSetting } from "@/lib/assistant/setting";
import {
  countLiveAnswer,
  deviceHash,
  getGuest,
  getGuestMenu,
  getWelcome,
  withinLimit,
} from "@/lib/guest";

export type AskResult = { answer: Answer } | { error: string };

/** A guest's question about the menu. Nothing about it is kept. */
export async function ask(input: unknown): Promise<AskResult> {
  if (await closedForGuests()) return { error: "The assistant is off right now. Ask the staff." };
  const parsed = askSchema.safeParse(input);
  if (!parsed.success) return { error: "Type a shorter question." };
  const [device, guest, welcome, menu] = await Promise.all([
    deviceHash(),
    getGuest(),
    getWelcome(),
    getGuestMenu(),
  ]);
  if (!device || !guest || !welcome.options.assistant)
    return { error: "Open your stamp card first, then ask again." };
  // One phone cannot use up the answers of everyone else in the room.
  if (!(await withinLimit("ask", 40, device)) || !(await withinLimit("ask", 400)))
    return { error: "That is a lot of questions. Wait a few minutes, or ask the staff." };
  const { question, history } = parsed.data;
  return {
    answer: await answerQuestion(
      question,
      history,
      assistantSetting(welcome, menu, guest),
      countLiveAnswer,
    ),
  };
}
