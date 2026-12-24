"use client";

import { Button } from "@corex/ui/components/button";
import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { downloadOrder } from "@/app/hub/(link)/order/[token]/actions";
import { orderPage } from "@/content/hub/files";

/** Asks the server for the file, which counts one download, and opens it. */
export function OrderDownloadButton({ token }: { token: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function download() {
    setMessage("");
    startTransition(async () => {
      const result = await downloadOrder(token).catch(() => ({ status: "failed" }) as const);
      if (result.status === "ready") {
        setMessage(orderPage.started);
        // The answer is a file, so the page itself stays open.
        window.location.assign(result.url);
      } else if (result.status === "failed") setMessage(orderPage.failed);
      // Shows how many are left, or why the link has ended.
      if (result.status !== "failed") router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-start gap-4">
      <Button variant="accent" size="lg" onClick={download} disabled={pending} className="mt-2">
        <Download aria-hidden="true" />
        {pending ? orderPage.working : orderPage.button}
      </Button>
      <p role="status" className="max-w-[560px] text-[17px] font-semibold empty:hidden">
        {message}
      </p>
    </div>
  );
}
