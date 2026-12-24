import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Expenses } from "@/components/expenses";

export const metadata: Metadata = { title: "Expense" };

/** One expense: beside the list on a computer, on its own on a phone. */
export default async function ExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string; photo?: string }>;
}) {
  const [{ id }, { month, photo }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  return <Expenses month={month} open={id} photoFailed={photo === "failed"} />;
}
