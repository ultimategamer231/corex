// The words of the account pages. Every answer of the server has its own next step (TOOL-07).
import type { AnswerState } from "@/lib/account";

export type Trouble = { title: string; text: string };

/** What a person reads when a step did not work. */
export const troubles: Partial<Record<AnswerState, Trouble>> = {
  offline: {
    title: "You have no internet",
    text: "Signing in needs internet, only for a moment. Connect and try again.",
  },
  off: {
    title: "Accounts do not work right now",
    text: "This is our fault, not yours. Try again in a few minutes.",
  },
  bad: {
    title: "We could not read that",
    text: "Look at your email address and the code again, then try once more.",
  },
  often: {
    title: "Too many codes were asked for",
    text: "To stop misuse we send only a few codes each hour. Try again in an hour.",
  },
  full: {
    title: "We cannot send more emails today",
    text: "Many people signed up today. New codes go out again tomorrow morning.",
  },
  mail: {
    title: "The email could not be sent",
    text: "Look at the address again. Is there a letter missing?",
  },
  wrong: {
    title: "That is not the code",
    text: "Look at the newest email from us and type the 6 numbers again.",
  },
  over: {
    title: "This code no longer works",
    text: "It was used, it is older than 10 minutes, or it was typed wrong 5 times. Ask for a new one.",
  },
  taken: {
    title: "This address has its own account",
    text: "Sign out here, then sign in with that address.",
  },
};

export const keeps =
  "Your name, your email, your answer about news, the dates, and the first tool you used. No document, no customer and no phone number.";

/** "28 December 2026" */
export const day = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
