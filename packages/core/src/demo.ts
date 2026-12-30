// Public demo instances and their sign-ins (SPEC.md 11.1, 11.2). Shared by the seed
// and reset scripts (packages/db), the demo login pages and the website. No imports,
// so Node can run it directly from the scripts.

/** Published password of every demo account. */
export const DEMO_PASSWORD = "Demo@2026";

export type DemoName =
  "college" | "highschool" | "clinic" | "finance" | "loyalty" | "church" | "hotel";

export type DemoAccount = {
  /** Names the account when signing in or switching, and is the email's local part. */
  slug: string;
  /** Shown on the role cards and in the role switcher. */
  label: string;
  /** Membership role in the schema. */
  role: string;
  email: string;
  /** Display name of the fictional person. */
  name: string;
  /** One line on what this role can do, shown on the demo sign-in page. */
  summary?: string;
  /** Somebody without a sign-in, a customer or a member: the app opens their own page. */
  guest?: true;
};

export type DemoInstance = {
  name: DemoName;
  schema: string;
  /** The fictional organization, on every page, PDF and the demo sign-in page. */
  orgName: string;
  product: "school" | "clinic" | "finance" | "loyalty" | "church" | "hotel";
  /** Quote form product on the website (`/contact?product=`). */
  quoteProduct: string;
  /** Sign-ins published on the login page and the website. */
  accounts: DemoAccount[];
  /** Other fictional staff who teach classes; their passwords are random and never shown. */
  staff: DemoAccount[];
  /** Sign-in page copy. */
  pitch: { headline: string; lead: string };
};

/** What each published demo role can do, keyed by "<demo domain>:<slug>". */
const SUMMARIES: Record<string, string> = {
  "college:admin": "Sees everything: students, fees, reports and settings.",
  "college:registrar": "Admits students, approves course plans and locks grades.",
  "college:instructor": "Takes attendance and enters grades for their own classes.",
  "college:bursar": "Issues fee invoices, records payments and prints receipts.",
  "college:student": "Plans courses, and sees grades and the fee balance.",
  "school:admin": "Manages staff, students and settings. Looks at grades and fees.",
  "school:principal": "Approves grades, and sees students, attendance and fees.",
  "school:registrar": "Admits students, sets up classes and promotes them at year end.",
  "school:teacher": "Takes attendance and enters grades for their own classes.",
  "school:bursar": "Issues invoices, confirms payments and prints receipts.",
  "school:student": "Sees report cards, attendance and the fee balance.",
  "school:parent": "Follows their child's grades, attendance and fees.",
  "clinic:admin": "Sees patients, appointments, reports and settings, and manages staff.",
  "clinic:doctor": "Opens visits, writes notes, diagnoses and prescriptions.",
  "clinic:nurse": "Records vital signs and prepares patients for the doctor.",
  "clinic:reception": "Registers patients, books appointments and runs the queue.",
  "clinic:lab": "Sees the tests that doctors ask for and sends the results.",
  "clinic:pharmacist": "Gives out medicines and looks after the stock.",
  "clinic:cashier": "Bills visits, takes payments and prints receipts.",
  "clinic:patient": "Books a visit on their own phone, without an account.",
  "finance:owner": "Sees everything: balances, reports, payroll and settings.",
  "finance:accountant": "Records income and expenses, invoices customers, runs payroll.",
  "finance:staff": "Records day-to-day sales and expenses only.",
  "finance:auditor": "Reads the books and the history, and changes nothing.",
  "loyalty:guest": "Opens the stamp card on a phone, asks about the menu, uses rewards.",
  "loyalty:waiter": "Scans the guest's code, adds the stamp and gives the reward.",
  "loyalty:owner": "Sees who comes back, sends messages and decides the rewards.",
  "church:pastor": "Sees how the church is doing, approves spending, signs certificates.",
  "church:secretary": "Keeps members, families, events, messages and certificates.",
  "church:treasurer": "Records giving and pledges, checks mobile money, pays expenses.",
  "church:usher": "Checks people in at the door, even without internet.",
  "church:head": "Leads the choir: its members, its attendance, its visits.",
  "church:member": "Their own card, giving, events and Bible, on their phone.",
  "hotel:owner": "Sees every room, every dollar and who did what. Decides the prices.",
  "hotel:manager": "Runs the day: approves, checks money and closes the cash box.",
  "hotel:desk": "Books, checks guests in and out, and takes the money.",
  "hotel:housekeeper": "Sees which rooms to clean first, and nothing about money.",
  "hotel:restaurant": "Writes bills for tables, or puts them on a guest's room.",
  "hotel:guest": "Books a room on their own phone, without an account.",
};

const account = (
  domain: string,
  slug: string,
  label: string,
  role: string,
  name: string,
): DemoAccount => ({
  slug,
  label,
  role,
  email: `${slug}@${domain}`,
  name,
  summary: SUMMARIES[`${domain.split(".")[0]}:${slug}`],
});

export const DEMOS: Record<DemoName, DemoInstance> = {
  college: {
    name: "college",
    schema: "demo_college",
    orgName: "Corex International College",
    product: "school",
    quoteProduct: "school-college",
    accounts: [
      account("college.demo.corex.test", "admin", "Admin", "super_admin", "Korpo Wleh"),
      account("college.demo.corex.test", "registrar", "Registrar", "registrar", "Jartu Kollie"),
      account("college.demo.corex.test", "instructor", "Instructor", "instructor", "Emmanuel Toe"),
      account("college.demo.corex.test", "bursar", "Bursar", "bursar", "Hawa Sackor"),
      account("college.demo.corex.test", "student", "Student", "student", "Ama Kpadeh"),
    ],
    staff: [
      ["faculty1", "Josephine Mulbah"],
      ["faculty2", "Augustine Kiazolu"],
      ["faculty3", "Oretha Pewee"],
      ["faculty4", "Benedict Zinnah"],
      ["faculty5", "Garmai Tarr"],
      ["faculty6", "Darius Nyumah"],
    ].map(([slug = "", name = ""]) =>
      account("college.demo.corex.test", slug, "Instructor", "instructor", name),
    ),
    pitch: {
      headline: "Step into a working college.",
      lead: "300 sample students with courses, grades and fees. Change anything you like. You can switch roles at any time.",
    },
  },
  highschool: {
    name: "highschool",
    schema: "demo_highschool",
    orgName: "Corex International School",
    product: "school",
    quoteProduct: "school-highschool",
    accounts: [
      account("school.demo.corex.test", "admin", "Admin", "super_admin", "Rebecca Nagbe"),
      account("school.demo.corex.test", "principal", "Principal", "principal", "Joseph Tarpeh"),
      account("school.demo.corex.test", "registrar", "Registrar", "registrar", "Lusu Massaquoi"),
      account("school.demo.corex.test", "teacher", "Teacher", "teacher", "Musa Kromah"),
      account("school.demo.corex.test", "bursar", "Finance Admin", "bursar", "Patience Flomo"),
      account("school.demo.corex.test", "student", "Student", "student", "Kebeh Doe"),
      account("school.demo.corex.test", "parent", "Parent", "parent", "Comfort Doe"),
    ],
    // 18 class teachers (ABC to Grade 6), then 19 subject teachers.
    staff: [
      "Esther Karnga",
      "Samuel Dolo",
      "Watta Sumo",
      "Decontee Quaye",
      "Teta Garnett",
      "Martha Kpadeh",
      "Hannah Tarr",
      "Garmai Pewee",
      "Annie Freeman",
      "Felecia Howard",
      "Satta Jallah",
      "Josephine Mulbah",
      "Korpo Zinnah",
      "Victoria Dennis",
      "Oretha Gray",
      "Finda Kamara",
      "Leemu Barclay",
      "Yassah Toe",
      "Moses Fahnbulleh",
      "Precious Cole",
      "Francis Nyumah",
      "Isaac Yarkpawolo",
      "Weade Kiazolu",
      "Stephen Harris",
      "Boima Varney",
      "Zoe Cooper",
      "Thomas Kollie",
      "Siah Morris",
      "Lawrence Wleh",
      "Mamie Tamba",
      "Emmanuel Zayzay",
      "Hawa Sackor",
      "Richard Kpoto",
      "Sekou Kromah",
      "Kumba Flomo",
      "Edwin Massaquoi",
      "Sarah Pewee",
    ].map((name, i) =>
      account("school.demo.corex.test", `faculty${i + 1}`, "Teacher", "teacher", name),
    ),
    pitch: {
      headline: "Step into a working school.",
      lead: "1,008 sample students from ABC to Grade 12, with classes, grades and fees. Change anything you like. You can switch roles at any time.",
    },
  },
  clinic: {
    name: "clinic",
    schema: "demo_clinic",
    orgName: "Corex Medical Center",
    product: "clinic",
    quoteProduct: "clinic",
    accounts: [
      account("clinic.demo.corex.test", "admin", "Admin", "admin", "Siah Gray"),
      account("clinic.demo.corex.test", "doctor", "Doctor", "clinician", "Dr. Martha Tamba"),
      account("clinic.demo.corex.test", "nurse", "Nurse", "nurse", "Precious Kpoto"),
      account(
        "clinic.demo.corex.test",
        "reception",
        "Receptionist",
        "receptionist",
        "Mamie Cooper",
      ),
      account("clinic.demo.corex.test", "lab", "Lab", "lab", "Samuel Kerkula"),
      account("clinic.demo.corex.test", "pharmacist", "Pharmacist", "pharmacist", "Comfort Nyemah"),
      account("clinic.demo.corex.test", "cashier", "Cashier", "cashier", "Joseph Harris"),
      {
        ...account("clinic.demo.corex.test", "patient", "Patient", "patient", "On their own phone"),
        guest: true,
      },
    ],
    staff: [
      account("clinic.demo.corex.test", "doctor2", "Doctor", "clinician", "Dr. Francis Zayzay"),
      account("clinic.demo.corex.test", "doctor3", "Doctor", "clinician", "Dr. Weade Barclay"),
    ],
    pitch: {
      headline: "Step into a working medical center.",
      lead: "400 sample patients, a lab, 24 beds, a pharmacy and the bills. Change anything you like. You can switch roles at any time.",
    },
  },
  finance: {
    name: "finance",
    schema: "demo_finance",
    orgName: "Corex Trading Company",
    product: "finance",
    quoteProduct: "finance",
    accounts: [
      account("finance.demo.corex.test", "owner", "Owner", "owner", "Musu Johnson"),
      account("finance.demo.corex.test", "accountant", "Accountant", "accountant", "Prince Kollie"),
      account("finance.demo.corex.test", "staff", "Staff", "staff", "Fatu Kamara"),
      account("finance.demo.corex.test", "auditor", "Auditor", "auditor", "Comfort Gaye"),
    ],
    staff: [],
    pitch: {
      headline: "Step into a working business.",
      lead: "A year of sample income, expenses, invoices and payroll. Change anything you like. You can switch roles at any time.",
    },
  },
  loyalty: {
    name: "loyalty",
    schema: "demo_loyalty",
    orgName: "Corex Restaurant and Bar",
    product: "loyalty",
    quoteProduct: "loyalty",
    accounts: [
      {
        ...account("loyalty.demo.corex.test", "guest", "Guest", "guest", "On their own phone"),
        guest: true,
      },
      account("loyalty.demo.corex.test", "waiter", "Waiter", "waiter", "Varney Dolo"),
      account("loyalty.demo.corex.test", "owner", "Owner", "owner", "Satta Freeman"),
    ],
    staff: [
      account("loyalty.demo.corex.test", "manager", "Manager", "manager", "Prince Gbowee"),
      account("loyalty.demo.corex.test", "waiter2", "Waiter", "waiter", "Blessing Harris"),
      account("loyalty.demo.corex.test", "waiter3", "Waiter", "waiter", "Emmanuel Kpadeh"),
    ],
    pitch: {
      headline: "Turn a first visit into a tenth.",
      lead: "Guests scan the table, collect stamps and come back for their reward. Try it as the guest, the waiter or the owner.",
    },
  },
  church: {
    name: "church",
    schema: "demo_church",
    orgName: "Corex Community Church",
    product: "church",
    quoteProduct: "church",
    accounts: [
      account("church.demo.corex.test", "pastor", "Pastor", "admin", "Emmanuel Sumo"),
      account("church.demo.corex.test", "secretary", "Secretary", "secretary", "Comfort Johnson"),
      account("church.demo.corex.test", "treasurer", "Treasurer", "treasurer", "Moses Dennis"),
      account("church.demo.corex.test", "usher", "Usher", "usher", "Hawa Flomo"),
      account("church.demo.corex.test", "head", "Department head", "dept_head", "Decontee Paye"),
      {
        ...account("church.demo.corex.test", "member", "Member", "member", "Grace Toe"),
        guest: true,
      },
    ],
    staff: [
      account("church.demo.corex.test", "usher2", "Usher", "usher", "Boima Gray"),
      account("church.demo.corex.test", "usher3", "Usher", "usher", "Satta Quaye"),
      account("church.demo.corex.test", "head2", "Department head", "dept_head", "Varney Dolo"),
      account("church.demo.corex.test", "head3", "Department head", "dept_head", "Oretha Cole"),
    ],
    pitch: {
      headline: "Know every member by name.",
      lead: "486 sample members with attendance, giving, visits and events. Change anything you like. You can switch roles at any time.",
    },
  },
  hotel: {
    name: "hotel",
    schema: "demo_hotel",
    orgName: "Corex Guesthouse",
    product: "hotel",
    quoteProduct: "hotel",
    accounts: [
      account("hotel.demo.corex.test", "owner", "Owner", "admin", "Hawa Dukuly"),
      account("hotel.demo.corex.test", "manager", "Manager", "manager", "James Kollie"),
      account("hotel.demo.corex.test", "desk", "Front desk", "front_desk", "Miatta Johnson"),
      account("hotel.demo.corex.test", "housekeeper", "Housekeeper", "housekeeper", "Martha Zeah"),
      account("hotel.demo.corex.test", "restaurant", "Restaurant", "restaurant", "Alex Tokpah"),
      {
        ...account("hotel.demo.corex.test", "guest", "Guest", "guest", "On their own phone"),
        guest: true,
      },
    ],
    staff: [
      account("hotel.demo.corex.test", "desk2", "Front desk", "front_desk", "Boakai Fallah"),
      account(
        "hotel.demo.corex.test",
        "housekeeper2",
        "Housekeeper",
        "housekeeper",
        "Saah Tengbeh",
      ),
    ],
    pitch: {
      headline: "See every room at a glance.",
      lead: "24 sample rooms with guests, bills, a wedding and a restaurant. Change anything you like. You can switch roles at any time.",
    },
  },
};

/** Accounts with a sign-in: not Loyalty's or Hotel's guests, Church's members or the medical center's patients. */
export function signInAccounts(demo: DemoInstance): DemoAccount[] {
  return [...demo.accounts, ...demo.staff].filter((a) => !a.guest);
}

/** The published account a visitor asks for by slug, or null: staff accounts are never offered. */
export function demoAccount(demo: DemoInstance, slug: unknown): DemoAccount | null {
  return demo.accounts.find((a) => a.slug === slug) ?? null;
}

/** The role a demo account signs in as (for example "registrar"), or null for others. */
export function demoRoleFor(demo: DemoInstance, email: string): string | null {
  const e = email.trim().toLowerCase();
  return [...demo.accounts, ...demo.staff].find((a) => a.email === e)?.role ?? null;
}

/**
 * Tells Corex Admin that someone signed in to a demo (audit round F3), so the admin can
 * count demo visits per day, demo and role. Sends only the demo and the role, never the
 * address or anything about the visitor. Does nothing until DEMO_VISITS_URL and
 * DEMO_VISITS_SECRET are set, and never fails the sign-in.
 */
export async function reportDemoVisit(
  demo: DemoName,
  role: string,
  env: Record<string, string | undefined> = process.env,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const url = env.DEMO_VISITS_URL?.trim();
  const secret = env.DEMO_VISITS_SECRET?.trim();
  if (!url?.startsWith("https://") || !secret) return false;
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ demo, role }),
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
