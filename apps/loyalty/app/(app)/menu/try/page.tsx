import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MenuChat } from "@/components/menu-chat";
import { isLive } from "@/lib/assistant/live";
import { assistantNote } from "@/lib/assistant/setting";
import { demoInstance } from "@/lib/demo";
import { bySection } from "@/lib/menu";
import { staffMenu } from "@/lib/menu-data";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { tryAssistant } from "../actions";

export const metadata: Metadata = { title: "Try the assistant" };

export default async function TryAssistantPage() {
  const { supabase } = await requireRoles(MANAGER);
  const [settings, menu] = await Promise.all([getSettings(), staffMenu(supabase).then(rows)]);
  const options = readOptions(settings.config);
  if (menu.length === 0 || !options.assistant) redirect("/menu");
  const { words } = options;
  return (
    <>
      <PageHeader
        title="Try the assistant"
        description="Ask what a guest would ask. These are the answers they get."
        actions={
          <Link href="/menu" className={buttonVariants({ variant: "secondary" })}>
            Back to the list
          </Link>
        }
      />
      <div className="flex min-h-[28rem] max-w-xl flex-col rounded-xl border border-border bg-surface p-4">
        <MenuChat
          ask={tryAssistant}
          menu={menu}
          currency={settings.baseCurrency}
          menuWord={words.menu.toLowerCase()}
          greeting={`Hi, what are you looking for? Ask about a ${words.item} or a price.`}
          first={[
            "What do you recommend?",
            ...bySection(menu)
              .slice(0, 3)
              .map(([name]) => `Show me the ${name.toLowerCase()}`),
          ]}
          note={assistantNote(demoInstance() ? "demo" : isLive() ? "live" : "built-in", options)}
        />
      </div>
    </>
  );
}
