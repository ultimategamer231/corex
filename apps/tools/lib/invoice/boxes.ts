// The box behind every text of an invoice or a receipt (TOOL-18). A tap on the paper names
// the box; here stand its label, its value, and what a new value changes.
import { type InvoiceTitle, invoiceTitleList, invoiceTitles } from "@/content/invoices";
import { type Business, limits, type Paper, type Receipt, titleOf } from "./draft";
import type { BoxName } from "./troubles";
import { cutText } from "../saved-text";

export type Box = {
  name: BoxName;
  label: string;
  value: string;
  longest: number;
  /** One of the fixed words; "Put back" returns to this. */
  title?: string;
  /** Has more than one line. */
  lines?: boolean;
  /** A day, or a number that the phone should offer digits for. */
  type?: "date" | "number";
};

const businessBoxes: Record<keyof Business, { label: string; longest: number; lines?: boolean }> = {
  name: { label: "Name of your business", longest: limits.business },
  address: { label: "Your address", longest: limits.address, lines: true },
  phone: { label: "Your phone number", longest: limits.contact },
  email: { label: "Your email", longest: limits.contact },
  taxNumber: { label: "Your tax number", longest: limits.taxNumber },
};

type Part = { label: string; longest: number; lines?: boolean; type?: Box["type"] };
const shared: Record<string, Part> = {
  number: { label: "Number", longest: limits.number },
  date: { label: "Date", longest: 10, type: "date" },
  details: { label: "Address or phone of the customer", longest: limits.details, lines: true },
};
const invoiceParts: Record<string, Part> = {
  ...shared,
  due: { label: "Pay by", longest: 10, type: "date" },
  customer: { label: "Customer", longest: limits.customer },
  notes: { label: "Notes", longest: limits.notes, lines: true },
  delivery: { label: "Delivery", longest: limits.amount, type: "number" },
  deposit: { label: "Deposit received", longest: limits.amount, type: "number" },
};
const receiptParts: Record<string, Part> = {
  ...shared,
  from: { label: "Received from", longest: limits.customer },
  amount: { label: "Amount received", longest: limits.amount, type: "number" },
  reason: { label: "For", longest: limits.reason },
  way: { label: "Way of payment", longest: limits.way },
  reference: { label: "Reference", longest: limits.reference },
  receivedBy: { label: "Received by", longest: limits.person },
  left: { label: "Balance left", longest: limits.amount, type: "number" },
};
const itemParts = {
  name: { label: "Item", longest: limits.item },
  quantity: { label: "Quantity of item", longest: limits.amount, type: "number" },
  price: { label: "Price of item", longest: limits.amount, type: "number" },
} as const;
const isItemPart = (part: string): part is keyof typeof itemParts => Object.hasOwn(itemParts, part);

const isTitle = (name: string): name is InvoiceTitle => Object.hasOwn(invoiceTitles, name);
const isBusiness = (name: string): name is keyof Business => Object.hasOwn(businessBoxes, name);

/** Titles of columns and the like, told apart when the same word stands twice. */
const titleLabel = (title: InvoiceTitle) => `Title “${invoiceTitles[title]}”`;

/** The box with this name, or null when the paper has none. */
export function boxOf(paper: Paper, name: BoxName): Box | null {
  const [group = "", first = "", second = ""] = name.split(":");
  const { content } = paper;
  if (group === "title")
    return isTitle(first)
      ? {
          name,
          label: titleLabel(first),
          value: titleOf(paper.style, first),
          longest: limits.title,
          title: invoiceTitles[first],
        }
      : null;
  if (group === "business")
    return isBusiness(first)
      ? { name, value: paper.business[first], ...businessBoxes[first] }
      : null;
  if (group === "line") {
    const line = content.lines[Number(first)];
    if (!line) return null;
    return second === "name"
      ? { name, label: "Title of your own line", value: line.name, longest: limits.title }
      : { name, label: line.name || "Your own line", value: line.value, longest: limits.line };
  }
  if (paper.kind === "invoice") {
    const { items, discount, tax, other } = paper.content;
    if (group === "item") {
      const item = items[Number(first)];
      return item && isItemPart(second)
        ? {
            name,
            value: item[second],
            ...itemParts[second],
            label: `${itemParts[second].label} ${Number(first) + 1}`,
          }
        : null;
    }
    const amount = { longest: limits.amount, type: "number" as const };
    if (name === "discount")
      return {
        name,
        label: discount.kind === "percent" ? "Discount in percent" : "Discount",
        value: discount.value,
        ...amount,
      };
    if (name === "taxName")
      return { name, label: "Name of the tax", value: tax.name, longest: limits.taxName };
    if (name === "tax") return { name, label: "Tax in percent", value: tax.rate, ...amount };
    if (name === "rate")
      return { name, label: "Liberian dollars for one US dollar", value: other.rate, ...amount };
  }
  const parts = paper.kind === "invoice" ? invoiceParts : receiptParts;
  const part = Object.hasOwn(parts, name) ? parts[name] : undefined;
  if (!part) return null;
  return { name, value: (content as Record<string, unknown>)[name] as string, ...part };
}

const at = <T>(list: T[], place: string, change: (item: T) => T): T[] =>
  list.map((item, i) => (i === Number(place) ? change(item) : item));

/** The paper with another text in one box. A name that is no box changes nothing. */
export function setBox<P extends Paper>(paper: P, name: BoxName, typed: string): P;
export function setBox(paper: Paper, name: BoxName, typed: string): Paper {
  const box = boxOf(paper, name);
  if (!box) return paper;
  const value = cutText(typed, box.longest);
  const [group = "", first = "", second = ""] = name.split(":");
  if (group === "title")
    return {
      ...paper,
      style: { ...paper.style, titles: { ...paper.style.titles, [first]: value } },
    };
  if (group === "business") return { ...paper, business: { ...paper.business, [first]: value } };
  if (group === "line") {
    const lines = at(paper.content.lines, first, (line) => ({ ...line, [second]: value }));
    return { ...paper, content: { ...paper.content, lines } } as Paper;
  }
  if (paper.kind === "receipt")
    return { ...paper, content: { ...paper.content, [name]: value } satisfies Receipt };
  const { content } = paper;
  const change = (part: Partial<typeof content>): Paper => ({
    ...paper,
    content: { ...content, ...part },
  });
  if (group === "item")
    return change({
      items: at(content.items, first, (item) => ({ ...item, [second]: value })),
    });
  if (name === "discount") return change({ discount: { ...content.discount, value } });
  if (name === "taxName") return change({ tax: { ...content.tax, name: value } });
  if (name === "tax") return change({ tax: { ...content.tax, rate: value } });
  if (name === "rate") return change({ other: { ...content.other, rate: value } });
  return change({ [name]: value });
}

/** A title as it was at first. */
export function putTitleBack<P extends Paper>(paper: P, name: BoxName): P {
  const titles = Object.fromEntries(
    Object.entries(paper.style.titles).filter(([title]) => `title:${title}` !== name),
  );
  return { ...paper, style: { ...paper.style, titles } };
}

/** Titles that stand on one of the two only. */
const receiptTitles = new Set<InvoiceTitle>([
  ...(["receipt", "receivedFrom", "received", "reason", "way", "reference", "left"] as const),
  ...(["receivedBy", "signature", "customerCopy", "shopCopy"] as const),
]);
const bothTitles = new Set<InvoiceTitle>(["number", "date", "from", "taxNumber", "giveBack"]);

/**
 * All texts for the list next to the paper: those that stand on it, and those that were
 * emptied, so that they can come back.
 */
export function boxesOf(paper: Paper, drawn: readonly string[]): Box[] {
  const names = new Set(drawn.filter((name) => !name.startsWith("fixed:")));
  for (const title of invoiceTitleList)
    if (
      paper.style.titles[title] === "" &&
      (bothTitles.has(title) || receiptTitles.has(title) === (paper.kind === "receipt"))
    )
      names.add(`title:${title}`);
  return [...names].flatMap((name) => boxOf(paper, name) ?? []);
}
