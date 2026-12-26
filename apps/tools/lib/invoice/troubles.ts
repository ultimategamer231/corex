// What to do about a box that cannot stay as it is (TOOL-07).
import { type Paper, type Receipt, receiptSums } from "./draft";
import { sums, type Trouble } from "./sums";

/** The name of a box, as the drawing uses it: "item:0:price". */
export type BoxName = string;

const words: Partial<Record<string, string>> = {
  "name empty": "Type what you sold.",
  "quantity empty": "Type how many.",
  "quantity zero": "Type how many, or remove this item.",
  "quantity not-a-number": "Type a number, such as 40 or 2.5.",
  "price empty": "Type the price for one.",
  "discount not-a-number": "Type a number, such as 5 or 12.50.",
  "discount too-much": "The discount is more than the items cost. Type a smaller one.",
  "tax not-a-number": "Type a number, such as 10 or 7.5.",
  "tax too-much": "Type a percentage from 0 to 100.",
  "rate empty": "Type your rate, such as 185.",
  "rate zero": "Type your rate, such as 185.",
  "rate not-a-number": "Type a number, such as 185 or 185.50.",
  "rate too-much": "This rate is too high. Type a smaller number.",
  "items empty": "Add at least one item, with a name and a price.",
  "items too-much":
    "The total is more than 999,999,999.99. Lower a price, or make two invoices of it.",
  "amount empty": "Type how much you received.",
  "amount zero": "Type how much you received.",
};
const fallback: Record<Trouble["why"], string> = {
  empty: "Type something here.",
  zero: "Type a number above 0.",
  "not-a-number": "Type an amount, such as 12.50 or 1,250.",
  "too-much": "This is too much. Type a smaller number.",
};

const boxOf = ({ at, item }: Trouble): BoxName =>
  item === undefined ? (at === "items" ? "item:0:name" : at) : `item:${item}:${at}`;

export type Troubles = {
  /** For each box, what to do. */
  boxes: Map<BoxName, string>;
  /** Boxes that are only empty: no reproach before the person wants to go on. */
  empty: Set<BoxName>;
};

export function troublesOf(paper: Paper): Troubles {
  const boxes: Troubles["boxes"] = new Map();
  const empty: Troubles["empty"] = new Set();
  if (!paper.business.name.trim()) {
    boxes.set("business:name", "Type the name of your business.");
    empty.add("business:name");
  }
  const found: { at: string; item?: number; why: Trouble["why"] }[] =
    paper.kind === "invoice" ? sums(paper.content).troubles : troublesOfReceipt(paper.content);
  for (const trouble of found) {
    const box = boxOf(trouble as Trouble);
    if (boxes.has(box)) continue;
    boxes.set(box, words[`${trouble.at} ${trouble.why}`] ?? fallback[trouble.why]);
    if (trouble.why === "empty") empty.add(box);
  }
  return { boxes, empty };
}

const troublesOfReceipt = (receipt: Receipt) => receiptSums(receipt).troubles;

/** Another document of the same kind has this number. That is allowed, and rarely wanted. */
export const hasTwin = (paper: Paper, papers: Paper[]): boolean =>
  paper.content.number.trim() !== "" &&
  papers.some(
    (other) =>
      other.kind === paper.kind &&
      other.id !== paper.id &&
      other.content.number.trim() === paper.content.number.trim(),
  );
