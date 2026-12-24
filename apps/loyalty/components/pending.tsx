"use client";

import { useOffline } from "@corex/core/offline/react";
import { PendingSync } from "@corex/ui/components/pending-sync";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Stamps saved on this device that have not reached the database yet. */
export function PendingStamps() {
  const { items, syncNow, discard } = useOffline();
  const records = items
    .filter((i) => i.table === "visits")
    .map((i) => ({
      id: i.id,
      error: i.lastError,
      title: `Stamp for ${text(i.payload.code).toUpperCase()}`,
      detail: `Amount ${text(i.payload.bill)}, ${text(i.payload.date)}`,
    }));
  return (
    <PendingSync
      label="Waiting to be added"
      records={records}
      onRetry={() => void syncNow()}
      onDiscard={(id) => void discard(id)}
    />
  );
}
