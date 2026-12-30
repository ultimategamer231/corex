"use client";

import { Button } from "@corex/ui/components/button";
import { PageHeader } from "@/components/page-head";
import { words } from "@/words";

const W = words.noPage;

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <PageHeader title={W.wrong} description={W.wrongAbout} />
      <Button variant="primary" onClick={reset}>
        {W.again}
      </Button>
    </>
  );
}
