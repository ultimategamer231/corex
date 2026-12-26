"use client";

import { Button } from "@corex/ui/components/button";
import { toast } from "@corex/ui/components/sonner";
import { Copy } from "lucide-react";

export function CopyLink({ link }: { link: string }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() =>
        void navigator.clipboard.writeText(link).then(
          () => toast.success("Link copied."),
          () => toast.error("This browser does not allow copying."),
        )
      }
    >
      <Copy aria-hidden="true" />
      Copy the link
    </Button>
  );
}
