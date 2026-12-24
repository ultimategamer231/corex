// The ready-built systems (SPEC.md 6.1-6.3; Customer Loyalty: docs/loyalty.md; Church: docs/church.md).
import type { Shot } from "@/components/product-shot";
import type { PriceRow } from "./pricing";

export type ProductSlug = "school" | "clinic" | "finance" | "loyalty" | "church";
export type PreviewKind = ProductSlug;

export type Demo = {
  title: string;
  /** Subdomain under NEXT_PUBLIC_ROOT_DOMAIN (SPEC.md 11.1). */
  subdomain: string;
  /** The button that opens it. */
  button: string;
  /** Who a visitor can choose to be (SPEC.md 11.2). */
  roles: string[];
  /**
   * The demo is built but not online yet: pages offer a demonstration with this text
   * instead of a link. Remove it once the address answers.
   */
  soon?: string;
};

export type Product = {
  slug: ProductSlug;
  name: string;
  /** One line under the name on cards. */
  audience: string;
  badges: string[];
  tagline: string;
  /** Home page card: three key capabilities. */
  cardFeatures: [string, string, string];
  /** Software catalog entry. */
  catalog: { description: string; highlights: [string, string, string] };
  problemTitle: string;
  problemText: string;
  modules: { title: string; items: string[] }[];
  note?: string;
  editions?: { feature: string; college: string; highSchool: string }[];
  roles: { role: string; can: string }[];
  callout?: string;
  /** Real screens from the demo for the page hero (computer and phone), in public/screens. */
  shots: { desktop: Shot; phone: Shot };
  /** Screens shown in the Screenshots section (SPEC.md 6.3), each a real demo screen. */
  screens: { title: string; description: string; image: Shot }[];
  demos: [Demo, ...Demo[]];
  priceIds: PriceRow["id"][];
  faqs: { q: string; a: string }[];
};

export const products: Record<ProductSlug, Product> = {
  school: {
    slug: "school",
    name: "School Management",
    audience: "College/University and High School editions",
    badges: ["College / University", "High School"],
    tagline:
      "Admissions, academics, attendance, grades, fees and portals for colleges and high schools, with two editions built for how each one works.",
    cardFeatures: [
      "Admissions, student records and portals",
      "Grades, transcripts and report cards",
      "Fees and receipts in USD and LRD",
    ],
    catalog: {
      description:
        "Admissions, academics, attendance, grades, fees and portals in one system. Colleges get course planning, credits and GPA. High schools get sections, marking periods and report cards.",
      highlights: [
        "Students plan their courses online (College)",
        "Grades approved and locked by the registrar",
        "Transcripts and report cards on your letterhead",
      ],
    },
    problemTitle: "Stop chasing records across spreadsheets and paper files",
    problemText:
      "Grades sit in one teacher’s notebook, fee balances in another office, and transcripts are typed by hand. School Management keeps every record in one place, with approvals so results cannot change after they are published.",
    modules: [
      {
        title: "Admissions and records",
        items: [
          "Student registration with photo and guardians",
          "Generated student numbers with duplicate warnings",
          "Student and parent portals",
        ],
      },
      {
        title: "Academics",
        items: [
          "College: programs, courses, credits and prerequisites",
          "High School: grades, sections, subjects and marking periods",
          "Academic years and terms",
        ],
      },
      {
        title: "Course planning (College)",
        items: [
          "Students build a course plan when registration opens",
          "Checks for prerequisites, credit limits and full classes",
          "Registrar approves or returns each plan",
        ],
      },
      {
        title: "Attendance",
        items: [
          "Daily by class or by course session",
          "Works offline and syncs later",
          "Corrections recorded with a reason",
        ],
      },
      {
        title: "Grades and results",
        items: [
          "Teachers enter scores for their own classes only",
          "Registrar approves and locks results",
          "Transcripts, grade reports and report cards as PDF",
        ],
      },
      {
        title: "Fees",
        items: [
          "Fee items per program or grade",
          "Bulk invoices, part payments and receipts",
          "Debtor lists in USD and LRD",
        ],
      },
    ],
    editions: [
      {
        feature: "Structure",
        college: "Programs, departments, courses and credit hours",
        highSchool: "Grade levels, sections and subjects",
      },
      {
        feature: "Calendar",
        college: "Semesters with a registration window",
        highSchool: "Semesters with marking periods and exams",
      },
      {
        feature: "Grading",
        college: "Letter grades, GPA and CGPA",
        highSchool: "Scores from 0 to 100, period and semester averages",
      },
      {
        feature: "Course choice",
        college: "Students plan their own courses",
        highSchool: "Subjects come from the student’s section",
      },
      {
        feature: "Main documents",
        college: "Transcripts and semester grade reports",
        highSchool: "Report cards per period and semester",
      },
      {
        feature: "Year end",
        college: "Credits earned toward the program",
        highSchool: "Promotion decisions by the registrar",
      },
      { feature: "Parent portal", college: "Not included", highSchool: "Included" },
    ],
    roles: [
      { role: "Super Admin", can: "School settings, users and roles." },
      {
        role: "Registrar",
        can: "Admissions, academic setup, course plan approval, grade approval, transcripts and report cards.",
      },
      { role: "Instructor / Teacher", can: "Attendance and grades for their own classes only." },
      {
        role: "Principal",
        can: "Approves grades or sends them back, and sees students, fees and payments (High School).",
      },
      {
        role: "Bursar / Finance Admin",
        can: "Fee items, invoices, payments, receipts and fee reports.",
      },
      {
        role: "Student",
        can: "Own grades, attendance and balance. College students plan their courses.",
      },
      {
        role: "Parent",
        can: "Their children’s published grades, attendance and balance (High School).",
      },
    ],
    shots: {
      desktop: {
        src: "/screens/school-dashboard.webp",
        alt: "The registrar's dashboard in the College demo: 300 active students, students by program and course registrations to approve.",
      },
      phone: {
        src: "/screens/school-dashboard-phone.webp",
        alt: "The same dashboard on a phone.",
      },
    },
    screens: [
      {
        title: "Registrar dashboard",
        description:
          "Enrollment, attendance today, students by program and items waiting for approval.",
        image: {
          src: "/screens/school-dashboard.webp",
          alt: "The registrar's dashboard with students by program and course registrations to approve.",
        },
      },
      {
        title: "Course registration",
        description:
          "Each student's course plan, approved or returned by the registrar, with seats taken.",
        image: {
          src: "/screens/school-registration.webp",
          alt: "Course plans waiting for the registrar, with Approve and Reject buttons for each course.",
        },
      },
      {
        title: "Fees and receipts",
        description: "Invoices, part payments and debtor balances in USD and LRD.",
        image: {
          src: "/screens/school-fees.webp",
          alt: "The Fees page with amounts collected in LRD and USD and the button to issue term invoices.",
        },
      },
    ],
    demos: [
      {
        title: "High School demo",
        subdomain: "demo-school",
        button: "Try the High School demo",
        roles: ["Admin", "Principal", "Registrar", "Teacher", "Finance Admin", "Student", "Parent"],
      },
      {
        title: "College / University demo",
        subdomain: "demo-college",
        button: "Try the College demo",
        roles: ["Admin", "Registrar", "Instructor", "Bursar", "Student"],
      },
    ],
    priceIds: ["school-highschool", "school-college"],
    faqs: [
      {
        q: "Can we bring in our existing student records?",
        a: "Yes. We move your records in from Excel or your old system as a data migration add-on.",
      },
      {
        q: "Can we use our own grading scale?",
        a: "Yes. The grading scale, pass mark and marking periods are settings we configure for your school.",
      },
      {
        q: "Do parents need to install an app?",
        a: "No. The portal works in a phone browser and can be added to the home screen.",
      },
      {
        q: "Can a locked grade be changed?",
        a: "Only the registrar, or the Principal in a high school, can reopen it, and the reason is recorded.",
      },
    ],
  },
  clinic: {
    slug: "clinic",
    name: "Clinic Management",
    audience: "For outpatient clinics and medical centers",
    badges: ["Outpatient clinics", "Medical centers"],
    tagline:
      "Patient records, appointments and billing for outpatient clinics and medical centers.",
    cardFeatures: [
      "Patient records and visit history",
      "Appointments and walk-in queue",
      "Billing, receipts and daily cash report",
    ],
    catalog: {
      description:
        "Register patients, run appointments and the walk-in queue, record vitals and clinical notes, and bill each visit. Clinical notes are visible only to clinical staff.",
      highlights: [
        "Full visit history on one patient screen",
        "Every view of a patient record is logged",
        "Daily cash report and revenue by service",
      ],
    },
    problemTitle: "Find any patient’s history in seconds",
    problemText:
      "Paper cards get lost and visits go unbilled. Clinic Management puts registration, visits, vitals, notes and billing in one system, and keeps clinical notes away from staff who do not need them.",
    modules: [
      {
        title: "Patients",
        items: [
          "Registration with next of kin and allergy alerts",
          "Search by name, phone or patient number",
          "Possible duplicate patients flagged",
        ],
      },
      {
        title: "Appointments and queue",
        items: [
          "Day calendar for each doctor",
          "Double booking blocked",
          "Walk-in queue from arrival to doctor",
        ],
      },
      {
        title: "Visits",
        items: [
          "Nurses record vitals, even offline",
          "Doctors write and sign clinical notes",
          "Corrections saved as new versions",
        ],
      },
      {
        title: "Files",
        items: [
          "Attach scans and lab results as PDF or image",
          "Opened through links that expire",
          "Access follows clinical permissions",
        ],
      },
      {
        title: "Billing",
        items: [
          "Price list of your services",
          "Invoices per visit, part payments and receipts",
          "Self, insurance or company as payer",
        ],
      },
      {
        title: "Reports",
        items: [
          "Daily cash report",
          "Revenue by service",
          "Visits by period, exported to PDF and Excel",
        ],
      },
    ],
    roles: [
      {
        role: "Admin",
        can: "Settings, users, service price list and reports. No access to clinical notes.",
      },
      { role: "Doctor", can: "Opens visits, writes and signs notes, sees full patient history." },
      { role: "Nurse", can: "Records vitals and intake; sees vitals and allergies." },
      { role: "Receptionist", can: "Registers patients, books appointments and runs the queue." },
      { role: "Lab", can: "Sees the tests doctors ask for and sends the results." },
      { role: "Pharmacist", can: "Gives out medicines and looks after the stock." },
      { role: "Cashier", can: "Invoices, payments, receipts and balances." },
    ],
    callout:
      "Clinical notes are visible only to doctors, and vitals only to doctors and nurses. Every time a patient record is opened, the system records who opened it and when.",
    shots: {
      desktop: {
        src: "/screens/clinic-today.webp",
        alt: "The Today page in the Clinic demo: patients seen, appointments, the queue and visits per day.",
      },
      phone: { src: "/screens/clinic-today-phone.webp", alt: "The same page on a phone." },
    },
    screens: [
      {
        title: "Today",
        description: "Patients seen, appointments, the queue and visits over the last week.",
        image: {
          src: "/screens/clinic-today.webp",
          alt: "The Today page with patients seen, appointments, the queue and a chart of visits per day.",
        },
      },
      {
        title: "Walk-in queue",
        description: "Each patient from arrival, to the nurse, to the doctor.",
        image: {
          src: "/screens/clinic-queue.webp",
          alt: "The queue with each patient's arrival time and status, and a Send to nurse button.",
        },
      },
      {
        title: "Billing",
        description: "Bills from visit services, part payments and receipts.",
        image: {
          src: "/screens/clinic-billing.webp",
          alt: "The Billing page with visits still to bill and the list of bills in USD and LRD.",
        },
      },
    ],
    demos: [
      {
        title: "Clinic demo",
        subdomain: "demo-clinic",
        button: "Try the Clinic demo",
        roles: ["Admin", "Doctor", "Nurse", "Receptionist", "Lab", "Pharmacist", "Cashier"],
      },
    ],
    priceIds: ["clinic"],
    faqs: [
      {
        q: "Is patient data stored on staff phones?",
        a: "Only registrations and vitals entered offline, until they sync. Doctors’ notes are never stored on the device.",
      },
      {
        q: "Can we bill insurance companies?",
        a: "You can mark a visit as insurance- or company-paid and track the balance. Claim submission is not included.",
      },
      {
        q: "Does it include pharmacy stock or lab orders?",
        a: "Not in this version. We can build them on request.",
      },
      { q: "Are the demo patients real?", a: "No. Every patient in the demo is fictional." },
    ],
  },
  finance: {
    slug: "finance",
    name: "Financial Management",
    audience: "For small businesses and NGOs",
    badges: ["Small businesses", "NGOs"],
    tagline:
      "Income, expenses, invoices and payroll for small businesses and NGOs, in USD and LRD.",
    cardFeatures: [
      "Income and expenses across cash, bank and mobile money",
      "Invoices and monthly payroll with payslips",
      "Dashboards and reports you can export",
    ],
    catalog: {
      description:
        "Track money in and out across cash, bank and mobile money, send invoices, run monthly payroll and see where you stand on one dashboard.",
      highlights: [
        "Snap a receipt photo with each expense",
        "Payslips as PDF, with your own allowances and deductions",
        "Reports exported to Excel and PDF",
      ],
    },
    problemTitle: "Know where your money is, every day",
    problemText:
      "Cash in one drawer, mobile money on one phone, a bank account somewhere else. Financial Management brings them together so you can see income, spending and balances at a glance.",
    modules: [
      {
        title: "Income and expenses",
        items: [
          "Categories, customers and vendors",
          "Receipt photo on each expense",
          "New entries work offline",
        ],
      },
      {
        title: "Accounts",
        items: [
          "Cash, bank and mobile money",
          "Transfers between accounts",
          "Balances always up to date",
        ],
      },
      {
        title: "Invoices",
        items: ["Create and send as PDF", "Part payments and receipts", "List of overdue invoices"],
      },
      {
        title: "Payroll",
        items: [
          "Employees and monthly pay runs",
          "Your own allowances and deductions",
          "Payslips as PDF after owner approval",
        ],
      },
      {
        title: "Currencies",
        items: [
          "USD and LRD side by side",
          "Exchange rate saved on each transaction",
          "Past reports never shift",
        ],
      },
      {
        title: "Dashboard and reports",
        items: ["Income and expenses by month", "Spending by category", "Export to PDF and Excel"],
      },
    ],
    note: "Built for cash flow, invoices and payroll. It is not a full accounting package and does not replace your accountant.",
    roles: [
      { role: "Owner / Admin", can: "Everything, including settings, users and payroll approval." },
      { role: "Accountant", can: "Transactions, invoices, payroll preparation and reports." },
      { role: "Staff", can: "Records income and expenses only. No payroll or exports." },
    ],
    shots: {
      desktop: {
        src: "/screens/finance-overview.webp",
        alt: "The Overview page in the Finance demo with bank, cash and mobile money balances.",
      },
      phone: { src: "/screens/finance-overview-phone.webp", alt: "The same page on a phone." },
    },
    screens: [
      {
        title: "Overview",
        description: "Your bank, cash and mobile money balances, income and expenses.",
        image: {
          src: "/screens/finance-overview.webp",
          alt: "The Overview page with account balances in USD and LRD.",
        },
      },
      {
        title: "Unpaid invoices",
        description: "Who owes you, how much, and when it was due.",
        image: {
          src: "/screens/finance-invoices.webp",
          alt: "The list of unpaid invoices with customer, due date, total and balance.",
        },
      },
      {
        title: "Payroll",
        description: "Monthly runs approved by the owner, with payslips.",
        image: {
          src: "/screens/finance-payroll.webp",
          alt: "Payroll runs by month, each marked paid, with the number of payslips and net pay.",
        },
      },
    ],
    demos: [
      {
        title: "Finance demo",
        subdomain: "demo-finance",
        button: "Try the Finance demo",
        roles: ["Owner", "Accountant", "Staff"],
      },
    ],
    priceIds: ["finance"],
    faqs: [
      {
        q: "Does it calculate tax for us?",
        a: "No. You set your own deduction rates, and your accountant confirms them.",
      },
      { q: "Can staff see payroll?", a: "No. Staff can only record income and expenses." },
      {
        q: "Can we delete a wrong entry?",
        a: "Posted entries are voided with a reason instead, so the history stays complete.",
      },
      {
        q: "Can it track donor or grant funds?",
        a: "Not in this version. We can build it on request.",
      },
    ],
  },
  loyalty: {
    slug: "loyalty",
    name: "Customer Loyalty",
    audience: "For restaurants, bars and shops",
    badges: ["Restaurants and bars", "Other businesses"],
    tagline:
      "A stamp card on your guests’ phones. They scan the code on the table, collect a stamp each visit and come back for the reward.",
    cardFeatures: [
      "Stamp cards guests open with a scan, no app",
      "Rewards your staff check in seconds",
      "WhatsApp messages that bring guests back",
    ],
    catalog: {
      description:
        "Guests scan the code on the table and have a stamp card, with no app to install and no password. Staff scan the card when the guest pays, and you see who comes back.",
      highlights: [
        "You decide the rewards, for example half price on the 5th visit",
        "A limit on every discount, so a large bill never costs you too much",
        "A menu assistant that answers guests’ questions",
      ],
    },
    problemTitle: "Give first-time guests a reason to come back",
    problemText:
      "Paper cards get lost, and nobody knows who the regulars are. Customer Loyalty puts the card on the guest’s phone, reminds them when a reward is close, and shows you every stamp and every discount.",
    modules: [
      {
        title: "Joining",
        items: [
          "A QR code for each table, ready to print",
          "A name is enough: no app and no password",
          "Bring-a-friend rewards",
        ],
      },
      {
        title: "Stamp card and rewards",
        items: [
          "Your own rewards, for example 50% off visit 5 and 90% off visit 10",
          "A highest discount and a smallest bill",
          "Birthday treats",
        ],
      },
      {
        title: "At the counter",
        items: [
          "Staff scan the guest’s code with any phone",
          "The discount is worked out for them",
          "Each reward works once, and one stamp a day",
        ],
      },
      {
        title: "Messages",
        items: [
          "WhatsApp messages ready to send with one press",
          "Text messages through your own SMS provider, if you want them",
          "Only to guests who said yes, and at most one a week",
        ],
      },
      {
        title: "Menu and assistant",
        items: [
          "Your menu with prices, diets and allergens",
          "Guests ask, and get answers from your menu only",
          "Staff mark a dish as sold out with one press",
        ],
      },
      {
        title: "Ratings and reports",
        items: [
          "A rating after each visit",
          "Who comes back, and which day is busiest",
          "Discounts given against sales, exported to Excel and PDF",
        ],
      },
    ],
    note: "It works beside the till you have today. It does not take payments, orders or table bookings.",
    roles: [
      { role: "Owner", can: "Everything: rewards, limits, staff, reports and settings." },
      { role: "Manager", can: "Guests, messages, ratings, the menu and reports." },
      { role: "Waiter", can: "Adds stamps and gives rewards. Cannot list or export guests." },
      { role: "Guest", can: "Sees their own card, asks about the menu and rates a visit." },
    ],
    callout:
      "A phone number alone never opens a guest’s card. Every stamp and every discount shows who gave it and when.",
    shots: {
      desktop: {
        src: "/screens/loyalty-dashboard.webp",
        alt: "The owner's dashboard in the Loyalty demo: guests, how many came back, stamps this week and the average rating.",
      },
      phone: {
        src: "/screens/loyalty-card-phone.webp",
        alt: "A guest's stamp card on a phone, with the code to show the waiter.",
      },
    },
    screens: [
      {
        title: "Give a reward",
        description: "Scan the code, enter the bill, and the discount is worked out.",
        image: {
          src: "/screens/loyalty-reward.webp",
          alt: "The Give a reward page with a guest's 50% off reward, the bill and what the guest pays.",
        },
      },
      {
        title: "Messages",
        description: "Guests close to a reward, with a WhatsApp message ready to send.",
        image: {
          src: "/screens/loyalty-messages.webp",
          alt: "The Messages page with a list of guests to write to and a button to open WhatsApp.",
        },
      },
      {
        title: "Stamp card",
        description: "Set your own rewards, the highest discount and the smallest bill.",
        image: {
          src: "/screens/loyalty-program.webp",
          alt: "The Stamp card page where the owner sets the reward for each visit.",
        },
      },
    ],
    demos: [
      {
        title: "Loyalty demo",
        subdomain: "demo-loyalty",
        button: "Try the Loyalty demo",
        roles: ["Guest", "Waiter", "Owner"],
        soon: "We bring the demo to you. Scan the code as a guest, then see it as the waiter and the owner.",
      },
    ],
    priceIds: ["loyalty"],
    faqs: [
      {
        q: "Do guests need to install an app?",
        a: "No. They scan the code with their phone’s camera and the card opens in the browser.",
      },
      {
        q: "Can we choose our own rewards?",
        a: "Yes. You choose the visits, the discounts, the highest amount and how long a reward lasts. Cards already started keep the rewards they began with.",
      },
      {
        q: "What stops people from cheating?",
        a: "Only staff can add a stamp, one a day for each guest, and a reward code works once. You also see which member of staff gave each one.",
      },
      {
        q: "What do messages cost?",
        a: "Messages you send from your own WhatsApp cost nothing extra. For text messages you connect your own SMS provider and pay them directly.",
      },
      {
        q: "We are not a restaurant. Can we use it?",
        a: "Yes. It also suits cafés, salons, shops, hotels and garages. You choose the words and the rewards.",
      },
    ],
  },
  church: {
    slug: "church",
    name: "Church Management",
    audience: "For churches and their branches",
    badges: ["Churches", "Ministries with branches"],
    tagline:
      "Members, attendance, giving, pledges and follow-up in one place, with a page on each member’s phone.",
    cardFeatures: [
      "Check-in at the door, also without internet",
      "Offerings counted by two people, in USD and LRD",
      "A page for each member with their own giving",
    ],
    catalog: {
      description:
        "Know who came, who is missing and who needs a visit. Offerings are counted by two people, every dollar spent is approved, and each member sees their own giving on their phone.",
      highlights: [
        "Ushers check people in by name or QR code",
        "Pledges that show what was promised, paid and left",
        "One church or many branches, each with its own records",
      ],
    },
    problemTitle: "Look after people, and account for every offering",
    problemText:
      "Names sit in one notebook, the offering in another, and a member can be away for a month before anybody notices. Church Management keeps both together, shows who has been away, and gives your treasurer records the whole church can trust.",
    modules: [
      {
        title: "Members and departments",
        items: [
          "Families, departments and baptism records",
          "Your list moved in from Excel",
          "Printed member cards with a QR code",
        ],
      },
      {
        title: "At the door",
        items: [
          "Check-in by name or QR code, also offline",
          "Guests welcomed and written down",
          "Who has been away, with a list to call",
        ],
      },
      {
        title: "Offerings and giving",
        items: [
          "Two people count, and Corex compares them",
          "Tithes, offerings and mobile money, in USD and LRD",
          "A yearly giving statement for each member",
        ],
      },
      {
        title: "Pledges and expenses",
        items: [
          "Campaigns with what was promised, paid and left",
          "Expenses with receipts, approved before they are paid",
          "Nobody can approve money they asked for",
        ],
      },
      {
        title: "Soul-winning, events and messages",
        items: [
          "Follow-up from the first visit to baptism",
          "Events with a list of who is coming",
          "WhatsApp messages ready to send, and SMS if you want it",
        ],
      },
      {
        title: "Certificates, Bible and reports",
        items: [
          "Baptism, child dedication and marriage certificates",
          "The King James Bible with search",
          "Reports exported to Excel and PDF",
        ],
      },
    ],
    note: "It records money your church receives. It does not take payments itself: members give by cash, bank or mobile money as they do today.",
    roles: [
      { role: "Pastor", can: "Everything the church does, approvals, reports and settings." },
      { role: "Treasurer", can: "Offerings, giving, pledges, expenses and statements." },
      { role: "Secretary", can: "Members, attendance, events, messages and certificates." },
      { role: "Usher", can: "Checks people in and welcomes guests. Nothing else." },
      { role: "Department head", can: "Their own department and the people given to them." },
      { role: "Member", can: "Their own card, giving, pledges and events, on their phone." },
    ],
    callout:
      "Giving is private. Pastors see totals and not who gave what, unless the church decides otherwise. A closed offering is never changed: a correction is added with a reason.",
    shots: {
      desktop: {
        src: "/screens/church-dashboard.webp",
        alt: "The pastor's dashboard in the Church demo: members, attendance on Sundays, people in follow-up and what is waiting for approval.",
      },
      phone: {
        src: "/screens/church-member-phone.webp",
        alt: "A member's own page on a phone, with their card and QR code.",
      },
    },
    screens: [
      {
        title: "Giving",
        description: "Each Sunday’s offering, counted by two people and closed.",
        image: {
          src: "/screens/church-giving.webp",
          alt: "The Giving page with offerings by Sunday in US and Liberian dollars.",
        },
      },
      {
        title: "Soul-winning",
        description: "Everybody in follow-up, from the first visit to baptism.",
        image: {
          src: "/screens/church-follow-up.webp",
          alt: "The Soul-winning board with people grouped by how far their follow-up has come.",
        },
      },
      {
        title: "Pledges",
        description: "What was promised for the new roof, what was paid and what is left.",
        image: {
          src: "/screens/church-pledges.webp",
          alt: "The Pledges page with a campaign, the amount promised, paid and left.",
        },
      },
    ],
    demos: [
      {
        title: "Church demo",
        subdomain: "demo-church",
        button: "Try the Church demo",
        roles: ["Pastor", "Secretary", "Treasurer", "Usher", "Department head", "Member"],
        soon: "We bring the demo to you. Check people in as an usher, then see it as the pastor, the treasurer and a member.",
      },
    ],
    priceIds: ["church"],
    faqs: [
      {
        q: "Can everybody see what a member gives?",
        a: "No. The treasurer and the member see it. Pastors see totals only, unless the church decides that they may see names. Ushers and department heads see no giving at all.",
      },
      {
        q: "We have more than one branch. Does it work for us?",
        a: "Yes. Each branch sees its own members and money, and the head pastor and head treasurer see every branch. A member who moves keeps their history.",
      },
      {
        q: "Do members need to install an app?",
        a: "No. The church sends each member a private link, and their page opens in the browser of their phone. Members without a smartphone can use a printed card.",
      },
      {
        q: "What if there is no internet on Sunday?",
        a: "Ushers can keep checking people in. The names are saved on the phone and sent when the connection is back.",
      },
      {
        q: "Can members give through the system?",
        a: "Not directly. A member can tell the treasurer about a mobile money or bank payment, and it counts after the treasurer has found it in the account.",
      },
    ],
  },
};

export const productOrder: ProductSlug[] = ["school", "clinic", "finance", "loyalty", "church"];
