// How the built-in assistant reads a question. English as people type it on a phone:
// no capitals or apostrophes, and small typing mistakes in long words.
import type { Allergen, MenuItem } from "../menu";

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f’'`]/g, "")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/[^a-z0-9$. ]/g, " ")
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function singular(word: string): string {
  if (word.length <= 3 || word.endsWith("ss")) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|x|o)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** Words that never point at one item. */
const COMMON = new Set(
  (
    "a an the and or with without of in on at to for from by is are was be do does did have has had can could " +
    "will would should may i im ive me my we us our you your it its this that these those them they he she what " +
    "whats which who how much many when where why there here any some something anything nothing everything all " +
    "one two three no not dont cant doesnt isnt want need like love get got give take make made eat eating drink " +
    "drinking food dish dishes item items menu order ordering please thanks today tonight now day morning evening " +
    "every good great nice best better more less most very really too also just only about than then so if up " +
    "served serve comes come fresh homemade house our own special classic tender golden rich light hot cold warm " +
    "big small large little half whole full extra side sides plate plates bowl cup glass slow cooked thin crispy " +
    "loaded spicy mild sweet style local traditional sell offer show tell know help allergy allergic contain " +
    "contains free price prices cost costs cheap cheapest expensive dollars dollar usd lrd recommend suggest try " +
    "go goes well first second last other another else kind type new old popular service services product products"
  ).split(" "),
);

/** What people call things that the menu may name differently. */
const SAME: Record<string, string[]> = {
  fry: ["chip"],
  chip: ["fry"],
  hamburger: ["burger"],
  cheeseburger: ["burger"],
  lager: ["beer"],
  soda: ["coke", "cola", "fanta", "sprite", "soft"],
  prawn: ["shrimp"],
  shrimp: ["prawn"],
  fufu: ["foofoo"],
  cassave: ["cassava"],
  potatoe: ["potato"],
  kanyah: ["kanya"],
  veggie: ["vegetable"],
  haircut: ["cut"],
  trim: ["cut"],
};

export function contentWords(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((w) => w.length > 2 && !COMMON.has(w) && !/\d/.test(w))
    .map(singular)
    .filter((w) => !COMMON.has(w));
}

/** The same word, or one typing mistake apart in a word of five letters or more. */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0])
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const left = a.length - i - j;
  const right = b.length - i - j;
  if (left <= 1 && right <= 1) return true;
  // Two letters swapped: "plantian".
  return left === 2 && right === 2 && a[i] === b[i + 1] && a[i + 1] === b[i];
}

const mentions = (asked: string[], word: string) =>
  asked.some((q) => same(q, word) || SAME[q]?.some((s) => singular(s) === word));

/** Items whose names the question uses; the closest matches only. */
export function namedItems(question: string, menu: MenuItem[]): MenuItem[] {
  const asked = [...new Set(contentWords(question))];
  if (asked.length === 0) return [];
  const best = (words: (item: MenuItem) => string[]) => {
    const scored = menu.map((item) => {
      const own = [...new Set(words(item))];
      return { item, hits: own.filter((w) => mentions(asked, w)).length, of: own.length };
    });
    const most = Math.max(0, ...scored.map((s) => s.hits));
    if (most === 0) return [];
    const top = scored.filter((s) => s.hits === most);
    // Every word of the name was typed: that one is meant, not its longer neighbours.
    const exact = top.filter((s) => s.hits === s.of);
    return (exact.length > 0 && most > 1 ? exact : top).map((s) => s.item);
  };
  const byName = best((item) => contentWords(item.name));
  return byName.length > 0 ? byName : best((item) => contentWords(item.description ?? ""));
}

const NUTS = /\b(nuts?|cashews?|almonds?|walnuts?|hazelnuts?|pistachios?)\b/;
const ALLERGEN_WORDS: [Allergen, RegExp][] = [
  ["gluten", /\b(gluten|wheat|celiac|coeliac)\b/],
  ["dairy", /\b(dairy|lactose|milk|cheese|butter|cream)\b/],
  ["egg", /\beggs?\b/],
  ["peanut", /\b(peanuts?|groundnuts?|ground ?peas?)\b/],
  ["peanut", NUTS],
  ["nuts", NUTS],
  ["fish", /\b(fish|seafood|sea food)\b/],
  ["shellfish", /\b(shellfish|seafood|sea food|shrimps?|prawns?|crabs?|crawfish|lobsters?)\b/],
  ["sesame", /\bsesame\b/],
  ["soy", /\b(soy|soya|tofu)\b/],
];
const ALLERGY = /\b(allerg\w*|intoleran\w*|celiac|coeliac|anaphyla\w*|react(s|ion)? to|epipen)\b/;
/** Words that always ask about an allergen, whatever stands around them. */
const ALWAYS = /\b(gluten|wheat|dairy|lactose)\b/;
const AVOIDS =
  /\b(free|contains?|without|safe|avoid|cant (eat|have|take|drink)|cannot (eat|have)|dont (eat|take|drink)|does not|not eat|no|any .* in|is there .* in|have .* in|has .* in|made with|made of|inside)\b/;

export type AllergyQuestion = { allergens: Allergen[]; rest: string };

/**
 * The allergens a question is about, or null when it is not such a question. "Do you have
 * fish?" asks for a dish; "no fish" and "is there fish in it" ask about the allergen.
 * An allergy to something the menu does not track gives an empty list.
 */
export function allergyQuestion(question: string): AllergyQuestion | null {
  const q = normalize(question);
  // "Palm butter" is a dish, not dairy.
  const read = q
    .replace(/\b(palm|cocoa|shea) butter\b/g, " ")
    .replace(/\bpeanut butter\b/g, "peanut");
  const serious = ALLERGY.test(q);
  if (!serious && !ALWAYS.test(read) && !AVOIDS.test(read)) return null;
  const allergens = [
    ...new Set(ALLERGEN_WORDS.filter(([, words]) => words.test(read)).map(([a]) => a)),
  ];
  if (allergens.length === 0 && !serious) return null;
  const rest = ALLERGEN_WORDS.reduce(
    (text, [, words]) => text.replace(new RegExp(words.source, "g"), " "),
    q,
  );
  return { allergens, rest: q.includes("palm butter") ? `${rest} palm butter` : rest };
}

/** The most the guest wants to pay, in whole cents. */
export function budget(question: string): number | null {
  const q = normalize(question);
  const found =
    /\b(?:under|below|less than|up to|at most|max|maximum|within|budget(?: is| of)?|only(?: have)?|i have|ive got|i got|got|for|with)\s*(?:\$|usd|lrd|ld|l\$)?\s*(\d+(?:\.\d{1,2})?)\s*(\$|usd|lrd|ld|dollars?|bucks)?/.exec(
      q,
    ) ?? /(?:^| )\$\s*(\d+(?:\.\d{1,2})?)( )?/.exec(q);
  if (!found?.[1]) return null;
  // "for 2" and "I have 3 kids" are people, not money.
  const money = Boolean(found[2]?.trim()) || /\$/.test(found[0]);
  const clear = /\b(under|below|less than|up to|at most|max|maximum|within|budget)\b/.test(
    found[0],
  );
  if (!money && !clear) return null;
  const minor = Math.round(Number(found[1]) * 100);
  return minor > 0 ? minor : null;
}

const COUNT: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/** How many people share the budget: "two people", "for 2", "the four of us". */
export function peopleIn(question: string): number {
  const q = normalize(question);
  const found =
    /\b(\d|two|three|four|five|six) (?:people|persons|of us|guests|adults|friends)\b/.exec(q) ??
    /\bfor (\d|two|three|four|five|six)\b(?! ?(?:\d|\$|usd|lrd|ld|dollars?|bucks))/.exec(q);
  const people = COUNT[found?.[1] ?? ""] ?? Number(found?.[1] ?? 1);
  return people >= 1 ? people : 1;
}

const COURSES: [RegExp, RegExp][] = [
  [/\b(starters?|appeti[sz]ers?|small plates?)\b/, /starter|appeti|small plate/i],
  [/\b(sides?|side dish(es)?|snacks?)\b/, /side|snack|starter|appeti/i],
  [/\b(mains?|main course|entrees?|dinner|lunch|meals?)\b/, /main|entree|dinner|lunch|meal/i],
  [/\b(breakfast|brunch)\b/, /breakfast|brunch/i],
  [/\b(desserts?|sweets|something sweet|puddings?)\b/, /dessert|sweet|pudding|cake/i],
  [
    /\b(drinks?|beverages?|thirsty|juices?|cocktails?|wines?|beers?|alcohol|alcoholic)\b/,
    /drink|beverage|juice|beer|wine|cocktail|coffee|tea|\bbar\b/i,
  ],
];

/** The sections a question asks for, by their own name or by what people call them. */
export function askedSections(question: string, sections: string[]): string[] {
  const q = normalize(question);
  const words = new Set(q.split(" ").map(singular));
  const own = sections.filter((s) =>
    normalize(s)
      .split(" ")
      .filter((w) => w.length > 2 && w !== "and" && w !== "the")
      .some((w) => words.has(singular(w))),
  );
  const called = COURSES.filter(([asked]) => asked.test(q)).flatMap(([, name]) =>
    sections.filter((s) => name.test(s)),
  );
  return [...new Set([...own, ...called])];
}

const LEFT_OUT =
  /\b(?:no|without|avoid|except|hate|dont (?:eat|like|want|take)|cant (?:eat|have)|not a fan of)\s+(?:any\s+|the\s+)?([a-z]+)(?:\s+(?:or|and)\s+([a-z]+))?/g;

/** Things the guest leaves out, other than allergens: "no beef", "I don't eat pork". */
export function leftOut(question: string): string[] {
  const out: string[] = [];
  for (const match of normalize(question).matchAll(LEFT_OUT))
    for (const word of [match[1], match[2]])
      if (word && word.length > 2 && !COMMON.has(word)) out.push(singular(word));
  return out;
}

/** The question without them, so "without beef" does not name the beef dishes. */
export const withoutLeftOut = (question: string) => normalize(question).replace(LEFT_OUT, " ");

export const includesWord = (item: MenuItem, word: string) =>
  contentWords(`${item.name} ${item.description ?? ""}`).some((w) => same(w, word));
