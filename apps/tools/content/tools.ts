/** Names, links and the words every page shares. */
export const tools = {
  name: "Corex Tools",
  title: "Corex Tools: free QR codes, invoices, CVs and PDF files",
  description:
    "Free tools for your phone: make QR codes, invoices and receipts, CVs and PDF files. Your work stays on your phone. No account needed.",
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
    text: "For WhatsApp, a website, Wi-Fi or a contact card. Print it as a poster.",
    action: "Make a QR code",
  },
];
