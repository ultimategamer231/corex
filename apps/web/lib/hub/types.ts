// The Business Hub (docs/business-hub-plan.md). Guides and calculators are kept in the
// code; templates and handbooks come from Corex Admin's database (lib/hub/store.ts).

import type { HubJob } from "@corex/core/hub";

export type HubType = "template" | "guide" | "calculator" | "handbook";

/** What a visitor wants to keep track of. */
export type { HubJob } from "@corex/core/hub";

/** What the list, the search and the links need to know about any tool. */
export type HubTool = {
  /** The address: /hub/<slug>. Never changed after publishing, never used again. */
  slug: string;
  type: HubType;
  title: string;
  /** One line, shown under the title. */
  line: string;
  /** Other words people search with, separated by spaces. */
  words: string;
  job: HubJob | null;
  /** Whole US cents. 0 is free. */
  priceCents: number;
  /** The day it was last changed (YYYY-MM-DD), for the sitemap. */
  updated: string;
  /** The drawing on its card: a drawn one, or its first picture. */
  art: HubArt;
};

export type HubArt =
  | { kind: "currencies" }
  | { kind: "round" }
  | { kind: "receipt" }
  | { kind: "number"; value: string; caption: string }
  | { kind: "picture"; src: string };

/** A picture of one sheet or page. */
export type HubPicture = {
  id: string;
  name: string;
  alt: string;
  /** Its address on this website. Files are in a private bucket. */
  src: string;
  width: number;
  height: number;
};

/** A template or handbook published in Corex Admin. */
export type HubFileTool = HubTool & {
  type: "template" | "handbook";
  description: string;
  /** What is inside, one line each. */
  inside: string[];
  /** Subdomain of the matching demo (content/products.ts), or null. */
  demo: string | null;
  pictures: HubPicture[];
  file: { extension: "xlsx" | "pdf"; bytes: number };
};

/** What the page of a buyer's personal link may say. */
export type HubLink = {
  state: "ready" | "used" | "expired" | "refunded";
  /** The order number. */
  number: string;
  title: string;
  expiresAt: string;
  /** Downloads left. */
  left: number;
};
