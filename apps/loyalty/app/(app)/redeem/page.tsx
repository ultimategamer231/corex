import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { Counter } from "@/components/counter";
import { counterProps } from "@/lib/counter-page";

export const metadata: Metadata = { title: "Give a reward" };

export default async function RedeemPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  const props = await counterProps(typeof code === "string" ? code : undefined);
  return (
    <>
      <PageHeader
        title="Give a reward"
        description="Scan or type the code. Corex checks it and works out the discount."
      />
      <Counter key={props.initial?.text} mode="reward" {...props} />
    </>
  );
}
