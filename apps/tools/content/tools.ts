/** Names, links and the words every page shares. They name only the tools that are finished. */
export const tools = {
  name: "Corex Tools",
  title: "Corex Tools: free invoices, receipts, CVs, QR codes and PDF tools",
  description:
    "Make a free invoice, a receipt, a CV or a QR code on your phone, or work on a PDF. Your work stays on your phone. No account needed.",
  /** The small line on downloads without an account. */
  madeWith: "Made with Corex Tools, tools.corexlr.com",
  company: "Corex Digital Solutions",
} as const;

export type ToolId = "qr" | "invoices" | "cv" | "pdf";

export type Tool = {
  id: ToolId;
  path: string;
  name: string;
  /** Shorter, for the menu. */
  short: string;
  text: string;
  action: string;
};

/** The tools that are finished, in the order of the front page. */
export const toolList: Tool[] = [
  {
    id: "qr",
    path: "/qr",
    name: "QR codes",
    short: "QR codes",
    text: "For WhatsApp, a website, Wi‑Fi or a contact card. Print it as a poster.",
    action: "Make a QR code",
  },
  {
    id: "invoices",
    path: "/invoices",
    name: "Invoices and receipts",
    short: "Invoices",
    text: "In US or Liberian dollars, with your logo. One tap turns an invoice into a receipt.",
    action: "Make an invoice",
  },
  {
    id: "cv",
    path: "/cv",
    name: "CV",
    short: "CV",
    text: "Fill in one step at a time. We help you with the words. Get it as a PDF or for Word.",
    action: "Write your CV",
  },
  {
    id: "pdf",
    path: "/pdf",
    name: "PDF",
    short: "PDF",
    text: "Join files, split them, turn photos into one PDF.",
    action: "Work on a PDF",
  },
];

/** The words of the front page. */
export const home = {
  title: "Make it on your phone. It stays on your phone.",
  lead: "Free tools for invoices, receipts, CVs, QR codes and PDF files. You need no account.",
  list: "What do you want to make?",
  line: {
    title: "Free, with one small line",
    text: "Every download has this small line at the bottom. With a free account the line is gone. You type your name and email, then a code. There is no password.",
    action: "Make a free account",
  },
  hub: {
    title: "Need a workbook or a guide?",
    text: "The Business Hub has guides, templates and calculators for shops, schools and susu groups.",
    action: "Open the Business Hub",
  },
} as const;
