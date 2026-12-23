// The guided tour of each public demo, for each role a visitor can choose. A stop opens
// its page and points at that page's menu entry, so `href` must be in the role's menu
// (tested in each app's lib/shell.test.tsx).
import type { DemoName } from "./demo.ts";

export type TourStop = {
  /** The page to show; also the menu entry to point at. */
  href: string;
  /** In the list on the welcome message. */
  name: string;
  title: string;
  text: string;
};

const stop = (href: string, name: string, title: string, text: string): TourStop => ({
  href,
  name,
  title,
  text,
});

const collegeStudents = stop(
  "/students",
  "A student's full record",
  "Every student in one place",
  "Search by name or number. Open a student to see their program, grades, attendance and fees together.",
);
const schoolStudents = stop(
  "/students",
  "A student's full record",
  "Every student in one place",
  "Search by name, or pick a class. Open a student to see their parents, grades and attendance, and write to the parent on WhatsApp.",
);
const feesPage = stop(
  "/fees",
  "Fees and payments",
  "Who has paid, and who has not",
  "Issue invoices for a whole term at once, record payments in USD or LRD and print the receipt.",
);
const schoolReports = stop(
  "/reports",
  "Reports to print or send",
  "Reports without the paperwork",
  "Choose a report and the dates. Print it, or download it for Excel.",
);
const schoolGrades = stop(
  "/grades",
  "Checking grades",
  "Nothing goes out unchecked",
  "Teachers submit their grades here. They are checked first, and only then do families see them.",
);
const takeAttendance = stop(
  "/attendance",
  "Attendance in one minute",
  "Take attendance, even without internet",
  "Pick your class and mark who is absent or late. If the internet drops, it is kept on your device and sent later.",
);
const familyGrades = stop(
  "/grades",
  "Grades and report cards",
  "Grades as soon as they are ready",
  "See the grades for each period and open the report card. No trip to the school office.",
);
const familyAttendance = stop(
  "/attendance",
  "Days in school",
  "Every day away or late",
  "See each day the class teacher marked absent or late, and how many days that is this semester.",
);
const familyFees = stop(
  "/fees",
  "Fees and receipts",
  "What is paid, and what is left",
  "Every invoice, payment and receipt, with the balance still to pay.",
);

export const DEMO_TOURS: Record<DemoName, Record<string, TourStop[]>> = {
  college: {
    admin: [
      stop(
        "/",
        "The college at a glance",
        "Start here every morning",
        "Students, fees and what is waiting for a decision, on one page.",
      ),
      collegeStudents,
      feesPage,
      schoolReports,
      stop(
        "/settings",
        "Staff and settings",
        "You decide who sees what",
        "Add staff and give each one a role. A role opens only the pages that person needs.",
      ),
    ],
    registrar: [
      stop(
        "/",
        "Your day at a glance",
        "Start here every morning",
        "Students by program, and the course plans waiting for you.",
      ),
      collegeStudents,
      stop(
        "/registration",
        "Course registration",
        "Course plans, checked for you",
        "Students plan their courses. Prerequisites, credit limits and free seats are already checked when a plan reaches you.",
      ),
      stop(
        "/academics",
        "Programs and courses",
        "Set the college up once",
        "Programs, courses, terms and class offerings. Everything else builds on them.",
      ),
      schoolGrades,
    ],
    instructor: [
      stop(
        "/",
        "Your classes at a glance",
        "Only your own classes",
        "You see the classes you teach, and nothing from anyone else's.",
      ),
      takeAttendance,
      stop(
        "/grades",
        "Entering grades",
        "Enter scores, the total is done for you",
        "Add your assessments and their weights. The final grade is worked out for you.",
      ),
    ],
    bursar: [
      stop(
        "/",
        "Money at a glance",
        "Start here every morning",
        "What came in, and what is still owed.",
      ),
      feesPage,
      schoolReports,
    ],
    student: [
      stop(
        "/",
        "Your semester at a glance",
        "Your semester on one page",
        "Your courses, grades and balance.",
      ),
      stop(
        "/planning",
        "Choosing courses",
        "Plan the semester yourself",
        "Pick your courses. You see at once if one is full or needs another course first.",
      ),
      familyGrades,
      familyFees,
    ],
  },
  highschool: {
    admin: [
      stop(
        "/",
        "The school at a glance",
        "Start here every morning",
        "Students, attendance and fees, on one page.",
      ),
      schoolStudents,
      stop(
        "/fees",
        "Fees, to look at",
        "Who has paid, and who has not",
        "You see every invoice and payment. Only the Finance Admin can change them.",
      ),
      schoolReports,
      stop(
        "/settings",
        "Staff and settings",
        "You decide who sees what",
        "Add staff and give each one a role. A role opens only the pages that person needs.",
      ),
    ],
    principal: [
      stop(
        "/",
        "The school at a glance",
        "Start here every morning",
        "Attendance, fees and the grades waiting for you, on one page.",
      ),
      stop(
        "/grades",
        "Approving grades",
        "Nothing goes out without you",
        "Teachers submit their grades here. Approve them and families see them at once, or send them back with a reason.",
      ),
      schoolStudents,
      stop(
        "/fees",
        "Fees, to look at",
        "Who has paid, and who has not",
        "You see every invoice and payment. Only the Finance Admin can change them.",
      ),
      stop(
        "/calendar",
        "The school calendar",
        "One calendar for everyone",
        "Add exams, meetings and holidays. Parents, students and staff see them at once.",
      ),
      stop(
        "/announcements",
        "Talking to families",
        "One message, the right people",
        "Write an announcement for everyone, or only for parents, students or teachers.",
      ),
    ],
    registrar: [
      stop(
        "/",
        "Your day at a glance",
        "Start here every morning",
        "How many students you have, and what needs your attention.",
      ),
      schoolStudents,
      stop(
        "/admissions",
        "Admitting a student",
        "A new student in five short steps",
        "Stop halfway and finish tomorrow. If a brother or sister is already here, pick the parent instead of typing again.",
      ),
      stop(
        "/academics",
        "Classes and subjects",
        "Set the school up once",
        "Classes, subjects and who teaches them. Everything else builds on them.",
      ),
      schoolGrades,
      stop(
        "/promotions",
        "The end of the year",
        "Move a whole class up in minutes",
        "The system suggests who is promoted. You make the final choice for every student.",
      ),
    ],
    teacher: [
      stop(
        "/",
        "Your classes at a glance",
        "Only your own classes",
        "You see the classes you teach, and nothing from anyone else's.",
      ),
      takeAttendance,
      stop(
        "/grades",
        "Entering grades",
        "One sheet for the whole class",
        "Type the grades, save as you go and submit them when you are done.",
      ),
    ],
    bursar: [
      stop(
        "/",
        "Money at a glance",
        "Start here every morning",
        "What came in, and what is still owed.",
      ),
      feesPage,
      stop(
        "/payments",
        "Checking payments",
        "Mobile money counts only once you confirm it",
        "Compare the reference with your statement, then confirm or reject it. The balance and the receipt follow by themselves.",
      ),
      schoolReports,
    ],
    student: [
      stop(
        "/",
        "Your term at a glance",
        "Your term on one page",
        "Your grades, attendance and balance.",
      ),
      familyAttendance,
      familyGrades,
      familyFees,
    ],
    parent: [
      stop(
        "/",
        "Your children at a glance",
        "All your children, one sign-in",
        "Comfort Doe has two children here. She sees both, and no one else's.",
      ),
      familyAttendance,
      familyGrades,
      familyFees,
    ],
  },
  clinic: {
    admin: [
      stop(
        "/",
        "The clinic at a glance",
        "Start here every morning",
        "Patients seen, appointments, the queue and money in, for today.",
      ),
      stop(
        "/patients",
        "Finding a patient",
        "Every patient in one place",
        "Search by name, number or phone. Medical notes stay private to the clinical staff, even from you.",
      ),
      stop(
        "/reports",
        "Reports to print or send",
        "Reports without the paperwork",
        "Choose a report and the dates. Print it, or download it for Excel.",
      ),
      stop(
        "/settings",
        "Staff, services and prices",
        "You decide who sees what",
        "Add staff, give each one a role and set the prices of your services.",
      ),
    ],
    doctor: [
      stop(
        "/",
        "Your day at a glance",
        "Start here every morning",
        "Your appointments and who is waiting.",
      ),
      stop(
        "/queue",
        "Who is waiting",
        "Call the next patient",
        "The queue moves as reception, the nurse and you work through it.",
      ),
      stop(
        "/patients",
        "A patient's history",
        "The whole history before you ask",
        "Open a patient to read past visits, allergies, vital signs and prescriptions, then write today's notes.",
      ),
    ],
    nurse: [
      stop(
        "/",
        "Your day at a glance",
        "Start here every morning",
        "Appointments, and who is waiting.",
      ),
      stop(
        "/queue",
        "Who is waiting",
        "Vital signs before the doctor",
        "Take the next patient, record their vital signs and pass them on to the doctor.",
      ),
      stop(
        "/patients",
        "Finding a patient",
        "Every patient in one place",
        "Search by name, number or phone. Allergies are shown first.",
      ),
    ],
    reception: [
      stop(
        "/",
        "Your day at a glance",
        "Start here every morning",
        "Today's appointments, and who is waiting.",
      ),
      stop(
        "/patients",
        "Registering a patient",
        "Register a patient once",
        "A warning appears if the person may already be here, so nobody gets two files.",
      ),
      stop(
        "/appointments",
        "Appointments",
        "No double bookings",
        "Pick a doctor and a time. A time that is taken cannot be booked again.",
      ),
      stop(
        "/queue",
        "The waiting queue",
        "Everyone knows who is next",
        "Add patients as they arrive. The nurse and the doctor see the same list.",
      ),
    ],
    cashier: [
      stop(
        "/",
        "Money at a glance",
        "Start here every morning",
        "What came in today, and what is still owed.",
      ),
      stop(
        "/billing",
        "Bills and payments",
        "From visit to receipt",
        "Open a bill, take the payment in USD or LRD and print the receipt.",
      ),
      stop(
        "/reports",
        "The end of the day",
        "Close the day without a calculator",
        "See the money received by method, and check it against the cash box.",
      ),
    ],
  },
  finance: {
    owner: [
      stop(
        "/",
        "The business at a glance",
        "How the business is doing",
        "The balance of every account, with income and expenses month by month.",
      ),
      stop(
        "/transactions",
        "Money in and out",
        "Every dollar, in and out",
        "All income and expenses in one list. An entry can be cancelled with a reason, never deleted.",
      ),
      stop(
        "/invoices",
        "Invoices",
        "Know who owes you",
        "Send an invoice, record what was paid and see what is late.",
      ),
      stop(
        "/payroll",
        "Payroll",
        "Pay your staff in minutes",
        "Deductions are worked out for you. The accountant prepares the payroll and you approve it.",
      ),
      stop(
        "/reports",
        "Reports",
        "Ready for the bank or your partners",
        "Income and expenses, account statements and more, for any period.",
      ),
    ],
    accountant: [
      stop(
        "/",
        "The books at a glance",
        "Start here every morning",
        "The balance of every account, with income and expenses month by month.",
      ),
      stop(
        "/transactions",
        "Money in and out",
        "Record it in a few seconds",
        "Income, expenses and transfers, in USD or LRD.",
      ),
      stop(
        "/invoices",
        "Invoices",
        "Know who owes the business",
        "Send an invoice, record what was paid and see what is late.",
      ),
      stop(
        "/payroll",
        "Payroll",
        "Payroll without the spreadsheet",
        "Deductions are worked out for you. The owner approves before anyone is paid.",
      ),
      stop(
        "/reports",
        "Reports",
        "Month end, already done",
        "Income and expenses, account statements and more, for any period.",
      ),
    ],
    staff: [
      stop(
        "/",
        "Your entries at a glance",
        "Only what you need",
        "You see your own entries. Balances, payroll and reports stay with the owner.",
      ),
      stop(
        "/transactions",
        "Recording a sale",
        "Record it in a few seconds",
        "A sale or an expense, in USD or LRD. It also works without internet.",
      ),
      stop(
        "/counterparties",
        "Customers and vendors",
        "Who you buy from and sell to",
        "Their phone numbers and details, ready when you record an entry.",
      ),
    ],
  },
  loyalty: {
    guest: [
      stop(
        "/me",
        "Your stamp card",
        "No app and no password",
        "Guests scan the code on the table, type a name, and this card opens. They show the code when they pay.",
      ),
      stop(
        "/me/menu",
        "Asking about the menu",
        "Ask, and get an answer at once",
        'Try "I have $10 and I don\'t eat meat". It answers from the menu, and knows what is sold out.',
      ),
      stop(
        "/me/rate",
        "Rating a visit",
        "The owner hears it first",
        "One to five stars and a few words. It goes to the owner, and guests can also leave a Google review.",
      ),
      stop(
        "/me/invite",
        "Bringing a friend",
        "Friends bring friends",
        "A guest sends this link. When the friend comes for the first time, the guest gets a free drink.",
      ),
    ],
    waiter: [
      stop(
        "/stamp",
        "Adding a stamp",
        "One scan, one stamp",
        "Scan the code on the guest's phone or type it, enter the bill, done. Your own guest in this demo is on this page.",
      ),
      stop(
        "/redeem",
        "Giving a reward",
        "The discount is worked out for you",
        "Scan the reward and enter the bill. You see what to charge, and the code cannot be used twice.",
      ),
      stop(
        "/today",
        "Today's stamps",
        "Everything you did today",
        "Pressed the wrong guest? Cancel the stamp here, with a reason the owner can read.",
      ),
      stop(
        "/menu",
        "What is sold out",
        "Tell every guest at once",
        "Switch a dish to sold out, and the assistant stops suggesting it from that moment.",
      ),
    ],
    owner: [
      stop(
        "/",
        "Who comes back",
        "Is it working? Look here",
        "How many guests come back, what they spend, and what the rewards cost you.",
      ),
      stop(
        "/guests",
        "Every guest",
        "You know your guests",
        "Their visits, their rewards and their birthday month. Search a name, and open it to see everything.",
      ),
      stop(
        "/messages",
        "Messages",
        "The message is already written",
        "Guests with a reward or a birthday, and guests you have not seen for a while. One press opens WhatsApp.",
      ),
      stop(
        "/ratings",
        "Ratings",
        "What guests really think",
        "Every rating with its comment, so you can put something right the same day.",
      ),
      stop(
        "/card",
        "The stamp card",
        "You decide the rewards",
        "Move the sliders and see the card change, with what it would cost you per guest.",
      ),
      stop(
        "/tables",
        "QR codes for the tables",
        "Print it, put it on the table",
        "One code per table, four to a page. Try it: scan one with your own phone and join.",
      ),
    ],
  },
};
