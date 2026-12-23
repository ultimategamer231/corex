// Forms that also work offline (docs/offline.md). Check-in and guests come with block C3.
import type { OfflineForm } from "@corex/product/offline-form";

export const OFFLINE_FORMS = {} satisfies Record<string, OfflineForm>;

export type OfflineFormName = keyof typeof OFFLINE_FORMS;
