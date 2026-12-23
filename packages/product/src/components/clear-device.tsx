"use client";

import { clearOfflineData } from "@corex/core/offline/react";
import { useEffect } from "react";
import type { ProductApp } from "../server";

/** After a session ends on its own, removes local data from the device (SPEC.md 10.2). */
export function ClearDevice({ app }: { app: ProductApp }) {
  useEffect(() => {
    void clearOfflineData(app);
  }, [app]);
  return null;
}
