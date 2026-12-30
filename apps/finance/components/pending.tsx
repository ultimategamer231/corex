"use client";

import { useOffline } from "@corex/core/offline/react";
import { PendingSync } from "@corex/ui/components/pending-sync";
import { words } from "@/words";

const W = words.money;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Entries kept on this device until they reach the server (SPEC.md 10.2). */
export function PendingEntries() {
  const { items, syncNow, discard } = useOffline();
  const records = items
    .filter((i) => i.table === "transactions")
    .map((i) => ({
      id: i.id,
      error: i.lastError,
      title: W.waitingOne(
        i.payload.type === "income" ? W.kinds.in : W.kinds.out,
        text(i.payload.amount),
      ),
      detail: [
        text(i.payload.date),
        text(i.payload.contact_name),
        text(i.payload.memo),
        i.payload.receipt instanceof Blob ? W.withPhoto : "",
      ]
        .filter(Boolean)
        .join(", "),
    }));
  return (
    <PendingSync
      label={W.waiting}
      records={records}
      onRetry={() => void syncNow()}
      onDiscard={(id) => void discard(id)}
    />
  );
}
