import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Counter } from "@/components/counter";
import { DemoGuest } from "@/components/demo-guest";
import { PendingStamps } from "@/components/pending";
import { counterProps } from "@/lib/counter-page";

export const metadata: Metadata = { title: "Add a stamp" };

export default async function StampPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  const props = await counterProps(typeof code === "string" ? code : undefined);
  return (
    <>
      <PageHeader
        title="Add a stamp"
        description="Scan the code on the guest's phone, or type it."
        actions={
          <Link href="/stamp/new" className={buttonVariants({ variant: "secondary" })}>
            <UserPlus aria-hidden="true" />
            Add a guest
          </Link>
        }
      />
      <div className="flex max-w-lg flex-col gap-5">
        <PendingStamps />
        <DemoGuest page="/stamp" />
        {/* A new code in the address starts the page again. */}
        <Counter key={props.initial?.text} mode="stamp" {...props} />
      </div>
    </>
  );
}
