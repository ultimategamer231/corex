import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { MenuItemForm } from "@/components/menu-item-form";
import { bySection, servesFood } from "@/lib/menu";
import { staffMenu } from "@/lib/menu-data";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Add to the list" };

export default async function NewItemPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const [settings, menu, { section }] = await Promise.all([
    getSettings(),
    staffMenu(supabase).then(rows),
    searchParams,
  ]);
  const { words, business } = readOptions(settings.config);
  const sections = bySection(menu).map(([name]) => name);
  return (
    <>
      <PageHeader
        title={`Add a ${words.item}`}
        description="Guests see it as soon as you save."
        actions={
          <Link href="/menu" className={buttonVariants({ variant: "secondary" })}>
            Back to the list
          </Link>
        }
      />
      <MenuItemForm
        section={sections.find((s) => s === section)}
        sections={sections}
        currency={settings.baseCurrency}
        words={words}
        food={servesFood(business)}
      />
    </>
  );
}
