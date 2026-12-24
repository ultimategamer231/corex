import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MenuItemForm } from "@/components/menu-item-form";
import { bySection, servesFood } from "@/lib/menu";
import { staffMenu } from "@/lib/menu-data";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { removeItem } from "../actions";

export const metadata: Metadata = { title: "Change the list" };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const [{ id }, settings, menu] = await Promise.all([
    params,
    getSettings(),
    staffMenu(supabase).then(rows),
  ]);
  const item = menu.find((m) => m.id === id);
  if (!item) notFound();
  const { words, business } = readOptions(settings.config);
  return (
    <>
      <PageHeader
        title={item.name}
        actions={
          <Link href="/menu" className={buttonVariants({ variant: "secondary" })}>
            Back to the list
          </Link>
        }
      />
      <div className="flex flex-col items-start gap-6">
        <div className="w-full">
          <MenuItemForm
            item={item}
            sections={bySection(menu).map(([name]) => name)}
            currency={settings.baseCurrency}
            words={words}
            food={servesFood(business)}
          />
        </div>
        <ConfirmAction
          action={removeItem}
          fields={{ id: item.id }}
          triggerLabel={`Remove this ${words.item}`}
          title={`Remove ${item.name}?`}
          description="Guests no longer see it, and the assistant forgets it. For a day without it, mark it as sold out instead."
          confirmLabel="Remove"
          variant="danger"
        />
      </div>
    </>
  );
}
