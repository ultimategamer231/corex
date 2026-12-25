import { formatPhone, whatsappLink, whatsappNumber } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import {
  Banknote,
  BedDouble,
  CalendarDays,
  FileText,
  MessageCircle,
  Pencil,
  Percent,
  Phone,
  Plus,
  ReceiptText,
  UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { Back, Facts, Lines } from "@/components/bits";
import { CompanyFields, CompanyPays } from "@/components/company-fields";
import { FormDialog } from "@/components/form-dialog";
import { GuestPicker } from "@/components/guest-picker";
import { StateBadge } from "@/components/state-badge";
import { Cell, Head, HotelTable, WIDE } from "@/components/table";
import { demoInstance } from "@/lib/demo";
import { must } from "@/lib/action";
import { type Invoice, invoiceLooks } from "@/lib/companies";
import { monthYear, shortDay } from "@/lib/days";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { menuParts } from "@/lib/orders";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import {
  addPerson,
  closeCompany,
  removePerson,
  removePrice,
  saveCompany,
  saveCompanyPays,
  savePrice,
} from "../actions";

export const metadata: Metadata = { title: "Company" };

export default async function CompanyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  await requireFeature("companies");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const { paid } = await searchParams;
  const [
    company,
    invoices,
    stays,
    people,
    prices,
    types,
    extras,
    menu,
    payment,
    today,
    { orgName },
    { on },
  ] = await Promise.all([
    supabase.from("company_list").select("*").eq("id", id).maybeSingle().then(rows),
    selectAll((from, to) =>
      supabase
        .from("company_invoices")
        .select("*")
        .eq("company_id", id)
        .order("month", { ascending: false })
        .range(from, to),
    ),
    supabase.rpc("company_stays", { p_company: id }).then(rows),
    selectAll((from, to) =>
      supabase
        .from("company_guests")
        .select("guest_id, guests (name, phone)")
        .eq("company_id", id)
        .order("guest_id")
        .range(from, to),
    ),
    supabase
      .from("company_prices")
      .select("type_id, price_minor, until_date")
      .eq("company_id", id)
      .order("price_minor")
      .order("type_id")
      .then(rows),
    supabase.from("room_types").select("id, name, active").order("price_minor").then(rows),
    supabase.from("extras").select("id, name").eq("active", true).order("name").then(rows),
    selectAll((from, to) =>
      supabase
        .from("menu_items")
        .select("id, part")
        .eq("active", true)
        .order("position")
        .order("id")
        .range(from, to),
    ),
    paid && isUuid(paid)
      ? supabase
          .from("bill_payments")
          .select("id, bill_id, receipt, amount_minor, whole_minor, currency, state")
          .eq("id", paid)
          .maybeSingle()
          .then(rows)
      : null,
    getToday(),
    getSettings(),
    getFeatures(),
  ]);
  if (!company?.id || !company.name) notFound();
  const c = company.currency ?? "USD";
  const office = memberHas(member, OFFICE);
  const owner = memberHas(member, OWNER);
  const looks = invoiceLooks(invoices as Invoice[], today);
  const running = invoices.filter((i) => !i.sent_at);
  const here = stays.filter((s) => s.status === "in");
  const waits = invoices.filter((i) => i.sent_at && (i.balance_minor ?? 0) > 0);
  const oldest = waits.at(-1);
  const typeName = (t: string) => types.find((x) => x.id === t)?.name ?? "";
  const priced = prices.filter((p) => !p.until_date || p.until_date >= today);
  const free = types.filter((t) => t.active && !priced.some((p) => p.type_id === t.id));
  const parts = on.has("restaurant") ? menuParts(menu) : [];
  // What the page shows of a person is only who it is.
  const list = people
    .map((p) => ({ id: p.guest_id, name: p.guests.name, phone: p.guests.phone }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // The demo opens no phone and no WhatsApp: a made-up number can be somebody's real one.
  const demo = demoInstance() !== null;
  const whatsapp = on.has("whatsapp") && !demo ? whatsappNumber(company.phone) : null;
  const pays = {
    pays_room: company.pays_room ?? false,
    pays_food: company.pays_food ?? false,
    food_a_day_minor: company.food_a_day_minor,
    guest_parts: company.guest_parts ?? [],
    pays_extras: company.pays_extras ?? [],
  };
  const yes = <Badge variant="brand">Yes</Badge>;
  const guestPays = <Badge>Guest pays</Badge>;
  const year = today.slice(0, 4);
  return (
    <>
      <Back href="/companies">Companies</Back>
      <PageHeader
        title={company.name}
        description={`Company account since ${monthYear((company.created_at ?? today).slice(0, 10))}`}
        actions={
          <>
            <a
              href={`/companies/${id}/statement?year=${year}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary" })}
            >
              <FileText aria-hidden="true" />
              Statement
            </a>
            <Link href={`/companies/${id}/pay`} className={buttonVariants({ variant: "accent" })}>
              <Banknote aria-hidden="true" />
              Take a payment
            </Link>
          </>
        }
      />
      {payment ? (
        <Alert tone="success" className="mb-6 w-full">
          {money(payment.whole_minor ?? payment.amount_minor, payment.currency)}{" "}
          {payment.state === "to_check"
            ? "written down. It counts when it is found."
            : payment.whole_minor
              ? "received, for the oldest invoices first."
              : "received."}{" "}
          <a
            href={`/bills/${payment.bill_id}/receipt/${payment.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            Print receipt {payment.receipt}
          </a>
        </Alert>
      ) : null}
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <Stat
          label="Not paid yet"
          icon={<ReceiptText />}
          value={money(Math.max(0, company.owed_minor ?? 0), c)}
          detail={
            (company.owed_minor ?? 0) < 0
              ? `${money(-(company.owed_minor ?? 0), c)} is paid ahead`
              : oldest
                ? waits.length === 1
                  ? `Invoice of ${oldest.detail}, due ${shortDay(oldest.due ?? today)}`
                  : `${waits.length} invoices, the oldest is of ${oldest.detail}`
                : "All invoices are paid"
          }
        />
        <Stat
          label="Not invoiced yet"
          icon={<CalendarDays />}
          value={money(company.running_minor, c)}
          detail={
            running.length === 0
              ? "Nothing this month"
              : running
                  .map((i) => i.detail)
                  .reverse()
                  .join(" and ")
          }
        />
        <Stat
          label="Here now"
          icon={<BedDouble />}
          value={here.length === 1 ? "1 guest" : `${here.length} guests`}
          detail={
            here.length > 0
              ? `${here.length === 1 ? "Room" : "Rooms"} ${here.map((s) => s.room).join(", ")}`
              : stays.length > 0
                ? `Next on ${shortDay(stays[0]?.from_date ?? today)}`
                : "Nobody has a booking"
          }
        />
        <Stat
          label="Agreed price"
          icon={<Percent />}
          value={priced[0] ? money(priced[0].price_minor, c) : "None"}
          detail={
            priced[0]
              ? `${typeName(priced[0].type_id)}${priced.length > 1 ? `, and ${priced.length - 1} more below` : ", every night"}`
              : "The prices of the list count"
          }
        />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            id="invoices"
            title="Invoices"
            caption="One for each month, for the company and not for the guest"
          >
            {invoices.length === 0 ? (
              <p className="text-[15px] text-ink-soft">
                Nothing yet. The first night of a guest starts the invoice of the month.
              </p>
            ) : (
              <HotelTable label="Invoices" bare>
                <Head
                  columns={[
                    "Month",
                    { label: "Nights", right: true, wide: true },
                    { label: "Rooms", right: true, wide: true },
                    { label: "Meals", right: true, wide: true },
                    { label: "Other", right: true, wide: true },
                    { label: "Total", right: true },
                    { label: "State", wide: true },
                  ]}
                />
                <tbody>
                  {invoices.map((i) => {
                    const look = looks.get(i.id ?? "");
                    const badge = <Badge variant={look?.tone}>{look?.label}</Badge>;
                    return (
                      <tr key={i.id}>
                        <Cell>
                          <Link
                            href={`/bills/${i.id}`}
                            className="inline-flex min-h-11 min-w-28 items-center font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {i.detail}
                          </Link>
                          <span className="block pb-1 md:hidden">{badge}</span>
                        </Cell>
                        <Cell right className={WIDE}>
                          {i.nights}
                        </Cell>
                        <Cell right className={WIDE}>
                          {i.rooms_minor ? money(i.rooms_minor, c) : "-"}
                        </Cell>
                        <Cell right className={WIDE}>
                          {i.meals_minor ? money(i.meals_minor, c) : "-"}
                        </Cell>
                        <Cell right className={WIDE}>
                          {i.other_minor ? money(i.other_minor, c) : "-"}
                        </Cell>
                        <Cell right className="font-bold whitespace-nowrap">
                          {money(i.total_minor, c)}
                          {(i.balance_minor ?? 0) > 0 && i.balance_minor !== i.total_minor ? (
                            <span className="block text-sm font-normal text-muted">
                              {money(i.balance_minor, c)} left
                            </span>
                          ) : null}
                        </Cell>
                        <Cell className={`whitespace-nowrap ${WIDE}`}>{badge}</Cell>
                      </tr>
                    );
                  })}
                </tbody>
              </HotelTable>
            )}
          </Panel>
          <Panel
            id="stays"
            title="Guests of this company"
            link={{ href: "/bookings/new", label: "New booking" }}
          >
            {stays.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nobody is here or has a booking.</p>
            ) : (
              <HotelTable label="Guests of this company" bare>
                <Head
                  columns={[
                    "Guest",
                    { label: "Room", wide: true },
                    { label: "From", wide: true },
                    { label: "Until", wide: true },
                    { label: "So far", right: true },
                  ]}
                />
                <tbody>
                  {stays.map((s) => (
                    <tr key={s.stay}>
                      <Cell>
                        <Link
                          href={`/bookings/${s.booking}`}
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {s.guest}
                        </Link>{" "}
                        {s.status === "booked" ? <StateBadge status="booked" /> : null}
                        <span className="block text-sm text-muted md:hidden">
                          Room {s.room}, until {shortDay(s.until_date)}
                        </span>
                      </Cell>
                      <Cell className={WIDE}>
                        {s.room}, {s.type_name}
                      </Cell>
                      <Cell className={`whitespace-nowrap ${WIDE}`}>{shortDay(s.from_date)}</Cell>
                      <Cell className={`whitespace-nowrap ${WIDE}`}>{shortDay(s.until_date)}</Cell>
                      <Cell right>{money(s.so_far, c)}</Cell>
                    </tr>
                  ))}
                </tbody>
              </HotelTable>
            )}
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="people" title="Who may stay">
            {list.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nobody yet.</p>
            ) : (
              <Lines>
                {list.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <Initials name={p.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">{p.name}</span>
                      {p.phone ? (
                        <span className="block text-sm text-muted">{formatPhone(p.phone)}</span>
                      ) : null}
                    </span>
                    {office ? (
                      <ConfirmAction
                        action={removePerson}
                        fields={{ id, guest: p.id }}
                        triggerVariant="ghost"
                        triggerLabel={
                          <>
                            Remove<span className="sr-only"> {p.name}</span>
                          </>
                        }
                        title={`Take ${p.name} off the list?`}
                        description="New stays are then for the guest to pay. Somebody who is here now stays as it is."
                        confirmLabel="Take off the list"
                      />
                    ) : null}
                  </li>
                ))}
              </Lines>
            )}
            <p className="mt-4 text-sm text-ink-soft">
              Anybody else pays their own bill until the company says yes.
            </p>
            {office ? (
              <FormDialog
                size="sm"
                className="mt-3"
                trigger={
                  <>
                    <UserPlus aria-hidden="true" />
                    Add a person
                  </>
                }
                title="Who may stay?"
                description={`Only after ${company.name} has said yes.`}
                action={addPerson}
                submit="Add"
              >
                <input type="hidden" name="id" value={id} />
                <GuestPicker />
              </FormDialog>
            ) : null}
          </Panel>
          <Panel id="pays" title="The company pays">
            <Facts
              rows={[
                ["Room", pays.pays_room ? yes : guestPays],
                ...(parts.length > 0
                  ? ([
                      [
                        "Meals",
                        pays.pays_food
                          ? pays.food_a_day_minor
                            ? `Up to ${money(pays.food_a_day_minor, c)} a day`
                            : yes
                          : guestPays,
                      ],
                      ...(pays.pays_food
                        ? pays.guest_parts
                            .filter((p) => parts.includes(p))
                            .map((p): [string, React.ReactNode] => [p, guestPays])
                        : []),
                    ] as [string, React.ReactNode][])
                  : []),
                ...extras.map((x): [string, React.ReactNode] => [
                  x.name,
                  pays.pays_extras.includes(x.id) ? yes : guestPays,
                ]),
                ["Days to pay", company.pay_days === 1 ? "1 day" : `${company.pay_days} days`],
              ]}
            />
            {office ? (
              <FormDialog
                size="sm"
                className="mt-4"
                trigger={
                  <>
                    <Pencil aria-hidden="true" />
                    Change<span className="sr-only"> what the company pays</span>
                  </>
                }
                title="What does the company pay?"
                description="It counts from now on. What is already on a bill stays there."
                action={saveCompanyPays}
              >
                <CompanyPays company={id} pays={pays} extras={extras} parts={parts} />
              </FormDialog>
            ) : null}
          </Panel>
          <Panel id="prices" title="Agreed prices" caption="For every night, also at the weekend">
            {priced.length === 0 ? (
              <p className="text-[15px] text-ink-soft">None. The prices of the list count.</p>
            ) : (
              <Lines>
                {priced.map((p) => (
                  <li key={p.type_id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block font-semibold">{typeName(p.type_id)}</span>
                      <span className="block text-sm text-muted">
                        {p.until_date ? `Until ${shortDay(p.until_date)}` : "No last day"}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="font-semibold tabular-nums">{money(p.price_minor, c)}</span>
                      {owner ? (
                        <ConfirmAction
                          action={removePrice}
                          fields={{ id, type: p.type_id }}
                          triggerVariant="ghost"
                          triggerLabel={
                            <>
                              Remove
                              <span className="sr-only"> the price of {typeName(p.type_id)}</span>
                            </>
                          }
                          title={`Remove the price of ${typeName(p.type_id)}?`}
                          description="Bookings that are saved keep it. New ones get the price of the list."
                          confirmLabel="Remove"
                        />
                      ) : null}
                    </span>
                  </li>
                ))}
              </Lines>
            )}
            {owner ? (
              <FormDialog
                size="sm"
                className="mt-4"
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Agree a price
                  </>
                }
                title="Agree a price"
                description="For new bookings. Bookings that are saved keep their price."
                action={savePrice}
              >
                <input type="hidden" name="id" value={id} />
                <FormField name="type" label="Room type" required>
                  <Select defaultValue={(free[0] ?? types[0])?.id}>
                    {types
                      .filter((t) => t.active)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </Select>
                </FormField>
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField name="price" label="Price for one night" required>
                    <Input inputMode="decimal" autoComplete="off" />
                  </FormField>
                  <FormField name="until" label="Last night" hint="Leave empty for no last day">
                    <Input type="date" min={today} />
                  </FormField>
                </div>
              </FormDialog>
            ) : priced.length === 0 ? null : (
              <p className="mt-3 text-sm text-ink-soft">The Owner agrees prices.</p>
            )}
          </Panel>
          <Panel id="contact" title="Contact">
            <div className="flex flex-col gap-3 text-[15px]">
              {company.contact ? <p className="font-semibold">{company.contact}</p> : null}
              {company.phone ? <p>{formatPhone(company.phone)}</p> : null}
              {company.email ? <p className="wrap-anywhere">{company.email}</p> : null}
              {company.address ? <p className="text-ink-soft">{company.address}</p> : null}
              {company.note ? <p className="text-ink-soft">{company.note}</p> : null}
              {!company.contact && !company.phone && !company.email ? (
                <p className="text-ink-soft">Nobody is written down.</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {whatsapp ? (
                  <a
                    href={whatsappLink(whatsapp, `Hello, this is ${orgName}.`)}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    <MessageCircle aria-hidden="true" />
                    WhatsApp
                  </a>
                ) : null}
                {company.phone && !demo ? (
                  <a
                    href={`tel:${company.phone}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    <Phone aria-hidden="true" />
                    Call
                  </a>
                ) : null}
                {office ? (
                  <FormDialog
                    size="sm"
                    trigger={
                      <>
                        <Pencil aria-hidden="true" />
                        Change<span className="sr-only"> the company</span>
                      </>
                    }
                    title={company.name}
                    description="The new name is on the next invoice."
                    action={saveCompany}
                  >
                    <CompanyFields
                      company={{
                        id,
                        name: company.name,
                        contact: company.contact,
                        phone: company.phone,
                        email: company.email,
                        address: company.address,
                        note: company.note,
                        pay_days: company.pay_days ?? 30,
                      }}
                    />
                  </FormDialog>
                ) : null}
                {office && company.active ? (
                  <ConfirmAction
                    action={closeCompany}
                    fields={{ id }}
                    triggerVariant="ghost"
                    triggerLabel="Close the account"
                    title={`Close the account of ${company.name}?`}
                    description="Only when nobody of the company is here and everything is paid. Old invoices stay."
                    confirmLabel="Close the account"
                  />
                ) : null}
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
