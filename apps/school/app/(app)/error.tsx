"use client";

import { PageError } from "@corex/product/components/page-states";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <PageError reset={reset} tell="the school administrator" />;
}
