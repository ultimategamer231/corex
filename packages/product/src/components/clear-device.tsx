"use client";

import { clearOfflineData } from "@corex/core/offline/react";
import { useEffect, useState } from "react";
import type { ProductApp } from "../server";

/**
 * Apps where a morning's work without internet must outlast the session: check-ins at a
 * church (docs/decisions.md, M-20) hold names of guests, no money and no health. At a hotel
 * they are payments and check-ins that must never be lost (HOT-21); the readable lists go.
 */
const KEEP_UNSENT: readonly ProductApp[] = ["church", "hotel"];

/** After a session ends on its own, removes local data from the device (SPEC.md 10.2). */
export function ClearDevice({ app }: { app: ProductApp }) {
  const [kept, setKept] = useState(0);
  useEffect(() => {
    void clearOfflineData(app, { keepUnsent: KEEP_UNSENT.includes(app) }).then(setKept);
  }, [app]);
  if (kept === 0) return null;
  return (
    <p role="status" className="rounded-lg bg-info-subtle px-4 py-3 text-[15px] text-ink">
      {kept === 1 ? "1 record on this device is" : `${kept} records on this device are`} not sent
      yet. The person who saved them signs in here to send them.
    </p>
  );
}
