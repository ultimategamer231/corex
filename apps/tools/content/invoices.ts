/** The 12 looks, in the order of the page. Each one covers the invoice and its receipt. */
export const invoiceLooks = {
  classic: { name: "Classic", color: "#6b2748", table: "color-top" },
  bold: { name: "Bold", color: "#14532d", table: "lines" },
  simple: { name: "Simple", color: "#1b1b1f", table: "lines" },
  compact: { name: "Compact", color: "#1f3a5f", table: "compact" },
  "side-color": { name: "Side color", color: "#0b6a67", table: "lines" },
  letterhead: { name: "Letterhead", color: "#6b2748", table: "grid" },
  corner: { name: "Corner", color: "#9a3412", table: "striped" },
  framed: { name: "Framed", color: "#1f3a5f", table: "boxed" },
  "big-total": { name: "Big total", color: "#0b6a67", table: "no-lines" },
  elegant: { name: "Elegant", color: "#4a3b2a", table: "roomy" },
  "side-panel": { name: "Side panel", color: "#1f3a5f", table: "lines" },
  "fact-bar": { name: "Fact bar", color: "#14532d", table: "striped" },
} as const satisfies Record<string, { name: string; color: string; table: string }>;
export type InvoiceLook = keyof typeof invoiceLooks;
export const invoiceLookList = Object.keys(invoiceLooks) as InvoiceLook[];

/** The 8 designs for the table of items. Each one goes with every look. */
export const invoiceTables = {
  "color-top": "Color top",
  lines: "Lines",
  grid: "Grid",
  striped: "Striped",
  boxed: "Boxed",
  "no-lines": "No lines",
  roomy: "Roomy",
  compact: "Compact",
} as const;
export type InvoiceTable = keyof typeof invoiceTables;
export const invoiceTableList = Object.keys(invoiceTables) as InvoiceTable[];

/**
 * The fixed words of an invoice and a receipt. All of them can be changed by tapping them on
 * the paper (TOOL-18), and stay changed for the next document.
 */
export const invoiceTitles = {
  invoice: "Invoice",
  number: "No.",
  billTo: "Bill to",
  from: "From",
  date: "Date",
  due: "Pay by",
  item: "Item",
  quantity: "Quantity",
  price: "Price",
  amount: "Amount",
  subtotal: "Subtotal",
  discount: "Discount",
  delivery: "Delivery",
  total: "Total",
  deposit: "Deposit received",
  balance: "Balance due",
  payBy: "Please pay by",
  inUSD: "Total in USD at",
  inLRD: "Total in LRD at",
  giveBack: "To give back",
  notes: "Notes",
  taxNumber: "Tax number",
  receipt: "Receipt",
  receivedFrom: "Received from",
  received: "Amount received",
  reason: "For",
  way: "Way of payment",
  reference: "Reference",
  left: "Balance left",
  receivedBy: "Received by",
  signature: "Signature",
  customerCopy: "Customer copy",
  shopCopy: "Shop copy",
} as const;
export type InvoiceTitle = keyof typeof invoiceTitles;
export const invoiceTitleList = Object.keys(invoiceTitles) as InvoiceTitle[];

export const waysOfPayment = ["Cash", "Mobile money", "Bank transfer", "Cheque", "Card"] as const;
