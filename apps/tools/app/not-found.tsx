import type { Metadata } from "next";
import { Message } from "@/components/message";
import { ToolLink } from "@/components/tool-link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Message title="We do not have this page">
      <p>The address may be typed wrong, or the page has moved.</p>
      <p>
        <ToolLink href="/">See all tools</ToolLink>
      </p>
    </Message>
  );
}
