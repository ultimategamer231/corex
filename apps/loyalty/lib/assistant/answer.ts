// One question, answered. Nothing about it is stored: not the question, not the answer.
import { z } from "zod";
import { liveAssistant, type Live, monthlyLimit } from "./live";
import { confirmNote, scripted, suggestions } from "./scripted";
import type { Reply, Setting, Turn } from "./types";
import { allergyQuestion } from "./words";

export const MAX_QUESTION = 300;

/** What the phone sends back is not trusted, only shortened: it affects this answer alone. */
const turnSchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION),
  answer: z.string().trim().min(1).max(900),
  items: z.array(z.uuid()).max(8),
});
export const askSchema = z.object({
  question: z.string().trim().min(1, "Type a question first").max(MAX_QUESTION),
  history: z.array(turnSchema).max(6),
});

export type Answer = Reply & { suggest: string[] };

export async function answerQuestion(
  question: string,
  history: Turn[],
  setting: Setting,
  /** Counts one paid question; false when the month's questions are used up. */
  allowed: (limit: number) => Promise<boolean>,
  connect: () => Promise<Live | null> = liveAssistant,
): Promise<Answer> {
  const built = scripted(question, history, setting);
  let reply: Reply = { text: built.text, items: built.items };
  // Allergies and the guest's own card are answered from the lists, never by a model, and
  // an earlier answer about the card is left out of the conversation it gets.
  if (built.topic !== "allergy" && built.topic !== "card" && setting.menu.length > 0) {
    try {
      const live = await connect();
      if (live && (await allowed(monthlyLimit())))
        reply =
          (await live.ask(
            question,
            history.filter((t) => scripted(t.question, [], setting).topic !== "card"),
            setting,
          )) ?? reply;
    } catch {
      // Out of time, out of credit or offline: the built-in answer stands.
    }
  }
  // An answer that touches on an allergen carries the reminder, whoever wrote it.
  if (built.topic !== "allergy" && (allergyQuestion(question) ?? /\ballerg/i.exec(reply.text)))
    reply = { ...reply, text: `${reply.text} ${confirmNote(setting)}` };
  return {
    ...reply,
    suggest: suggestions(reply, [...history.map((t) => t.question), question], setting),
  };
}
