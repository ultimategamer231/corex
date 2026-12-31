// The lists a device needs for its forms without internet: exactly what this person's own forms
// show with internet, and nothing more (FIN-40).
import type { Labels } from "@/components/labels/fields";
import type { MoneyPlace } from "@/components/money/fields";
import type { Choice } from "@/components/money/options";
import type { PaperData } from "../document";
import type { CounterpartyRow } from "../finance";
import type { KnownRate } from "../rates";
import type { PartId } from "../parts";
import type { Item, SellingSettings } from "../selling";
import type { Tax } from "../tax-rates";

export type ListContact = Omit<CounterpartyRow, "note" | "active">;
type Named = [id: string, name: string];
export type OpenBill = {
  id: string;
  contact: string;
  name: string;
  currency: string;
  open: number;
  due: string;
};
export type Lists = {
  me: {
    id: string;
    name: string;
    roles: string[];
    sell: boolean;
    buy: boolean;
    hidden?: PartId[];
    /** May count the goods. */
    stock?: boolean;
  };
  org: { name: string; place: string | null };
  country: string;
  /** What kind of organisation: a report has another name for an NGO. Not in the lists of an older version. */
  kind?: string;
  timezone: string;
  main: string;
  maxMb: number;
  currencies: string[];
  rates: KnownRate[];
  /** Cash boxes, banks and mobile money, and for the office what staff hold. */
  places: MoneyPlace[];
  usual: string;
  earned: Choice[];
  spent: Choice[];
  taxes: Tax[];
  contacts: ListContact[];
  items: Item[];
  /** For people who may sell. */
  selling: null | {
    settings: Pick<SellingSettings, "tax_rounding" | "prices_with_tax" | "pay_days">;
    categories: Choice[];
    open: OpenBill[];
    paper: Omit<PaperData, "buyer">;
    logo: string | null;
  };
  /** Projects and branches to choose. Not in the lists of an older version. */
  labels?: Labels;
  /** For people who write down hours: who can be chosen, or null for only their own. */
  hours?: null | { people: Choice[] | null };
  buying: null | { rounding: "invoice" | "line"; categories: Choice[]; goods: Choice[] };
  /** Cash boxes with what the books say, for the office. */
  boxes: { id: string; name: string; currency: string; books: number }[];
  /** For the office: names in the reports that no form offers any more. */
  others: null | { contacts: Named[]; items: Named[] };
};
