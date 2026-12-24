import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Plus, Sparkles, Utensils } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AvailableSwitch } from "@/components/available-switch";
import { isLive, monthlyLimit } from "@/lib/assistant/live";
import {
  ALLERGEN_LABEL,
  type Allergen,
  bySection,
  detailLine,
  type MenuItem,
  menuPrice,
  servesFood,
} from "@/lib/menu";
import { staffMenu } from "@/lib/menu-data";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER, STAFF } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: readOptions((await getSettings()).config).words.menu };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const goodToKnow = (item: MenuItem) => capital(detailLine(item).split(", ").slice(1).join(", "));
const contains = (item: MenuItem) =>
  item.allergens.map((a) => ALLERGEN_LABEL[a as Allergen]).join(", ");

/** What guests can order: waiters mark what is sold out, managers change the list. */
export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const { supabase, member } = await requireRoles(STAFF);
  const [settings, menu, params] = await Promise.all([
    getSettings(),
    staffMenu(supabase).then(rows),
    searchParams,
  ]);
  const options = readOptions(settings.config);
  const { words } = options;
  const manager = memberHas(member, MANAGER);
  const food = servesFood(options.business);
  const sections = bySection(menu);
  const open = sections.find(([name]) => name === params.section)?.[0];
  const shown = sections.flatMap(([name, items]) => (!open || name === open ? items : []));
  const price = (item: MenuItem) => menuPrice(item.price_minor, settings.baseCurrency);
  const name = (item: MenuItem) =>
    manager ? (
      <Link
        href={`/menu/${item.id}`}
        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
      >
        {item.name}
      </Link>
    ) : (
      <span className="font-semibold">{item.name}</span>
    );
  const soldOut = menu.filter((m) => !m.available).length;
  const addHref = `/menu/new${open ? `?section=${encodeURIComponent(open)}` : ""}`;
  return (
    <>
      <PageHeader
        title={words.menu}
        description={`${menu.length} ${menu.length === 1 ? words.item : words.items}${soldOut > 0 ? `, ${soldOut} sold out today` : ""}`}
        actions={
          manager ? (
            <>
              {options.assistant && menu.length > 0 ? (
                <Link href="/menu/try" className={buttonVariants({ variant: "secondary" })}>
                  <Sparkles aria-hidden="true" />
                  Try the assistant
                </Link>
              ) : null}
              <Link href={addHref} className={buttonVariants({ variant: "accent" })}>
                <Plus aria-hidden="true" />
                Add a {words.item}
              </Link>
            </>
          ) : undefined
        }
      />
      {menu.length === 0 ? (
        <EmptyState
          icon={<Utensils />}
          title={`No ${words.items} yet`}
          description={
            manager
              ? "Guests can read the list and ask about it as soon as you add the first one."
              : "The owner has not added any yet."
          }
        />
      ) : (
        <>
          <TabLinks
            label={`Parts of the ${words.menu.toLowerCase()}`}
            className="mb-5"
            tabs={[
              { href: "/menu", label: "All", active: !open },
              ...sections.map(([s]) => ({
                href: `/menu?section=${encodeURIComponent(s)}`,
                label: s,
                active: s === open,
              })),
            ]}
          />
          <TableScroll label={words.menu} className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  <Th>{capital(words.item)}</Th>
                  <Th>Part</Th>
                  <Th className="text-right">Price</Th>
                  <Th>Good to know</Th>
                  {food ? <Th>Contains</Th> : null}
                  <Th>Today</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.id}>
                    <Td>{name(item)}</Td>
                    <Td>{item.section}</Td>
                    <Td className="text-right tabular-nums">{price(item)}</Td>
                    <Td>{goodToKnow(item)}</Td>
                    {food ? <Td>{contains(item)}</Td> : null}
                    <Td>
                      <AvailableSwitch id={item.id} name={item.name} available={item.available} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
          <CardList label={words.menu}>
            {shown.map((item) => (
              <CardListItem
                key={item.id}
                title={name(item)}
                badge={<AvailableSwitch id={item.id} name={item.name} available={item.available} />}
              >
                <span className="tabular-nums">{price(item)}</span>
                <span>{capital(detailLine(item))}</span>
                {item.allergens.length > 0 ? (
                  <span>Contains {contains(item).toLowerCase()}</span>
                ) : null}
              </CardListItem>
            ))}
          </CardList>
          <p className="mt-5 max-w-3xl text-[15px] text-ink-soft">
            {options.assistant
              ? `Mark a ${words.item} as sold out and the assistant stops suggesting it.${food ? ` For allergies it always asks the guest to check with a ${words.staff.toLowerCase()}.` : ""}`
              : `Sold out ${words.items} stay on the list, marked for guests.`}
          </p>
          {manager && options.assistant && isLive() ? <LiveUse supabase={supabase} /> : null}
        </>
      )}
    </>
  );
}

/** How many of the month's AI answers are used, for clients with a live assistant. */
async function LiveUse({ supabase }: Pick<Session, "supabase">) {
  const [latest] = rows(
    await supabase
      .from("assistant_usage")
      .select("month, questions")
      .order("month", { ascending: false })
      .limit(1),
  );
  const { timezone } = await getSettings();
  const month = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  const used = latest?.month.startsWith(month) ? latest.questions : 0;
  const limit = monthlyLimit();
  return (
    <p className="mt-2 max-w-3xl text-[15px] text-ink-soft">
      AI answered {used.toLocaleString("en-US")} of {limit.toLocaleString("en-US")} questions this
      month. After that, the built-in answers take over until next month.
    </p>
  );
}
