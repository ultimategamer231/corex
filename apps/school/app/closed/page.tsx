import { ClosedPage } from "@corex/product/components/subscription-notice";
import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Closed" };

/** Where everyone goes once the subscription and its 30 days of viewing are over. */
export default async function Closed() {
  await connection();
  return <ClosedPage />;
}
