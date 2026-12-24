// Common lab tests with the values most labs in Liberia report, to start from
// (docs/clinic-plan.md, H4). The normal values are the usual ones for adults and children;
// a lab checks them against its own machine and kits before use. No imports, so Node can
// run it from the demo scripts.

export type LabFieldKind = "number" | "text" | "choice";

export type LabField = {
  name: string;
  unit?: string;
  kind: LabFieldKind;
  /** Normal for adults, or for men when women have their own. */
  low?: number;
  high?: number;
  female_low?: number;
  female_high?: number;
  child_low?: number;
  child_high?: number;
  choices?: string[];
  normal_choice?: string;
};

const choice = (name: string, choices: string[], normal?: string): LabField => ({
  name,
  kind: "choice",
  choices,
  ...(normal ? { normal_choice: normal } : {}),
});
const PLUS = ["Negative", "Trace", "1+", "2+", "3+"];
const TITER = ["Below 1:80", "1:80", "1:160", "1:320 or more"];

export const LAB_TEMPLATES = {
  malaria: {
    label: "Malaria rapid test",
    fields: [choice("Result", ["Negative", "Positive"], "Negative")],
  },
  blood_count: {
    label: "Full blood count",
    fields: [
      {
        name: "Hemoglobin",
        unit: "g/dL",
        kind: "number",
        low: 13,
        high: 17,
        female_low: 12,
        female_high: 15.5,
        child_low: 11,
        child_high: 14.5,
      },
      {
        name: "White cells",
        unit: "x10⁹/L",
        kind: "number",
        low: 4,
        high: 11,
        child_low: 5,
        child_high: 14.5,
      },
      {
        name: "Platelets",
        unit: "x10⁹/L",
        kind: "number",
        low: 150,
        high: 400,
        child_low: 150,
        child_high: 450,
      },
      {
        name: "Hematocrit",
        unit: "%",
        kind: "number",
        low: 40,
        high: 50,
        female_low: 36,
        female_high: 46,
        child_low: 33,
        child_high: 43,
      },
    ],
  },
  hemoglobin: {
    label: "Hemoglobin",
    fields: [
      {
        name: "Hemoglobin",
        unit: "g/dL",
        kind: "number",
        low: 13,
        high: 17,
        female_low: 12,
        female_high: 15.5,
        child_low: 11,
        child_high: 14.5,
      },
    ],
  },
  glucose_fasting: {
    label: "Blood glucose, fasting",
    fields: [
      {
        name: "Glucose",
        unit: "mg/dL",
        kind: "number",
        low: 70,
        high: 99,
        child_low: 70,
        child_high: 99,
      },
    ],
  },
  glucose_random: {
    label: "Blood glucose, random",
    fields: [
      {
        name: "Glucose",
        unit: "mg/dL",
        kind: "number",
        low: 70,
        high: 140,
        child_low: 70,
        child_high: 140,
      },
    ],
  },
  typhoid: {
    label: "Typhoid test (Widal)",
    fields: [choice("O titer", TITER, "Below 1:80"), choice("H titer", TITER, "Below 1:80")],
  },
  urinalysis: {
    label: "Urinalysis",
    fields: [
      { name: "Color", kind: "text" },
      {
        name: "pH",
        kind: "number",
        low: 4.5,
        high: 8,
        child_low: 4.5,
        child_high: 8,
      },
      {
        name: "Specific gravity",
        kind: "number",
        low: 1.005,
        high: 1.03,
        child_low: 1.005,
        child_high: 1.03,
      },
      choice("Protein", PLUS, "Negative"),
      choice("Glucose", PLUS, "Negative"),
      choice("Blood", PLUS, "Negative"),
      choice("White cells", PLUS, "Negative"),
      choice("Nitrite", ["Negative", "Positive"], "Negative"),
    ],
  },
  pregnancy: {
    label: "Pregnancy test",
    // Neither answer is "not normal".
    fields: [choice("Result", ["Negative", "Positive"])],
  },
  hiv: {
    label: "HIV screening",
    fields: [choice("Result", ["Non-reactive", "Reactive", "Unclear, repeat"], "Non-reactive")],
  },
  hepatitis_b: {
    label: "Hepatitis B surface antigen",
    fields: [choice("Result", ["Negative", "Positive"], "Negative")],
  },
  syphilis: {
    label: "Syphilis (RPR)",
    fields: [choice("Result", ["Non-reactive", "Reactive"], "Non-reactive")],
  },
  sickle_cell: {
    label: "Sickle cell screening",
    fields: [choice("Result", ["Negative", "Positive"], "Negative")],
  },
  blood_group: {
    label: "Blood group",
    fields: [choice("Blood group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])],
  },
  creatinine: {
    label: "Creatinine",
    fields: [
      {
        name: "Creatinine",
        unit: "mg/dL",
        kind: "number",
        low: 0.7,
        high: 1.3,
        female_low: 0.6,
        female_high: 1.1,
      },
    ],
  },
  stool: {
    label: "Stool exam",
    fields: [
      { name: "What was seen", kind: "text" },
      choice("Parasites", ["None seen", "Seen"], "None seen"),
    ],
  },
} satisfies Record<string, { label: string; fields: LabField[] }>;

export type LabTemplate = keyof typeof LAB_TEMPLATES;
