import type { Metadata } from "next";
import { Message } from "@/components/message";
import { ToolLink } from "@/components/tool-link";

export const metadata: Metadata = { title: "No internet", robots: { index: false } };

/** Shown by the service worker for a page that was never opened with internet (TOOL-03). */
export default function OfflinePage() {
  return (
    <Message title="This page needs internet">
      <p>
        Connect and try again. Tools you opened before still work without internet, and your saved
        work is safe.
      </p>
      <p>
        <ToolLink href="/">Go to the front page</ToolLink>
      </p>
    </Message>
  );
}
