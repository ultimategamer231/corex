import "server-only";
import { createHash } from "node:crypto";
import { rows, selectAll } from "@corex/product/queries";
import { loadBillBasics } from "../bill-form";
import { getBusiness, getRates, getShow } from "../business";
import { mayBuy } from "../buying";
import { logoData } from "../documents";
import { loadAccounts, loadCounterparties } from "../finance";
import { hoursAccess } from "../hours-access";
import { invoiceName } from "../invoice-name";
import { loadLook } from "../look";
import { loadMoneyChoices, loadPlaces, usualPlace } from "../money-forms";
import { getSettings } from "../org";
import type { PayDetail } from "../document";
import { hasAnyRole, MANAGER } from "../roles";
import { loadCurrencies, loadSaleBasics } from "../sale-form";
import { hiddenParts, partState } from "../parts";
import { loadItemsLeft, maySell } from "../selling";
import type { Session } from "../session";
import { mayKeepStock } from "../stock-access";
import type { FinanceDb } from "../supabase";
import type { Lists } from "./lists";

async function sellingLists(db: FinanceDb): Promise<NonNullable<Lists["selling"]>> {
  const [basics, open, look, settings, pay] = await Promise.all([
    loadSaleBasics(db, {}),
    selectAll((from, to) =>
      db
        .from("open_invoices")
        .select(
          "id, contact_id, number, prefix, series, old_number, currency, due_date, open_minor",
        )
        .order("due_date")
        .order("id")
        .range(from, to),
    ),
    loadLook(db),
    db
      .from("settings")
      .select("org_name, address, phone, email, letterhead_text, logo_path")
      .maybeSingle()
      .then(rows),
    db
      .from("pay_details")
      .select("kind, company, holder, number, note")
      .eq("state", "confirmed")
      .order("kind")
      .order("created_at")
      .order("id")
      .then(rows),
  ]);
  const { tax_rounding, prices_with_tax, pay_days } = basics.selling;
  return {
    settings: { tax_rounding, prices_with_tax, pay_days },
    categories: basics.form.categories,
    open: open.flatMap((o) =>
      o.id && o.currency && o.contact_id
        ? [
            {
              id: o.id,
              contact: o.contact_id,
              name: invoiceName(o),
              currency: o.currency,
              open: Number(o.open_minor),
              due: o.due_date ?? "",
            },
          ]
        : [],
    ),
    paper: {
      seller: {
        name: settings?.org_name ?? "",
        address: settings?.address ?? null,
        phone: settings?.phone ?? null,
        email: settings?.email ?? null,
        tagline: settings?.letterhead_text ?? null,
        tax_number: look.tax_number,
        logo: null,
      },
      look,
      pay: pay as PayDetail[],
    },
    logo: await logoData(settings?.logo_path ?? null),
  };
}

/** Everything is read with the rights of this person, so the database decides what they get. */
export async function loadLists({ supabase, member }: Session): Promise<Lists> {
  const office = hasAnyRole(member.roles, MANAGER);
  const [business, settings, sell, buy, places, out, into, contacts, items, rates, currencies] =
    await Promise.all([
      getBusiness(),
      getSettings(),
      maySell(),
      mayBuy(),
      loadPlaces(supabase, true),
      loadMoneyChoices(supabase, "out"),
      loadMoneyChoices(supabase, "in"),
      loadCounterparties(supabase),
      loadItemsLeft(supabase),
      getRates(),
      loadCurrencies(),
    ]);
  const [usual, selling, bills, accounts, hours] = await Promise.all([
    usualPlace(supabase, member.userId, places),
    sell ? sellingLists(supabase) : null,
    buy ? getShow().then((show) => loadBillBasics(supabase, { office, show })) : null,
    office ? loadAccounts(supabase) : [],
    hoursAccess(supabase, member.roles),
  ]);
  return {
    me: {
      id: member.userId,
      name: member.displayName,
      roles: [...member.roles],
      sell,
      buy,
      hidden: await hiddenParts(),
      stock: (await partState("stock")) === "on" && (await mayKeepStock()),
    },
    org: { name: settings.orgName, place: settings.address },
    country: business.country,
    kind: business.kind,
    timezone: settings.timezone,
    main: business.main_currency,
    maxMb: out.maxMb,
    currencies,
    rates,
    places,
    usual,
    earned: into.categories,
    spent: out.categories,
    taxes: out.taxes,
    contacts: contacts
      .filter((c) => c.active)
      .map(({ id, name, type, phone, email, address, tax_number }) => ({
        id,
        name,
        type,
        phone,
        email,
        address,
        tax_number,
      })),
    items: items.filter((i) => i.active),
    selling,
    labels: out.labels,
    hours: hours.writes ? { people: hours.people } : null,
    buying: bills && {
      rounding: bills.form.rounding,
      categories: bills.form.categories,
      goods: bills.form.goods,
    },
    boxes: accounts.flatMap((a) =>
      a.active && a.type === "cash"
        ? [{ id: a.id, name: a.name, currency: a.currency, books: a.balance_minor ?? 0 }]
        : [],
    ),
    others: office
      ? {
          contacts: contacts.flatMap((c) => (c.active ? [] : [[c.id, c.name]])),
          items: items.flatMap((i) => (i.active ? [] : [[i.id, i.name]])),
        }
      : null,
  };
}

/** The same mark for the same lists, so they only travel when something in them changed. */
export const markOf = (lists: Lists) =>
  createHash("sha256").update(JSON.stringify(lists)).digest("base64url").slice(0, 22);
