// The way from the website and the Business Hub to Corex Tools (apps/tools).
import { rootDomain } from "@/lib/demo";

export const freeTools = {
  /**
   * Whether tools.corexlr.com answers. While it is false the website shows no link to it.
   * Set it to true once the address works.
   */
  live: false,
  name: "Free tools",
  title: "Free tools for your phone",
  text: "Make an invoice, a CV or a QR code, or work on a PDF. What you type stays on your phone.",
  button: "See the free tools",
  list: [
    { name: "Invoices and receipts", path: "/invoices" },
    { name: "CV", path: "/cv" },
    { name: "QR codes", path: "/qr" },
    { name: "PDF tools", path: "/pdf" },
  ],
} as const;

/** An address at Corex Tools. */
export const toolsUrl = (path = "") => `https://tools.${rootDomain()}${path}`;
