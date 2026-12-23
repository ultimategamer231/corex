// The menu, or price list, that guests read and the assistant answers from.
import { type Currency, formatMoney } from "@corex/core/money";
import type { BusinessKind } from "./business";

export const TAG_LABEL = {
  popular: "Popular",
  spicy: "Spicy",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  "gluten-free": "Gluten-free",
  kids: "Good for kids",
  alcoholic: "Alcoholic",
} as const;
export type Tag = keyof typeof TAG_LABEL;
export const TAGS = Object.keys(TAG_LABEL) as Tag[];

export const ALLERGEN_LABEL = {
  gluten: "Gluten",
  dairy: "Dairy",
  egg: "Egg",
  peanut: "Peanut",
  nuts: "Other nuts",
  fish: "Fish",
  shellfish: "Shellfish",
  sesame: "Sesame",
  soy: "Soy",
} as const;
export type Allergen = keyof typeof ALLERGEN_LABEL;
export const ALLERGENS = Object.keys(ALLERGEN_LABEL) as Allergen[];

export type MenuItem = {
  id: string;
  section: string;
  name: string;
  description: string | null;
  price_minor: number;
  tags: string[];
  allergens: string[];
  /** False while it is sold out. */
  available: boolean;
};

/** Diets and allergens are asked only where food is served. */
export const servesFood = (kind: BusinessKind) =>
  kind === "restaurant" || kind === "cafe" || kind === "hotel";

export const hasTag = (item: MenuItem, tag: Tag) =>
  item.tags.includes(tag) || (tag === "vegetarian" && item.tags.includes("vegan"));

export const isDrink = (item: Pick<MenuItem, "section">) =>
  /drink|beverage|juice|beer|wine|cocktail|coffee|tea|\bbar\b/i.test(item.section);

/** "$5" or "$5.50", as a menu writes it. */
export function menuPrice(minor: number, currency: Currency): string {
  const full = formatMoney({ amountMinor: BigInt(minor), currency });
  return full.replace(/^US(?=\$)/, "").replace(/\.00$/, "");
}

/** The sections in the order they were set up, each with its items. */
export function bySection<T extends Pick<MenuItem, "section">>(items: T[]): [string, T[]][] {
  const sections = new Map<string, T[]>();
  for (const item of items) {
    const list = sections.get(item.section);
    if (list) list.push(item);
    else sections.set(item.section, [item]);
  }
  return [...sections];
}

/** "Starters, spicy, vegan": the small line under a name. */
export function detailLine(item: MenuItem): string {
  const tags = TAGS.filter(
    (t) => item.tags.includes(t) && !(t === "vegetarian" && item.tags.includes("vegan")),
  );
  return [item.section, ...tags.map((t) => TAG_LABEL[t].toLowerCase())].join(", ");
}

const NOT_VEGAN: Allergen[] = ["dairy", "egg", "fish", "shellfish"];

/** What cannot both be true, because a guest with an allergy may rely on it. */
export function contradiction(tags: readonly string[], allergens: readonly string[]) {
  const clash = (tag: Tag, against: Allergen[]) => {
    const found = tags.includes(tag) ? against.find((a) => allergens.includes(a)) : undefined;
    return found
      ? `It is marked ${TAG_LABEL[tag].toLowerCase()} and also contains ${ALLERGEN_LABEL[found].toLowerCase()}. Untick one of them.`
      : null;
  };
  return (
    clash("gluten-free", ["gluten"]) ??
    clash("vegan", NOT_VEGAN) ??
    clash("vegetarian", ["fish", "shellfish"])
  );
}
