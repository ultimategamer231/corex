// Money in any currency (docs/finance-plan.md, FIN-15 and FIN-16). `money.ts` stays as it is
// for the products that work in USD and LRD only. The same rules are in SQL in
// packages/db/finance/migrations/0002_books.sql, and one test runs both against each other.
import { MoneyError } from "./money";

type CurrencyInfo = { code: string; decimals: number; name: string; symbol: string };

/** ISO 4217, without funds and metals: code, decimals, name, and a symbol where it is clear. */
const LIST: [code: string, decimals: number, name: string, symbol?: string][] = [
  ["AED", 2, "UAE dirham"],
  ["AFN", 2, "Afghan afghani"],
  ["ALL", 2, "Albanian lek"],
  ["AMD", 2, "Armenian dram"],
  ["AOA", 2, "Angolan kwanza"],
  ["ARS", 2, "Argentine peso"],
  ["AUD", 2, "Australian dollar"],
  ["AWG", 2, "Aruban florin"],
  ["AZN", 2, "Azerbaijani manat"],
  ["BAM", 2, "Bosnia and Herzegovina mark"],
  ["BBD", 2, "Barbados dollar"],
  ["BDT", 2, "Bangladeshi taka"],
  ["BHD", 3, "Bahraini dinar"],
  ["BIF", 0, "Burundian franc"],
  ["BMD", 2, "Bermudian dollar"],
  ["BND", 2, "Brunei dollar"],
  ["BOB", 2, "Bolivian boliviano"],
  ["BRL", 2, "Brazilian real"],
  ["BSD", 2, "Bahamian dollar"],
  ["BTN", 2, "Bhutanese ngultrum"],
  ["BWP", 2, "Botswana pula"],
  ["BYN", 2, "Belarusian ruble"],
  ["BZD", 2, "Belize dollar"],
  ["CAD", 2, "Canadian dollar"],
  ["CDF", 2, "Congolese franc"],
  ["CHF", 2, "Swiss franc"],
  ["CLP", 0, "Chilean peso"],
  ["CNY", 2, "Chinese yuan"],
  ["COP", 2, "Colombian peso"],
  ["CRC", 2, "Costa Rican colon"],
  ["CUP", 2, "Cuban peso"],
  ["CVE", 2, "Cape Verdean escudo"],
  ["CZK", 2, "Czech koruna"],
  ["DJF", 0, "Djiboutian franc"],
  ["DKK", 2, "Danish krone"],
  ["DOP", 2, "Dominican peso"],
  ["DZD", 2, "Algerian dinar"],
  ["EGP", 2, "Egyptian pound"],
  ["ERN", 2, "Eritrean nakfa"],
  ["ETB", 2, "Ethiopian birr"],
  ["EUR", 2, "Euro", "€"],
  ["FJD", 2, "Fijian dollar"],
  ["FKP", 2, "Falkland Islands pound"],
  ["GBP", 2, "British pound", "£"],
  ["GEL", 2, "Georgian lari"],
  ["GHS", 2, "Ghanaian cedi", "GH₵"],
  ["GIP", 2, "Gibraltar pound"],
  ["GMD", 2, "Gambian dalasi"],
  ["GNF", 0, "Guinean franc"],
  ["GTQ", 2, "Guatemalan quetzal"],
  ["GYD", 2, "Guyanese dollar"],
  ["HKD", 2, "Hong Kong dollar"],
  ["HNL", 2, "Honduran lempira"],
  ["HTG", 2, "Haitian gourde"],
  ["HUF", 2, "Hungarian forint"],
  ["IDR", 2, "Indonesian rupiah"],
  ["ILS", 2, "Israeli shekel"],
  ["INR", 2, "Indian rupee", "₹"],
  ["IQD", 3, "Iraqi dinar"],
  ["IRR", 2, "Iranian rial"],
  ["ISK", 0, "Icelandic krona"],
  ["JMD", 2, "Jamaican dollar"],
  ["JOD", 3, "Jordanian dinar"],
  ["JPY", 0, "Japanese yen", "¥"],
  ["KES", 2, "Kenyan shilling", "KSh"],
  ["KGS", 2, "Kyrgyzstani som"],
  ["KHR", 2, "Cambodian riel"],
  ["KMF", 0, "Comorian franc"],
  ["KPW", 2, "North Korean won"],
  ["KRW", 0, "South Korean won"],
  ["KWD", 3, "Kuwaiti dinar"],
  ["KYD", 2, "Cayman Islands dollar"],
  ["KZT", 2, "Kazakhstani tenge"],
  ["LAK", 2, "Lao kip"],
  ["LBP", 2, "Lebanese pound"],
  ["LKR", 2, "Sri Lankan rupee"],
  ["LRD", 2, "Liberian dollar", "L$"],
  ["LSL", 2, "Lesotho loti"],
  ["LYD", 3, "Libyan dinar"],
  ["MAD", 2, "Moroccan dirham"],
  ["MDL", 2, "Moldovan leu"],
  ["MGA", 2, "Malagasy ariary"],
  ["MKD", 2, "Macedonian denar"],
  ["MMK", 2, "Myanmar kyat"],
  ["MNT", 2, "Mongolian tugrik"],
  ["MOP", 2, "Macanese pataca"],
  ["MRU", 2, "Mauritanian ouguiya"],
  ["MUR", 2, "Mauritian rupee"],
  ["MVR", 2, "Maldivian rufiyaa"],
  ["MWK", 2, "Malawian kwacha"],
  ["MXN", 2, "Mexican peso"],
  ["MYR", 2, "Malaysian ringgit"],
  ["MZN", 2, "Mozambican metical"],
  ["NAD", 2, "Namibian dollar"],
  ["NGN", 2, "Nigerian naira", "₦"],
  ["NIO", 2, "Nicaraguan cordoba"],
  ["NOK", 2, "Norwegian krone"],
  ["NPR", 2, "Nepalese rupee"],
  ["NZD", 2, "New Zealand dollar"],
  ["OMR", 3, "Omani rial"],
  ["PAB", 2, "Panamanian balboa"],
  ["PEN", 2, "Peruvian sol"],
  ["PGK", 2, "Papua New Guinean kina"],
  ["PHP", 2, "Philippine peso"],
  ["PKR", 2, "Pakistani rupee"],
  ["PLN", 2, "Polish zloty"],
  ["PYG", 0, "Paraguayan guarani"],
  ["QAR", 2, "Qatari riyal"],
  ["RON", 2, "Romanian leu"],
  ["RSD", 2, "Serbian dinar"],
  ["RUB", 2, "Russian ruble"],
  ["RWF", 0, "Rwandan franc"],
  ["SAR", 2, "Saudi riyal"],
  ["SBD", 2, "Solomon Islands dollar"],
  ["SCR", 2, "Seychelles rupee"],
  ["SDG", 2, "Sudanese pound"],
  ["SEK", 2, "Swedish krona"],
  ["SGD", 2, "Singapore dollar"],
  ["SHP", 2, "Saint Helena pound"],
  ["SLE", 2, "Sierra Leonean leone", "Le"],
  ["SOS", 2, "Somali shilling"],
  ["SRD", 2, "Surinamese dollar"],
  ["SSP", 2, "South Sudanese pound"],
  ["STN", 2, "Sao Tome and Principe dobra"],
  ["SYP", 2, "Syrian pound"],
  ["SZL", 2, "Swazi lilangeni"],
  ["THB", 2, "Thai baht"],
  ["TJS", 2, "Tajikistani somoni"],
  ["TMT", 2, "Turkmenistani manat"],
  ["TND", 3, "Tunisian dinar"],
  ["TOP", 2, "Tongan paanga"],
  ["TRY", 2, "Turkish lira"],
  ["TTD", 2, "Trinidad and Tobago dollar"],
  ["TWD", 2, "New Taiwan dollar"],
  ["TZS", 2, "Tanzanian shilling"],
  ["UAH", 2, "Ukrainian hryvnia"],
  ["UGX", 0, "Ugandan shilling"],
  ["USD", 2, "US dollar", "US$"],
  ["UYU", 2, "Uruguayan peso"],
  ["UZS", 2, "Uzbekistani som"],
  ["VES", 2, "Venezuelan bolivar"],
  ["VND", 0, "Vietnamese dong"],
  ["VUV", 0, "Vanuatu vatu"],
  ["WST", 2, "Samoan tala"],
  ["XAF", 0, "Central African CFA franc"],
  ["XCD", 2, "East Caribbean dollar"],
  ["XCG", 2, "Caribbean guilder"],
  ["XOF", 0, "West African CFA franc"],
  ["XPF", 0, "CFP franc"],
  ["YER", 2, "Yemeni rial"],
  ["ZAR", 2, "South African rand", "R"],
  ["ZMW", 2, "Zambian kwacha"],
  ["ZWG", 2, "Zimbabwe gold"],
];

export const ALL_CURRENCIES: readonly CurrencyInfo[] = LIST.map(
  ([code, decimals, name, symbol]) => ({ code, decimals, name, symbol: symbol ?? code }),
);
const BY_CODE = new Map(ALL_CURRENCIES.map((c) => [c.code, c]));

/** The largest amount in minor units: a whole number that JavaScript still holds exactly. */
export const MAX_MINOR = 9_007_199_254_740_991n;

export function isAnyCurrency(code: string): boolean {
  return BY_CODE.has(code);
}

export function currencyInfo(code: string): CurrencyInfo {
  const info = BY_CODE.get(code);
  if (!info) throw new MoneyError(`Unknown currency ${code}`);
  return info;
}

function checked(minor: bigint): bigint {
  if (minor > MAX_MINOR || minor < -MAX_MINOR) throw new MoneyError("The amount is too large");
  return minor;
}

/** How a country writes numbers. */
export type NumberStyle = { thousands: string; decimal: string };
export const POINT: NumberStyle = { thousands: ",", decimal: "." };

/**
 * "1,250.50" as minor units of `code`. More decimals than the currency has are refused
 * instead of rounded, and so is a sign for thousands at another place ("12,50"), so nobody
 * books something else than they typed.
 */
export function parseAmount(input: string, code: string, style: NumberStyle = POINT): bigint {
  const { decimals } = currencyInfo(code);
  // Where thousands are parted by a space, people type an ordinary one, or none at all.
  const spaced = /\s/.test(style.thousands);
  const [grouped = "", fraction = "", ...rest] = input.trim().split(style.decimal);
  const groups = grouped.split(spaced ? /\s/ : style.thousands);
  // 1,250,000 and 12,50,000: the last group has three digits, those before it two or three.
  const right = groups.every((g, i) =>
    i === 0 ? /^-?\d+$/.test(g) : i === groups.length - 1 ? /^\d{3}$/.test(g) : /^\d{2,3}$/.test(g),
  );
  const whole = right ? groups.join("") : "";
  if (rest.length > 0 || !/^-?\d+$/.test(whole) || !/^\d*$/.test(fraction)) {
    throw new MoneyError(`"${input}" is not an amount`);
  }
  if (fraction.length > decimals) {
    throw new MoneyError(
      decimals === 0 ? `${code} has no decimals` : `${code} has at most ${decimals} decimals`,
    );
  }
  const negative = whole.startsWith("-");
  const digits = BigInt(whole.replace("-", "") + fraction.padEnd(decimals, "0"));
  return checked(negative ? -digits : digits);
}

/** "1,250.50" for 125050 US cents, without the currency. */
export function amountText(
  minor: bigint | number,
  code: string,
  style: NumberStyle = POINT,
): string {
  const { decimals } = currencyInfo(code);
  const value = BigInt(minor);
  const digits = (value < 0n ? -value : value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, style.thousands);
  return `${value < 0n ? "-" : ""}${grouped}${decimals > 0 ? style.decimal + fraction : ""}`;
}

/** "US$1,250.50", "KWD 1,250.500", "-L$5.00". */
export function formatAmount(
  minor: bigint | number,
  code: string,
  style: NumberStyle = POINT,
): string {
  const { symbol } = currencyInfo(code);
  const text = amountText(minor, code, style);
  const negative = text.startsWith("-");
  // A symbol of letters only needs a space before the number.
  const gap = /^[A-Za-z]{2,}$/.test(symbol) ? "\u00a0" : "";
  return `${negative ? "-" : ""}${symbol}${gap}${negative ? text.slice(1) : text}`;
}

/** "12.50" as an exact fraction of whole numbers. */
function fraction(value: string): { units: bigint; scale: bigint } {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new MoneyError(`"${value}" is not a positive decimal number`);
  const rest = match[2] ?? "";
  return { units: BigInt(`${match[1]}${rest}`), scale: 10n ** BigInt(rest.length) };
}

/** numerator / denominator, half away from zero. The denominator is above zero. */
export function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const n = numerator < 0n ? -numerator : numerator;
  const rounded = (2n * n + denominator) / (2n * denominator);
  return numerator < 0n ? -rounded : rounded;
}

/**
 * A rate the way people say it. `divides: false`: one unit of the foreign currency is `rate`
 * units of the main one. `divides: true`: one unit of the main currency is `rate` units of
 * the foreign one ("184.50 Liberian dollars for one US dollar"). Keeping the spoken number
 * loses nothing; turning it around would.
 */
export type Rate = { rate: string; divides: boolean };

/** An amount in another currency at a rate, rounded once, half away from zero. */
export function convertAmount(minor: bigint | number, from: string, to: string, r: Rate): bigint {
  const value = BigInt(minor);
  if (from === to) return value;
  const { units, scale } = fraction(r.rate);
  if (units === 0n) throw new MoneyError("The exchange rate must be greater than zero");
  const up = 10n ** BigInt(currencyInfo(to).decimals);
  const down = 10n ** BigInt(currencyInfo(from).decimals);
  return checked(
    r.divides
      ? divideRounded(value * scale * up, units * down)
      : divideRounded(value * units * up, scale * down),
  );
}

/** Quantity times price ("1.5" at 2,250), rounded once, half away from zero. */
export function multiplyAmount(minor: bigint | number, quantity: string): bigint {
  const { units, scale } = fraction(quantity);
  return checked(divideRounded(BigInt(minor) * units, scale));
}

/** A percentage of an amount ("13", "7.5"), rounded once, half away from zero. */
export function percentOf(minor: bigint | number, percent: string): bigint {
  const { units, scale } = fraction(percent);
  return checked(divideRounded(BigInt(minor) * units, scale * 100n));
}

/**
 * Divides a total over parts so that the parts always add up to it (FIN-16). Every part is
 * rounded down, then the leftover units go one by one to the parts that lost most. When two
 * lost the same, the first one gets it.
 */
export function splitAmount(
  total: bigint | number,
  weights: readonly (bigint | number)[],
): bigint[] {
  const value = BigInt(total);
  const w = weights.map(BigInt);
  if (w.some((x) => x < 0n)) throw new MoneyError("A part cannot be negative");
  const sum = w.reduce((a, b) => a + b, 0n);
  if (sum === 0n) {
    if (value === 0n) return w;
    throw new MoneyError("There is nothing to divide the amount over");
  }
  const abs = value < 0n ? -value : value;
  const parts = w.map((x) => (abs * x) / sum);
  let left = abs - parts.reduce((a, b) => a + b, 0n);
  const lost = w
    .map((x, i) => ({ i, rest: (abs * x) % sum }))
    .sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1));
  for (const { i } of lost) {
    if (left === 0n) break;
    parts[i] = (parts[i] ?? 0n) + 1n;
    left -= 1n;
  }
  return value < 0n ? parts.map((p) => -p) : parts;
}
