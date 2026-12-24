// Forms that also work offline (docs/offline.md): a stamp, from the guest's code and the
// bill. Rewards need a connection, because only the database can say a reward is unused.
import type { OfflineForm } from "@corex/product/offline-form";
import { offlineVisitSchema } from "./schemas";

export const OFFLINE_FORMS = {
  visits: {
    table: "visits",
    schema: offlineVisitSchema,
    saved: (raw) =>
      `Stamp for ${typeof raw.code === "string" ? raw.code.toUpperCase() : "the guest"} saved on this device. It is added when you are back online.`,
  },
} satisfies Record<string, OfflineForm>;

export type OfflineFormName = keyof typeof OFFLINE_FORMS;
