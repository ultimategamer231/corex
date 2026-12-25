/** Names, links and the words every page shares. They name only the tools that are finished. */
export const tools = {
  name: "Corex Tools",
  title: "Corex Tools: free QR codes, posters and table cards",
  description:
    "Make a free QR code for WhatsApp, a website, Wi-Fi or a contact card, and print it as a poster. Your work stays on your phone. No account needed.",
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
];

/** The words of the front page. */
export const home = {
  title: "Make it on your phone. It stays on your phone.",
  lead: "Free QR codes for your business, as a picture, a poster or table cards. You need no account.",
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
