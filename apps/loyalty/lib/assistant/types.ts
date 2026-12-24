import type { Currency } from "@corex/core/money";
import type { Words } from "../business";
import type { MenuItem } from "../menu";

/** One earlier question and the items its answer showed. */
export type Turn = { question: string; answer: string; items: string[] };

export type Setting = {
  orgName: string;
  currency: Currency;
  words: Words;
  menu: MenuItem[];
  /** The stamp card in one sentence, for the guest whose phone it is. */
  card: string | null;
};

export type Reply = {
  /** Plain text; **double stars** stand around names from the menu. */
  text: string;
  /** Ids of menu items to show under it, in order. */
  items: string[];
};

/**
 * What the built-in answer is about. "allergy" and "card" are never handed to the live
 * assistant: those answers come from the lists alone.
 */
export type Topic = "allergy" | "card" | "menu" | "other";
