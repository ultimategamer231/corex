// Invented people: the usual CVs of the pictures, and texts that are hard to place.
import { type Cv, limits, readCv } from "./draft";

export const mary: Cv = readCv({
  name: "Mary Doe",
  role: "Accounts Clerk",
  phone: "+231 77 000 0142",
  email: "mary.doe@mail.example",
  place: "Sinkor, Monrovia",
  summary:
    "Accounts clerk with five years in trade and retail. I keep US and Liberian dollar books that balance, and I explain numbers in plain words.",
  work: [
    {
      job: "Accounts Clerk",
      place: "Bright Harbor Trading, Monrovia",
      from: "March 2023",
      to: "Today",
      did: "Record 60 to 80 sales a day in US and Liberian dollars\nMatch the bank and mobile money statements every Friday\nPrepared the papers for two yearly audits, both without corrections",
    },
    {
      job: "Cashier",
      place: "Bright Harbor Trading, Monrovia",
      from: "June 2021",
      to: "February 2023",
      did: "Served about 90 customers a day and balanced the drawer each evening\nTrained three new cashiers",
    },
    {
      job: "Office Assistant (volunteer)",
      place: "Riverside Learning Center, Paynesville",
      from: "2020",
      to: "2021",
      did: "Kept the attendance records of 240 students",
    },
  ],
  education: [
    { title: "Diploma in Accounting", school: "Harbor Technical College", year: "2020", more: "" },
    { title: "WASSCE", school: "Riverside High School", year: "2018", more: "" },
  ],
  skills: "Bookkeeping\nExcel\nCash handling\nBank reconciliation\nInvoicing\nCustomer service",
  certificates: "Excel for Business, 2022\nCash Handling, 2021",
  languages: "English, fluent\nKpelle, first language\nBassa, good",
  references: [
    {
      name: "Mr. Peter Flomo",
      about: "Manager, Bright Harbor Trading",
      contact: "+231 77 000 0155",
    },
  ],
});

export const comfort: Cv = readCv({
  name: "Comfort Gaye",
  role: "Operations Manager",
  phone: "+231 77 000 0119",
  email: "comfort.gaye@mail.example",
  place: "Congo Town, Monrovia",
  summary:
    "Operations manager with twelve years in transport and trade. I lead teams of up to 40 people and keep costs, stock and safety under control.",
  work: [
    {
      job: "Operations Manager",
      place: "Cape Line Transport, Monrovia",
      from: "2021",
      to: "Today",
      did: "Lead 38 drivers, loaders and office staff in three towns\nCut fuel costs by 14 percent in the first year\nReport to the owners every month",
    },
    {
      job: "Warehouse Supervisor",
      place: "Bright Harbor Trading, Monrovia",
      from: "2016",
      to: "2021",
      did: "Ran a store of 4,000 items with 9 staff\nBrought missing stock down from 6 to 1 percent",
    },
    {
      job: "Stock Clerk",
      place: "Bright Harbor Trading, Monrovia",
      from: "2014",
      to: "2016",
      did: "Counted and recorded all goods coming in and going out",
    },
  ],
  education: [
    {
      title: "BSc in Business Administration",
      school: "Coastal University",
      year: "2014",
      more: "",
    },
    { title: "WASSCE", school: "Riverside High School", year: "2009", more: "" },
  ],
  skills: "Leading teams\nBudgets\nStock control\nSafety\nSuppliers\nExcel",
  certificates: "Warehouse Safety, 2019\nTeam Leadership, 2022",
  languages: mary.languages,
  references: mary.references,
});

export const daniel: Cv = readCv({
  name: "Daniel Kpoto",
  role: "Driver and mechanic",
  phone: "+231 88 000 0184",
  email: "daniel.kpoto@mail.example",
  place: "Ganta, Nimba County",
  summary:
    "Careful driver with eight years on city and long roads. I look after the car, keep to the time and fix small faults myself.",
  work: [
    {
      job: "Company Driver",
      place: "Cape Line Transport, Ganta",
      from: "2020",
      to: "Today",
      did: "Drive goods between Ganta and Monrovia three times a week\nNo accident in five years",
    },
    {
      job: "Helper in a garage",
      place: "Main Road Garage, Ganta",
      from: "2016",
      to: "2020",
      did: "Changed oil, brakes and tires for 10 cars a day",
    },
  ],
  education: [
    {
      title: "Training in car repair",
      school: "Nimba Vocational School",
      year: "2016",
      more: "",
    },
  ],
  skills:
    "Car and truck driving\nBrakes and tires\nOil and filters\nLoading goods\nReading maps\nKeeping a logbook",
  certificates: "Driver’s license, class C\nFirst Aid, 2023",
  languages: "English, good\nMano, first language",
  references: [
    {
      name: "Mrs. Lucy Zeah",
      about: "Office Manager, Cape Line Transport",
      contact: "+231 88 000 0190",
    },
  ],
});

export const james: Cv = readCv({
  name: "James Tokpa",
  role: "Looking for a first job in sales",
  phone: "+231 88 000 0167",
  email: "james.tokpa@mail.example",
  place: "Gbarnga, Bong County",
  summary:
    "I finished high school in 2026 with good marks in Mathematics and English. I am on time, I learn fast, and I like working with people.",
  work: [
    {
      job: "Class treasurer",
      place: "St. Martha High School",
      from: "2025",
      to: "2026",
      did: "Collected class dues from 38 students and wrote down every payment",
    },
    {
      job: "Helper in the family shop",
      place: "Gbarnga",
      from: "2022",
      to: "Today",
      did: "Serve customers and count stock on Saturdays\nGive change in two currencies",
    },
  ],
  volunteer: [
    {
      job: "Community clean-up",
      place: "Gbarnga",
      from: "2025",
      to: "",
      did: "Led a team of 12 young people for four weekends",
    },
  ],
  education: [
    { title: "WASSCE", school: "St. Martha High School, Gbarnga", year: "2026", more: "" },
  ],
  skills: "Mental arithmetic\nWhatsApp and Excel basics\nPublic speaking\nStock counting",
  languages: "English, fluent\nKpelle, first language",
  references: [
    {
      name: "Mrs. Ruth Dolo",
      about: "Class Sponsor, St. Martha High School",
      contact: "+231 88 000 0171",
    },
  ],
});

/** Every box as full as it can be. `word` is repeated; lists get many lines. */
function full(word: string): Cv {
  const to = (length: number) => word.repeat(Math.ceil(length / word.length)).slice(0, length);
  const list = (lines: number, length: number) =>
    Array.from({ length: lines }, (_, i) => `${i + 1} ${to(length)}`.trim()).join("\n");
  const jobs = (count: number) =>
    Array.from({ length: count }, () => ({
      job: to(limits.job),
      place: to(limits.place),
      from: to(limits.date),
      to: to(limits.date),
      did: list(6, 190),
    }));
  return readCv({
    name: to(limits.name),
    role: to(limits.role),
    phone: to(limits.contact),
    email: to(limits.contact),
    place: to(limits.contact),
    link: to(limits.link),
    summary: to(limits.summary),
    work: jobs(5),
    volunteer: jobs(2),
    education: Array.from({ length: 4 }, () => ({
      title: to(limits.job),
      school: to(limits.school),
      year: to(limits.date),
      more: to(limits.more),
    })),
    skills: list(12, 60),
    certificates: list(8, 90),
    languages: list(8, 40),
    references: Array.from({ length: limits.people }, () => ({
      name: to(limits.person),
      about: to(limits.about),
      contact: to(limits.contact),
    })),
    own: list(4, 190),
    hidden: [],
  });
}

/** Texts that are easy and hard to place, for the tests (TOOL-14, TOOL-19). */
export const cvSamples: Record<string, Cv> = {
  usual: { ...mary, own: "Captain of the church choir", hidden: [] },
  boss: comfort,
  driver: daniel,
  school: james,
  short: readCv({ name: "A", work: [{ job: "B" }], skills: "C" }),
  "name only": readCv({ name: "Kpɛlɛ Ŋaŋa" }),
  long: full("Mandingo Kpelle Restaurant and Catering Service of Gbarnga City "),
  odd: full("W"),
};
