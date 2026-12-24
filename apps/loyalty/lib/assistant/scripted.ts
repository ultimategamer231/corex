// The built-in assistant: it recognises what people ask at a table and builds the answer
// from the menu alone, so it cannot name a dish, price or allergen that is not on it
// (LOY-12). It answers in the public demo, whenever no live AI is connected, and always for
// allergies and for the guest's own card.
import {
  ALLERGEN_LABEL,
  hasTag,
  isDrink,
  type MenuItem,
  menuPrice,
  type Tag,
  TAG_LABEL,
} from "../menu";
import type { Reply, Setting, Topic, Turn } from "./types";
import {
  allergyQuestion,
  askedSections,
  budget,
  includesWord,
  leftOut,
  namedItems,
  normalize,
  peopleIn,
  withoutLeftOut,
} from "./words";

const SHOWN = 4;

type Diet = "vegan" | "vegetarian" | "spicy" | "mild" | "no alcohol" | "kids";
const DIET_WORDS: [Diet, RegExp][] = [
  [
    "mild",
    /\b(mild|not (too |very |so )?(spicy|hot)|no (spice|pepper)|non spicy|isnt (too )?spicy|less (spicy|pepper|hot)|without (spice|pepper)|dont (like|eat|want) (spicy|spice|pepper|hot))\b/,
  ],
  ["vegan", /\b(vegans?|plant based)\b/],
  [
    "vegetarian",
    /\b(vegetarians?|veggies?|(no|without|dont eat|not eat|dont like|cant eat|dont want) (any )?meat|meat ?(free|less))\b/,
  ],
  [
    "no alcohol",
    /\b(non alcoholic|no alcohol|without alcohol|alcohol free|soft drinks?|dont drink alcohol)\b/,
  ],
  ["kids", /\b(kids?|child|children|toddlers?|baby|son|daughter|little ones?)\b/],
  ["spicy", /\b(spicy|spiciest|hot and|fiery|with a kick|pepper(y|ish)|hottest)\b/],
];

export const suits = (item: MenuItem, diet: Diet): boolean => {
  if (diet === "mild") return !hasTag(item, "spicy");
  if (diet === "no alcohol") return !hasTag(item, "alcoholic");
  if (diet === "kids")
    return hasTag(item, "kids") || !(hasTag(item, "spicy") || hasTag(item, "alcoholic"));
  return hasTag(item, diet);
};

export function diets(q: string): Diet[] {
  const found = DIET_WORDS.filter(([, words]) => words.test(q)).map(([d]) => d);
  return found.includes("mild") ? found.filter((d) => d !== "spicy") : found;
}

export function list(parts: string[], word = "and"): string {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} ${word} ${parts.at(-1)}`;
}
const bold = (item: MenuItem) => `**${item.name}**`;
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
const NUMBER = ["No", "One", "Two", "Three", "Four"];
const ids = (items: MenuItem[]) => items.map((i) => i.id);
const popularFirst = (items: MenuItem[]) =>
  [...items].sort((a, b) => Number(hasTag(b, "popular")) - Number(hasTag(a, "popular")));
/** One line per item: price, then what it is. */
const describe = (item: MenuItem, s: Setting) =>
  `${bold(item)} is ${menuPrice(item.price_minor, s.currency)}.${item.description ? ` ${sentence(item.description)}` : ""}`;

/** Every answer about an allergy ends with this, from either assistant. */
export const confirmNote = (s: Pick<Setting, "words">) =>
  `For an allergy, please confirm with your ${s.words.staff.toLowerCase()} before you order.`;

const NEXT = /\b(what|anything|something|any|show me|got)?\s*(else|more|others?|another)\b/;
const REFERS =
  /\b(which (one|of)|it|that|this|its|thats|them|those|these|they|the (first|second|last|other) one)\b/;

type Read = {
  q: string;
  s: Setting;
  /** What the question names, or points back at with "it". */
  about: MenuItem[];
  /** True when the item is only pointed at. */
  pointed: boolean;
  /** Shown earlier in the conversation. */
  seen: Set<string>;
};

function pointedAt(q: string, history: Turn[], menu: MenuItem[]): MenuItem[] {
  if (!REFERS.test(q)) return [];
  const last = [...history].reverse().find((t) => t.items.length > 0);
  const shown = (last?.items ?? []).flatMap((id) => menu.find((m) => m.id === id) ?? []);
  if (/\bsecond one\b/.test(q)) return shown.slice(1, 2);
  if (/\blast one\b/.test(q)) return shown.slice(-1);
  if (/\b(them|those|these|they|which)\b/.test(q)) return shown;
  return shown.slice(0, 1);
}

type Found = Reply & { topic: Topic };
const say = (topic: Topic, text: string, items: MenuItem[] = []): Found => ({
  topic,
  text,
  items: ids(items),
});

/** An allergy: only what the lists say, and always the reminder. */
function allergy(read: Read, history: Turn[]): Found | null {
  const { s } = read;
  const asked = allergyQuestion(read.q);
  if (!asked) return null;
  const staff = s.words.staff.toLowerCase();
  const note = confirmNote(s);
  if (asked.allergens.length === 0)
    return say(
      "allergy",
      `The ${s.words.menu.toLowerCase()} does not track that one, so I cannot tell. Please ask your ${staff} before you order.`,
    );
  // Nobody filled in the lists yet: an empty list is not a promise.
  if (!s.menu.some((m) => m.allergens.length > 0))
    return say(
      "allergy",
      `Our ${s.words.menu.toLowerCase()} does not list allergens yet. Please ask your ${staff} before you order.`,
    );
  const names = asked.allergens.map((a) => ALLERGEN_LABEL[a].toLowerCase());
  const named = namedItems(asked.rest, s.menu);
  const about = named.length > 0 ? named : pointedAt(read.q, history, s.menu);
  if (about.length > 0 && about.length <= SHOWN) {
    const lines = about.map((item) => {
      const has = asked.allergens.filter((a) => item.allergens.includes(a));
      return has.length > 0
        ? `The ${bold(item)} contains ${list(has.map((a) => ALLERGEN_LABEL[a].toLowerCase()))}.`
        : `The ${bold(item)} has no ${list(names, "or")} on its list.`;
    });
    return say("allergy", `${lines.join(" ")} ${note}`, about);
  }
  const wanted = pool(read, asked.rest).items.filter(
    (m) => !asked.allergens.some((a) => m.allergens.includes(a)),
  );
  if (wanted.length === 0)
    return say(
      "allergy",
      `I see nothing without ${list(names, "or")} there. Please ask your ${staff} what the kitchen can do.`,
    );
  const shown = popularFirst(wanted).slice(0, SHOWN);
  return say(
    "allergy",
    `${shown.length === 1 ? "This one has" : "These have"} no ${list(names, "or")} on the list. ${note}`,
    shown,
  );
}

/** What each person may spend, in whole cents. */
function eachMay(q: string): number | null {
  const total = budget(q);
  return total === null ? null : Math.floor(total / peopleIn(q));
}

/** Items left after every limit in the question, and how to say those limits. */
function pool(read: Read, text = read.q) {
  const { s } = read;
  const q = normalize(text);
  const wants = diets(q);
  const people = peopleIn(q);
  const max = eachMay(q);
  const sections = askedSections(q, [...new Set(s.menu.map((m) => m.section))]);
  const without = leftOut(q).filter((w) => w !== "meat" && s.menu.some((m) => includesWord(m, w)));
  const onlyDrinks = wants.includes("no alcohol") && sections.length === 0;
  let items = s.menu.filter(
    (m) =>
      m.available &&
      (sections.length > 0 ? sections.includes(m.section) : isDrink(m) === onlyDrinks) &&
      wants.every((d) => suits(m, d)) &&
      (max === null || m.price_minor <= max) &&
      !without.some((w) => includesWord(m, w)),
  );
  // Dishes marked for children come before the merely mild ones.
  if (wants.includes("kids") && items.some((m) => hasTag(m, "kids")))
    items = items.filter((m) => hasTag(m, "kids"));
  return {
    items,
    wants,
    max,
    people,
    sections,
    without,
    limited: wants.length > 0 || max !== null || sections.length > 0 || without.length > 0,
  };
}

/** Things only a person at the business can answer. */
const STAFF_TOPICS: [RegExp, string][] = [
  [/\b(open|opening|close|closing|closed|hours|what time)\b/, "opening hours"],
  [/\b(book|booking|reserve|reservation|table for|appointment)\b/, "bookings"],
  [/\b(deliver|delivery|takeaway|take ?away|take ?out|to go|pick ?up)\b/, "takeaway or delivery"],
  [
    /\b(pay|payment|visa|mastercard|cash|mobile money|momo|orange money|bill|receipt|tip)\b/,
    "paying",
  ],
  [/\b(wifi|wi fi|internet|password|toilet|bathroom|restroom|parking|charger)\b/, "that"],
  [/\b(complain|complaint|manager|refund|wrong order|too long|waiting)\b/, "that"],
  [/\b(calorie|calories|nutrition|halal|kosher|organic|sugar free)\b/, "that"],
];

function aboutItems(read: Read): Found | null {
  const { q, s, about } = read;
  if (about.length === 0 || about.length > SHOWN) return null;
  const soldOut = about.filter((m) => !m.available);
  if (
    /\b(goes? (well |good )?with|go (well )?with|pair|drink with|wash (it|that) down|side for)\b/.test(
      q,
    )
  )
    return pairing(read);
  if (about.length > 1 && /\b(cheap(er|est)|costs? less)\b/.test(q)) {
    const [least] = [...about].sort((a, b) => a.price_minor - b.price_minor);
    if (least)
      return say(
        "menu",
        `The ${bold(least)} costs the least of these, ${menuPrice(least.price_minor, s.currency)}.`,
        [least],
      );
  }
  if (/\b(cheaper|less expensive)\b/.test(q)) {
    const least = Math.min(...about.map((m) => m.price_minor));
    const same = s.menu.filter(
      (m) => m.available && m.price_minor < least && isDrink(m) === isDrink(about[0] as MenuItem),
    );
    const shown = same.sort((a, b) => b.price_minor - a.price_minor).slice(0, 3);
    return shown.length > 0
      ? say("menu", `Yes, ${shown.length === 1 ? "this costs" : "these cost"} less.`, shown)
      : say("menu", `Nothing costs less than ${list(about.map(bold))}.`, about);
  }
  if (soldOut.length === about.length) {
    const other = popularFirst(
      s.menu.filter((m) => m.available && about.some((a) => a.section === m.section)),
    ).slice(0, 2);
    const names = list(about.map((m) => `the ${bold(m)}`));
    return say(
      "menu",
      `Sorry, ${names} ${about.length === 1 ? "is" : "are"} sold out today.${other.length > 0 ? ` You could try the ${list(other.map(bold), "or")} instead.` : ""}`,
      other,
    );
  }
  const wants = diets(q);
  if (wants.length > 0 && !/\bkids?|child/.test(q)) {
    const label = (d: Diet) => (d === "no alcohol" ? "alcohol-free" : d);
    const lines = about.map((m) => {
      const yes = wants.filter((d) => suits(m, d)).map(label);
      const no = wants.filter((d) => !suits(m, d));
      const parts = [
        yes.length > 0 ? `is ${list(yes)}` : "",
        no.length > 0
          ? no.includes("mild")
            ? "is spicy"
            : `is not marked as ${list(no.map(label), "or")}`
          : "",
      ].filter(Boolean);
      return `The ${bold(m)} ${parts.join(" but ")}.`;
    });
    return say("menu", lines.join(" "), about);
  }
  if (/\b(how much|price|prices|cost|costs)\b/.test(q)) {
    const lines = about.map((m) => `the ${bold(m)} is ${menuPrice(m.price_minor, s.currency)}`);
    const text = list(lines);
    return say("menu", `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, about);
  }
  const [only] = about;
  if (about.length === 1 && only) {
    const tags = (["popular", "spicy"] as Tag[]).filter((t) => hasTag(only, t));
    const extra =
      tags.length > 0 ? ` It is ${list(tags.map((t) => TAG_LABEL[t].toLowerCase()))}.` : "";
    return say("menu", `${describe(only, s)}${extra}`, about);
  }
  return say(
    "menu",
    `We have ${NUMBER[about.length]?.toLowerCase() ?? ""}: the ${list(about.map(bold))}.${soldOut.length > 0 ? ` The ${list(soldOut.map(bold))} is sold out today.` : ""}`,
    about,
  );
}

function pairing({ q, s, about, seen }: Read): Found | null {
  const [first] = about;
  if (!first) return null;
  const others = s.menu.filter((m) => m.available && !about.includes(m));
  const wantsDrink = /\bdrink|wash\b/.test(q);
  const drinks = others.filter((m) => isDrink(m) !== isDrink(first));
  const side = wantsDrink
    ? []
    : others.filter((m) => !isDrink(m) && !isDrink(first) && m.section !== first.section);
  const fresh = (items: MenuItem[]) =>
    popularFirst(items).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
  const picks = [...fresh(drinks).slice(0, wantsDrink ? 2 : 1), ...fresh(side).slice(0, 1)];
  if (picks.length === 0) return null;
  return say("menu", `With the ${bold(first)}, try the ${list(picks.map(bold), "or")}.`, picks);
}

function filtered(read: Read, exclude: Set<string>): Found | null {
  const { q, s } = read;
  const cheapest =
    /\b(cheap|cheapest|affordable|least expensive|costs? the least|lowest price|not expensive)\b/.test(
      q,
    );
  const dearest = /\b(most expensive|costs? the most|highest price)\b/.test(q);
  const found = pool(read);
  if (!found.limited && !cheapest && !dearest) return null;
  const { wants, max, people, sections, without } = found;
  const items = found.items.filter((m) => !exclude.has(m.id));
  const many = s.words.items;
  if (items.length === 0) {
    return say(
      "menu",
      exclude.size > 0
        ? "That is everything that fits. Shall I look for something different?"
        : `Nothing on our ${s.words.menu.toLowerCase()} fits all of that. Try leaving one thing out, or ask your ${s.words.staff.toLowerCase()} what they can do.`,
    );
  }
  const byPrice = [...items].sort((a, b) => a.price_minor - b.price_minor);
  if (cheapest || dearest) {
    const ordered = dearest ? byPrice.reverse() : byPrice;
    const shown = ordered.slice(0, 3);
    const [first] = shown;
    return say(
      "menu",
      first
        ? `The ${bold(first)} costs the ${dearest ? "most" : "least"}, ${menuPrice(first.price_minor, s.currency)}.${shown.length > 1 ? " Here is what comes next." : ""}`
        : "",
      shown,
    );
  }
  const shown = popularFirst(items).slice(0, sections.length > 0 && wants.length === 0 ? 6 : SHOWN);
  const words = wants.filter((d) => d === "vegan" || d === "vegetarian" || d === "spicy");
  const limits = [
    wants.includes("mild") ? "that are not spicy" : "",
    max === null
      ? ""
      : `for ${menuPrice(max, s.currency)} or less${people > 1 ? " per person" : ""}`,
    without.length > 0 ? `without ${list(without, "or")}` : "",
    wants.includes("kids") ? "for kids" : "",
    wants.includes("no alcohol") ? "without alcohol" : "",
  ].filter(Boolean);
  const [first, second] = shown;
  if (shown.length <= 2 && first) {
    const intro = `${NUMBER[shown.length]} good ${shown.length === 1 ? "choice" : "choices"}${limits.length > 0 ? ` ${limits.join(" and ")}` : ""}.`;
    return say(
      "menu",
      [intro, describe(first, s), second ? describe(second, s) : ""].filter(Boolean).join(" "),
      shown,
    );
  }
  const section = sections.length === 1 && sections[0] ? sections[0].toLowerCase() : many;
  const noun = [...words, section].join(" ");
  const all = shown.length === items.length;
  const text = all
    ? `Here are our ${noun}${limits.length > 0 ? ` ${limits.join(" and ")}` : ""}.`
    : `Here are ${shown.length} of our ${items.length} ${noun}${limits.length > 0 ? ` ${limits.join(" and ")}` : ""}.`;
  const top = first && hasTag(first, "popular") ? ` The ${bold(first)} is a favourite.` : "";
  return say("menu", `${text}${top}`, shown);
}

/** One from each part of the menu, the popular ones first. */
function picks({ s, seen }: Read): MenuItem[] {
  const chosen = new Map<string, MenuItem>();
  for (const item of popularFirst(s.menu.filter((m) => m.available && !seen.has(m.id))))
    if (!chosen.has(item.section)) chosen.set(item.section, item);
  return s.menu.filter((m) => chosen.get(m.section) === m).slice(0, 3);
}

export function scripted(question: string, history: Turn[], s: Setting): Found {
  const q = normalize(question);
  const staff = s.words.staff.toLowerCase();
  const menuWord = s.words.menu.toLowerCase();
  const seen = new Set(history.flatMap((t) => t.items));
  const read: Read = { q, s, about: [], pointed: false, seen };
  const help = say(
    "other",
    `I can tell you what is on our ${menuWord}, what it costs and what is in it. Try "What do you recommend?" or "What can I get for ${menuPrice(1000, s.currency)}?"`,
  );
  if (!q || s.menu.length === 0) return help;

  const allergies = allergy(read, history);
  if (allergies) return allergies;

  if (
    s.card &&
    /\b(my (card|stamps?|rewards?|discount|code|points)|stamp card|stamps?|how many (more )?(visits|stamps)|loyalty|discount|half price|reward)\b/.test(
      q,
    )
  )
    return say("card", s.card);

  const short = q.split(" ").length <= 5;
  if (short && /^(hi|hello|hey|good (morning|afternoon|evening)|greetings)\b/.test(q))
    return say("other", `Hello, and welcome to ${s.orgName}. What are you in the mood for?`);
  if (
    short &&
    /^(thanks|thank you|thx|cheers|great|perfect|ok|okay|nice|cool|bye|goodbye)\b/.test(q)
  )
    return say("other", "You are welcome. Ask me any time.");
  if (/\b(who|what) are you\b|\bare you (a |an )?(bot|robot|ai|human|real|person)\b/.test(q))
    return say(
      "other",
      `I am the ${menuWord} assistant of ${s.orgName}, a computer program. I answer from our ${menuWord}, and your ${staff} can help with everything else.`,
    );

  const named = namedItems(withoutLeftOut(q), s.menu);
  read.about = named.length > 0 ? named : pointedAt(q, history, s.menu);
  read.pointed = named.length === 0;

  // "Anything else?" repeats the last question that had an answer, without what was shown.
  if (short && read.about.length === 0 && NEXT.test(q)) {
    const last = [...history].reverse().find((t) => t.items.length > 0);
    if (last) {
      const again = filtered({ ...read, q: normalize(last.question) }, seen);
      if (again) return again;
      const more = picks(read);
      if (more.length > 0) return say("menu", "You could also try these.", more);
    }
  }

  // A limit in the question ("chicken under $10") narrows what was named.
  const narrowed = eachMay(q);
  if (narrowed !== null && read.about.length > 0 && !read.pointed) {
    const fits = read.about.filter((m) => m.available && m.price_minor <= narrowed);
    if (fits.length > 0) read.about = fits;
  }
  const item = aboutItems(read);
  if (item) return item;
  if (read.about.length > SHOWN) {
    const shown = popularFirst(read.about.filter((m) => m.available)).slice(0, SHOWN);
    if (shown.length > 0) return say("menu", "Here is what we have.", shown);
  }

  const topic = STAFF_TOPICS.find(([words]) => words.test(q));
  if (topic)
    return say(
      "other",
      `I only know the ${menuWord}. Your ${staff} can help you with ${topic[1]}.`,
    );

  if (/\b(whole|full|entire) (menu|list)\b|\b(see|show me|whats on) (the |your )?menu\b/.test(q)) {
    const sections = [...new Set(s.menu.map((m) => m.section.toLowerCase()))];
    return say("menu", `We have ${list(sections)}. Which would you like to see?`);
  }

  const limited = filtered(read, new Set());
  if (limited) return limited;

  if (
    /\b(recommend\w*|suggest\w*|best|should i|try|popular|favou?rite|special\w*|signature|good here|hungry|whats good|choose|decide|i want|i feel like|in the mood|surprise me|light|healthy)\b/.test(
      q,
    )
  ) {
    const chosen = picks(read);
    if (chosen.length > 0)
      return say(
        "menu",
        `I would go for the ${list(chosen.map(bold))}. Tell me your budget or what you do not eat, and I can narrow it down.`,
        chosen,
      );
  }
  if (/\b(do|does|have|got|sell|serve|any|is there|are there|can i get|can i have)\b/.test(q)) {
    const chosen = popularFirst(s.menu.filter((m) => m.available && !isDrink(m))).slice(0, 2);
    return say(
      "other",
      `I do not see that on our ${menuWord}.${chosen.length > 0 ? ` People often choose the ${list(chosen.map(bold), "or")}.` : ""}`,
      chosen,
    );
  }
  return help;
}

/** Two questions to press next, never one that was just asked. */
export function suggestions(reply: Reply, asked: string[], s: Setting): string[] {
  const shown = s.menu.filter((m) => reply.items.includes(m.id));
  const food = s.menu.some((m) => m.allergens.length > 0 || hasTag(m, "spicy"));
  const sections = new Set(shown.map((m) => m.section));
  const next = s.menu.find((m) => m.available && !sections.has(m.section) && !isDrink(m));
  const all = [
    ...(food && s.menu.some((m) => hasTag(m, "kids")) ? ["Something for kids"] : []),
    "What do you recommend?",
    ...(food ? ["What is not spicy?"] : []),
    ...(next ? [`Show me the ${next.section.toLowerCase()}`] : []),
    "What costs the least?",
  ];
  const before = new Set(asked.map(normalize));
  const left = all.filter((a) => !before.has(normalize(a)));
  const pair = shown.length > 0 && food && !before.has("what goes with it");
  // Different ones each time, so the conversation does not repeat itself.
  const turn = Math.max(0, asked.length - 1);
  const rotated = left.map((_, i) => left[(i + turn) % left.length] ?? "");
  return [...(pair ? ["What goes with it?"] : []), ...rotated].slice(0, 2);
}
