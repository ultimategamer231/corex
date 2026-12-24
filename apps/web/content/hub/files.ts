// Text on the pages of templates and handbooks, whose own words come from Corex Admin, and
// on the page behind a buyer's personal link.
import { HUB_LINK_DAYS, HUB_LINK_DOWNLOADS } from "@corex/core/hub";
import { answerTimes } from "@/content/contact";
import { orList, waysToPay } from "@/content/pricing";
import { priceLabel } from "@/lib/hub/price";
import type { HubFileTool } from "@/lib/hub/types";

type Extension = HubFileTool["file"]["extension"];

export const fileCopy = {
  download: { xlsx: "Download free for Excel", pdf: "Download the free PDF" },
  freeNote: { xlsx: "No account or email needed. No macros.", pdf: "No account or email needed." },
  order: "Order on WhatsApp",
  orderNote: (cents: number) => `${priceLabel(cents)}, paid once. No account needed.`,
  orderMessage: (title: string, cents: number) =>
    `Hello Corex, I would like to buy ${title} (${priceLabel(cents)}) from the Business Hub.`,
  lookInside: { xlsx: "Look inside the workbook", pdf: "Look inside the handbook" },
  pictures: { xlsx: "Sheets", pdf: "Pages" },
  sample: "Sample data",
  inside: "What is inside",
  buying: {
    title: "How to get it",
    steps: (cents: number) => [
      {
        title: "Message us on WhatsApp",
        text: "The button writes the message for you. We answer with how to pay.",
      },
      {
        title: `Pay ${priceLabel(cents)} once`,
        text: `By ${orList(waysToPay.liberia)}. Send us the reference of your payment.`,
      },
      {
        title: "Open your own link",
        text: `We send you a download link within ${answerTimes.delivery} after the money arrives. It works for ${HUB_LINK_DAYS} days and ${HUB_LINK_DOWNLOADS} downloads.`,
      },
    ],
  },
  software: {
    title: "When several people need it at once",
    text: (product: string) =>
      `One file suits one person on one computer. Corex ${product} lets the whole team work in the same records. Try it with sample data.`,
  },
  privacy: {
    strong: "Your file is yours to protect.",
    text: "Set a password on it, and do not send names or amounts in a WhatsApp group.",
    link: "What you may do with this file",
    href: "/legal/terms#files",
  },
  next: "More from the Business Hub",
  preview: {
    title: "Preview",
    text: "Only people with this link see this page, for one hour. Downloads and orders are switched off here.",
  },
  fileName: (title: string, extension: Extension) => `${title}.${extension}`,
} as const;

export const orderPage = {
  meta: "Your download",
  heading: "Your file is ready",
  order: (number: string) => `Order ${number}`,
  button: "Download",
  working: "Preparing...",
  left: (left: number, until: string) =>
    `${left === 1 ? "1 download" : `${left} downloads`} left, until ${until}.`,
  private: "This link is for you only. Please do not share it.",
  started:
    "Your download has started. Keep a copy of the file, so you can start again from a clean one.",
  failed: "The download did not start. Check your internet and press Download again.",
  broken: "If the file does not open or is not the right one, tell us within 7 days.",
  help: "Get help on WhatsApp",
  helpMessage: (number: string, title: string) =>
    `Hello Corex, I need help with my order ${number}: ${title}.`,
  ended: {
    used: {
      heading: "All downloads are used",
      text: "This link gave the file five times. Send us a message and we will make you a new link.",
    },
    expired: {
      heading: "This link has ended",
      text: "A download link works for 7 days. Send us a message and we will make you a new one.",
    },
    refunded: {
      heading: "This order was refunded",
      text: "The link no longer works. Send us a message if you think this is a mistake.",
    },
  },
  newLink: "Ask for a new link",
  newLinkMessage: (number: string, title: string) =>
    `Hello Corex, please send me a new link for my order ${number}: ${title}.`,
} as const;
