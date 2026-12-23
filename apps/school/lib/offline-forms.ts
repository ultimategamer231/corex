// Forms that also work offline (SPEC.md 10.1, School): class registers, and scores for
// students who have none yet. Offline, the form is checked with the same rules as the
// server and kept on the device; the sync action stores it when the connection is back.
import type { OfflineForm } from "@corex/product/offline-form";
import { hsScoresForm, registerForm, scoresForm } from "./schemas";

const newOnly = (what: string) => `Changes to ${what} already saved need a connection.`;

export const OFFLINE_FORMS = {
  attendance: {
    table: "attendance",
    schema: registerForm,
    keepValues: true,
    saved: () => "Register saved on this device. It is recorded when you are back online.",
  },
  scores: {
    table: "assessment_scores",
    schema: scoresForm,
    keepValues: true,
    saved: () =>
      `New scores saved on this device. They sync when you are back online. ${newOnly("scores")}`,
  },
  hs_scores: {
    table: "period_scores",
    schema: hsScoresForm,
    keepValues: true,
    saved: () =>
      `New grades saved on this device. They sync when you are back online. ${newOnly("grades")}`,
  },
} satisfies Record<string, OfflineForm>;

export type OfflineFormName = keyof typeof OFFLINE_FORMS;
