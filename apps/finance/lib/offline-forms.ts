// Forms that also work offline (SPEC.md 10.1, Finance): new income and expense entries
// with a receipt photo of up to 2 MB. Offline, the form is checked with the same rules
// as the server and kept on the device; the sync action records it when the connection
// is back.
import type { OfflineForm } from "@corex/product/offline-form";
import { words } from "@/words";
import { entrySchema } from "./schemas";

export const OFFLINE_FORMS = {
  entries: {
    table: "transactions",
    schema: entrySchema,
    saved: () => words.money.savedOnDevice,
    maxFileBytes: 2_000_000,
  },
} satisfies Record<string, OfflineForm>;

export type OfflineFormName = keyof typeof OFFLINE_FORMS;
