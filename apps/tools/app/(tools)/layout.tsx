import type * as React from "react";
import { KeptBar } from "@/components/kept-bar";

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <KeptBar />
      {children}
    </>
  );
}
