import { TabLinks } from "@corex/ui/components/tab-links";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MenuChat } from "@/components/menu-chat";
import { isLive } from "@/lib/assistant/live";
import { assistantNote } from "@/lib/assistant/setting";
import { firstName } from "@/lib/card";
import { demoInstance } from "@/lib/demo";
import { getGuest, getGuestMenu, getWelcome } from "@/lib/guest";
import { ALLERGEN_LABEL, type Allergen, bySection, detailLine, menuPrice } from "@/lib/menu";
import { ask } from "../../menu-actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getWelcome()).options.words.menu };
}

/** Ask about the menu, or read all of it. */
export default async function GuestMenuPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [guest, { options, currency }, menu] = await Promise.all([
    getGuest(),
    getWelcome(),
    getGuestMenu(),
  ]);
  if (!guest) redirect("/me");
  if (menu.length === 0) notFound();
  const { words } = options;
  const menuWord = words.menu.toLowerCase();
  const chat = options.assistant && (await searchParams).view !== "all";
  const sections = bySection(menu);
  return (
    <>
      <h1 className={chat ? "sr-only" : "text-[25px] leading-tight font-extrabold tracking-tight"}>
        {chat ? `Ask about the ${menuWord}` : words.menu}
      </h1>
      {options.assistant ? (
        <TabLinks
          label={words.menu}
          tabs={[
            { href: "/me/menu", label: "Ask", active: chat },
            { href: "/me/menu?view=all", label: `All ${words.items}`, active: !chat },
          ]}
        />
      ) : null}
      {chat ? (
        <MenuChat
          ask={ask}
          onPhone
          menu={menu}
          currency={currency}
          menuWord={menuWord}
          greeting={`Hi ${firstName(guest.name)}, what are you looking for? Ask about a ${words.item}, a price${sections.length > 1 ? ", or something you do not want" : ""}.`}
          first={[
            "What do you recommend?",
            ...sections.slice(0, 3).map(([name]) => `Show me the ${name.toLowerCase()}`),
          ]}
          note={assistantNote(demoInstance() ? "demo" : isLive() ? "live" : "built-in", options)}
        />
      ) : (
        <>
          {sections.map(([name, items]) => (
            <section key={name} aria-labelledby={`s-${name}`} className="flex flex-col gap-2">
              <h2 id={`s-${name}`} className="mt-2 text-lg font-bold">
                {name}
              </h2>
              <ul className="divide-y divide-border-subtle rounded-2xl border border-border bg-background">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <p className="font-bold">{item.name}</p>
                      {item.description ? (
                        <p className="text-[15px] text-ink-soft">{item.description}</p>
                      ) : null}
                      <p className="text-sm text-muted">
                        {[
                          ...detailLine(item).split(", ").slice(1),
                          item.allergens.length > 0
                            ? `contains ${item.allergens.map((a) => ALLERGEN_LABEL[a as Allergen].toLowerCase()).join(", ")}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                    <p className="shrink-0 text-right font-display font-bold text-primary-dark tabular-nums">
                      {menuPrice(item.price_minor, currency)}
                      {item.available ? null : (
                        <span className="block font-sans text-sm font-semibold text-muted">
                          Sold out today
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {menu.some((m) => m.allergens.length > 0) ? (
            <p className="text-sm text-ink-soft">
              If you have an allergy, tell your {words.staff.toLowerCase()} before you order.
            </p>
          ) : null}
        </>
      )}
    </>
  );
}
