// What the doctors and nurses wrote for the patients in the wards of the demo (H8). The demo is
// rebuilt at two in the morning: medicines at 21:00 keep most beds calm during the day, and a few
// patients (W1, W4, C1, M4) have something due every few hours, for a visitor to tick.

type MedicineSeed = {
  medicine: string;
  dose: string;
  how_often: string;
  days?: number;
  note?: string;
  /** Empty: only when needed. Left out: nobody chose the times yet. */
  times?: string[];
};
export type Care = {
  /** Hours between two checks of the vital signs; 24 when left out. */
  every?: number;
  medicines: MedicineSeed[];
  /** On the paper the patient takes home. */
  home?: MedicineSeed[];
  /** What the doctor asked for, and whether it is done. */
  orders?: [string, boolean][];
  /** Newest first; true: for the next shift. */
  notes?: [string, boolean][];
  summary?: { what_it_was: string; what_was_done: string; at_home: string };
  signed?: boolean;
};

const night = ["21:00"];
const paracetamol: MedicineSeed = {
  medicine: "Paracetamol 500 mg",
  dose: "2 tablets",
  how_often: "Only when needed",
  note: "At most four times in a day",
  times: [],
};
const once = (medicine: string, dose: string, how_often = "Once a day"): MedicineSeed => ({
  medicine,
  dose,
  how_often,
  times: night,
});

export const CARE: Record<string, Care> = {
  W1: {
    every: 6,
    medicines: [
      {
        medicine: "Artesunate injection",
        dose: "120 mg",
        how_often: "Morning and evening",
        times: ["08:00", "20:00"],
      },
      {
        ...paracetamol,
        how_often: "Three times a day",
        times: ["08:00", "14:00", "20:00"],
      },
    ],
    orders: [
      ["Drip until 16:00, then stop if the patient drinks well", false],
      ["Repeat the malaria test before going home", false],
      ["Weigh the patient", true],
    ],
    notes: [
      ["Fever is going down. The drip ends at 16:00, then help with drinking.", true],
      ["Ate a little rice and drank well. No vomiting since the evening.", false],
      ["Vomited after the tablets. Told the doctor.", false],
    ],
  },
  W2: {
    medicines: [once("Ceftriaxone injection", "1 g by drip"), paracetamol],
    notes: [["Breathing easier. Slept through the night.", false]],
  },
  W4: {
    every: 6,
    medicines: [
      {
        medicine: "Methyldopa 250 mg",
        dose: "1 tablet",
        how_often: "Three times a day",
        times: ["08:00", "14:00", "20:00"],
      },
    ],
    orders: [["Call me at once with a strong headache or blurred sight", false]],
    notes: [["No headache. The baby moves well.", false]],
  },
  W5: {
    medicines: [paracetamol],
    home: [
      {
        medicine: "Ferrous sulphate 200 mg",
        dose: "1 tablet",
        how_often: "Once a day",
        days: 30,
        note: "With food",
      },
      { ...paracetamol, days: 5 },
    ],
    notes: [["The wound is clean and dry. Mother and baby are well.", false]],
    summary: {
      what_it_was: "Birth by cesarean section. Mother and baby are well.",
      what_was_done: "Operation without problems, wound care and iron tablets.",
      at_home: "Keep the wound dry. Lift nothing heavier than the baby for six weeks.",
    },
  },
  W7: {
    medicines: [once("Ceftriaxone injection", "2 g by drip"), paracetamol],
    orders: [["Soft food only", false]],
    notes: [["Still pain in the stomach, a little less than yesterday.", false]],
  },
  W8: {
    medicines: [once("Doxycycline 100 mg", "1 capsule")],
    orders: [["Change the dressing morning and evening", false]],
    notes: [["The wound looks better, no smell.", false]],
  },
  C1: {
    every: 6,
    medicines: [
      {
        medicine: "Artesunate injection",
        dose: "60 mg",
        how_often: "Morning and evening",
        times: ["08:00", "20:00"],
      },
    ],
    orders: [["Test the blood again tomorrow morning", false]],
    notes: [["Drinks alone again. The mother stays with the child.", false]],
  },
  C2: {
    medicines: [
      {
        medicine: "Salbutamol inhaler",
        dose: "2 puffs",
        how_often: "Only when needed",
        times: [],
      },
      { medicine: "Prednisolone 5 mg", dose: "4 tablets", how_often: "Once a day", days: 3 },
    ],
    orders: [["Oxygen when it falls below 92%", false]],
  },
  C4: {
    medicines: [
      { medicine: "ORS sachets", dose: "1 cup", how_often: "Only when needed", times: [] },
    ],
    home: [
      { medicine: "ORS sachets", dose: "1 cup", how_often: "After every loose stool", days: 3 },
      { medicine: "Zinc 20 mg", dose: "1 tablet", how_often: "Once a day", days: 10 },
    ],
    summary: {
      what_it_was: "The child lost much water from diarrhea.",
      what_was_done: "Water and salt by drip for one day, then by mouth.",
      at_home:
        "Give plenty to drink. Wash hands before cooking and eating. Come back at once when the child cannot drink or is very sleepy.",
    },
    signed: true,
  },
  M1: {
    medicines: [{ ...paracetamol, medicine: "Ibuprofen 400 mg", dose: "1 tablet" }],
    orders: [["Keep the leg up. Check the toes: warm, and he can move them", false]],
    notes: [["The toes are warm. Pain only when moving.", false]],
  },
  M2: {
    medicines: [once("Aspirin 75 mg", "1 tablet")],
    orders: [["Turn the patient every two hours", false]],
    notes: [["Swallows well. Moves the right hand a little.", false]],
  },
  M4: {
    every: 6,
    medicines: [
      {
        medicine: "Insulin",
        dose: "10 units",
        how_often: "Before meals",
        times: ["07:00", "12:00", "18:00"],
      },
    ],
    orders: [["Measure the blood sugar before every meal", false]],
  },
  M5: { medicines: [paracetamol], notes: [["Walked to the bathroom alone.", false]] },
  M7: {
    medicines: [once("Omeprazole injection", "40 mg", "At night")],
    orders: [["Nothing to eat until I come by", true]],
    notes: [["No more blood seen. Quiet night.", false]],
  },
  P1: {
    medicines: [once("Ceftriaxone injection", "1 g by drip")],
    notes: [["Moved to the private room. Coughs less.", false]],
  },
};

/** For the stays that ended, in the order of the list: what it was, what was done, for home. */
export const HOME: [string, string, MedicineSeed[]][] = [
  [
    "Severe malaria",
    "Medicine by drip for two days, then tablets.",
    [
      {
        medicine: "Coartem 20/120",
        dose: "4 tablets",
        how_often: "Morning and evening",
        days: 3,
      },
    ],
  ],
  [
    "The child lost much water from diarrhea.",
    "Water and salt by drip for one day.",
    [{ medicine: "Zinc 20 mg", dose: "1 tablet", how_often: "Once a day", days: 10 }],
  ],
  [
    "Pneumonia, an infection of the lungs",
    "Medicine by drip for four days and oxygen on the first day.",
    [
      {
        medicine: "Amoxicillin 500 mg",
        dose: "1 capsule",
        how_often: "Three times a day",
        days: 5,
      },
    ],
  ],
  [
    "Birth by cesarean section. Mother and baby are well.",
    "Operation without problems, and wound care.",
    [{ medicine: "Ferrous sulphate 200 mg", dose: "1 tablet", how_often: "Once a day", days: 30 }],
  ],
  ["Recovering after an operation", "Pain treatment and wound care.", [paracetamol]],
  [
    "Severe malaria with low blood",
    "Medicine by drip and one bag of blood.",
    [
      {
        medicine: "Folic acid 5 mg",
        dose: "1 tablet",
        how_often: "Once a day",
        days: 30,
      },
    ],
  ],
  [
    "Broken arm and a head injury",
    "Watched for five days, then sent on for an operation on the arm.",
    [],
  ],
  [
    "Typhoid fever",
    "Medicine by drip for two days, then tablets.",
    [{ medicine: "Azithromycin 500 mg", dose: "1 tablet", how_often: "Once a day", days: 5 }],
  ],
];
