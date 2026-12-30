import type * as React from "react";
import { getShow } from "@/lib/business";
import { PagesView } from "./pages-view";

/** The pages under a list, with numbers in the way of the country. */
export async function Pages(props: Omit<React.ComponentProps<typeof PagesView>, "show">) {
  return <PagesView {...props} show={await getShow()} />;
}
