import type * as React from "react";
import { Pages } from "@/components/pages";
import { NothingYet, type SaleRow, SalesTable } from "./sales-table";

export { NothingYet, type SaleRow };

/** The list with its pages, on the server. */
export function SalesList({
  pages,
  ...props
}: Omit<React.ComponentProps<typeof SalesTable>, "foot"> & {
  pages: React.ComponentProps<typeof Pages>;
}) {
  return <SalesTable {...props} foot={<Pages {...pages} />} />;
}
