// Prescriptions (docs/clinic-plan.md, H5): medicines as rows, read by doctors and the pharmacist.
export const MEDICINE_COLUMNS =
  "id, encounter_id, doctor_id, medicine, dose, how_often, days, note, created_at, stopped_at, stop_reason, for_home";

export type Medicine = {
  id: string;
  encounter_id: string;
  doctor_id: string;
  medicine: string;
  dose: string;
  how_often: string;
  days: number | null;
  note: string | null;
  created_at: string;
  stopped_at: string | null;
  stop_reason: string | null;
  /** On the paper for home, not on the chart of the ward. */
  for_home: boolean;
};

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** "2 tablets, morning and evening, 3 days". */
export const medicineUse = (m: Pick<Medicine, "dose" | "how_often" | "days">): string =>
  [m.dose, lower(m.how_often), m.days ? `${m.days} day${m.days === 1 ? "" : "s"}` : null]
    .filter(Boolean)
    .join(", ");
