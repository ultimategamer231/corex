"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";

/** Error state for every page (CORE-09): plain words and a way to retry. */
export function PageError({ reset, tell }: { reset: () => void; tell: string }) {
  return (
    <EmptyState
      icon={<TriangleAlert />}
      title="Something went wrong"
      description={`This page could not be loaded. Check your connection and try again. If it keeps happening, tell ${tell}.`}
      action={
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}

export function PageNotFound() {
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Page not found</h1>
      <EmptyState
        icon={<SearchX />}
        title="This page does not exist or is not available to your role"
        description="Use the navigation to find what you need."
        action={
          <Link href="/" className={buttonVariants({ variant: "primary" })}>
            Go to the dashboard
          </Link>
        }
      />
    </>
  );
}
