import type { Metadata } from "next";
import { Expenses } from "@/components/expenses";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return <Expenses month={(await searchParams).month} />;
}
