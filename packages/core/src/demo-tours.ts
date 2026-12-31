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
        "The center at a glance",
        "Start here every morning",
        "Patients, bookings, the queue, what was billed and what needs your answer. Switch to the week or the month at the top.",
      ),
      stop(
        "/patients",
        "Finding a patient",
        "Every patient in one place",
        "Search by name, number or phone. Medical notes stay private to the clinical staff, even from you.",
      ),
      stop(
        "/refunds",
        "Money that goes back",
        "Two people for every refund",
        "The cashier asks, you decide. Both names stay on the record.",
      ),
      stop(
        "/reports",
        "Reports to print or send",
        "Reports without the paperwork",
        "Choose a report and the dates. Print it, or download it for Excel.",
      ),
      stop(
        "/activity",
        "Staff activity",
        "Who did what, and when",
        "Every payment, change and opened record has a name and a time. Nobody can edit this history, not even you.",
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
        "/my-patients",
        "Your patients",
        "Reception sends, you decide",
        "Accept a patient or say that you cannot. Then start the visit with whoever is next.",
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
        "The front desk",
        "Send patients to the right doctor",
        "Add patients as they arrive, see how busy each doctor is and send. Emergencies never wait for payment.",
      ),
    ],
    lab: [
      stop(
        "/",
        "The lab at a glance",
        "Start here every morning",
        "What waits, what is urgent and what you sent today.",
      ),
      stop(
        "/lab",
        "Tests and results",
        "From the doctor to the lab and back",
        "Open a test and fill in what you found. Low and high show up while you type. Your own normal values are under Tests and normal values.",
      ),
      stop(
        "/reports",
        "Your report",
        "How much the lab did",
        "How often each test was asked for, and how long the results took. Print it, or download it for Excel.",
      ),
    ],
    pharmacist: [
      stop(
        "/",
        "The pharmacy at a glance",
        "Start here every morning",
        "Who waits for a medicine, and what is running low.",
      ),
      stop(
        "/pharmacy",
        "Giving out medicines",
        "From the doctor to the patient",
        "See the prescription and the allergies, prepare it, and hand it over once it is paid. The stock counts itself.",
      ),
      stop(
        "/reports",
        "Your report",
        "What came in and what went out",
        "Each medicine with what is left and what to order. Print it, or download it for Excel.",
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
        "Open a bill, take cash and mobile money together, and print one receipt.",
      ),
      stop(
        "/products",
        "Product sales",
        "Glasses, crutches and more",
        "Sell a product with or without a visit, and tick it when the patient has it.",
      ),
      stop(
        "/reports",
        "The end of the day",
        "Close the day without a calculator",
        "See the money received by method, and check it against the cash box.",
      ),
    ],
    patient: [
      stop(
        "/book",
        "Booking a visit",
        "No app, no account, no waiting on the phone",
        "Patients open this page from a link or a printed code, say what they need and pick a free time.",
      ),
      stop(
        "/book",
        "What happens next",
        "The booking goes to the front desk",
        "Book a visit here, then switch to the Receptionist: it waits under Appointments, Online. If you typed a deposit, the Cashier checks it.",
      ),
    ],
  },
  finance: {
    owner: [
      stop(
        "/",
        "The business at a glance",
        "How the business is doing",
        "The money you have now, the profit of the month, and what waits for you.",
      ),
      stop(
        "/transactions",
        "Money in and out",
        "Write down a payment",
        "Choose what it was for and the books are kept for you. A large expense waits here until you agree to it.",
      ),
      stop(
        "/invoices",
        "Invoices and quotes",
        "See who still owes you",
        "Send an invoice with your logo, take part of a payment, and remind the customer who is late.",
      ),
      stop(
        "/paying",
        "Paying bills",
        "One prepares, another approves",
        "The accountant has a list of payments ready for you. Look at who gets what, then approve it or send it back. Salaries work the same way.",
      ),
      stop(
        "/forecast",
        "Forecast",
        "See trouble before it comes",
        "Open invoices, bills, salaries and taxes, day by day for up to 90 days. It names the day the money runs low.",
      ),
      stop(
        "/reports",
        "Reports",
        "Open any number",
        "Profit and loss, balance sheet, and what each project and branch earned. Press a figure to see what makes it, then print it or save it for Excel.",
      ),
    ],
    accountant: [
      stop(
        "/",
        "The books today",
        "What needs an accountant",
        "Debit and credit, what waits for a decision, and what is due soon.",
      ),
      stop(
        "/journal",
        "Journal",
        "Every entry, in order",
        "Both sides of every entry, with its document one press away. A mistake is corrected with a new entry.",
      ),
      stop(
        "/accounts",
        "Cash and bank",
        "The books and the bank agree",
        "Bring in the statement of the bank. Corex finds the entry of each line, and the month ends with a report. A cash box is counted here too.",
      ),
      stop(
        "/taxes",
        "Taxes",
        "From the invoice to the tax office",
        "The system adds up the tax of sales, and what you kept back from suppliers. You file the return and record the payment.",
      ),
      stop(
        "/closing",
        "Month end",
        "Close the month",
        "A list shows what is still to do. Then the month is locked and its figures are kept. Only the Owner can open it again.",
      ),
      stop(
        "/reports",
        "Reports",
        "Two ways to count, two periods side by side",
        "Count invoices when they are sent or when they are paid. Compare with last month or last year, and open every number.",
      ),
    ],
    auditor: [
      stop(
        "/",
        "The books today",
        "You read, and change nothing",
        "An outside accountant sees the books until the day the Owner chose. Salaries of single people stay hidden.",
      ),
      stop(
        "/reports",
        "Reports",
        "From a number to its paper",
        "Open any figure, then an entry behind it, then its invoice or receipt. Every file you take out is written down.",
      ),
      stop(
        "/owned",
        "What you own",
        "What the business owns",
        "Each vehicle and machine loses value every month by itself. What stands here is what stands in the balance sheet.",
      ),
      stop(
        "/closing",
        "Month end",
        "Closed months stay closed",
        "The figures of a closed month are kept, and checked against the books every night.",
      ),
      stop(
        "/history",
        "Who did what",
        "Every change has a name",
        "Who added, changed or cancelled something, when, and why.",
      ),
    ],
    staff: [
      stop(
        "/",
        "Your own work",
        "Only what you need",
        "You see your own entries. Balances, salaries and reports stay with the owner.",
      ),
      stop(
        "/transactions",
        "Write down a sale",
        "A sale or a purchase",
        "Enter the amount, choose what it was for, and take a photo of the receipt. It also works without internet.",
      ),
      stop(
        "/stock",
        "Stock",
        "What is on the shelf",
        "Count the goods and tick off what a supplier brings. You see how many there are, never what they cost.",
      ),
      stop(
        "/hours",
        "Hours",
        "Write down your hours",
        "A day, how long, and for which project. The office approves them, then they are paid and invoiced.",
      ),
      stop(
        "/counterparties",
        "Customers and suppliers",
        "Who you sell to and buy from",
        "Their phone numbers and details, ready when you write something down.",
      ),
    ],
  },
  church: {
    pastor: [
      stop(
        "/",
        "How the church is doing",
        "Your church in one look",
        "Who came on Sunday, who has stayed away, what was given, and what waits for you.",
      ),
      stop(
        "/members",
        "Every member",
        "Nobody gets lost",
        "Search a name and open it: family, departments, attendance, and a button to write on WhatsApp.",
      ),
      stop(
        "/soul-winning",
        "Following up new people",
        "From the first visit to the baptism",
        "Everybody your church meets has somebody who calls and visits them. You see who is waiting.",
      ),
      stop(
        "/expenses",
        "Approving expenses",
        "Nobody approves their own spending",
        "The treasurer asks, you approve, and only then it is paid. Try it with one that waits.",
      ),
      stop(
        "/certificates",
        "Certificates",
        "Sign it with one press",
        "Baptism, dedication, marriage and membership. A code on the paper shows that it is real.",
      ),
      stop(
        "/reports",
        "Reports",
        "Ready for the church meeting",
        "Attendance, giving, spending and growth, as PDF or Excel. Two currencies are never added together.",
      ),
    ],
    secretary: [
      stop(
        "/members",
        "The members",
        "Goodbye, notebook",
        "Add a member in a minute, or bring in your whole list from Excel. Print a card for each of them.",
      ),
      stop(
        "/attendance",
        "Who came",
        "Who came, and who did not",
        "Every service with its numbers, and the members nobody has seen for six weeks.",
      ),
      stop(
        "/events",
        "Events",
        "Know who is coming",
        "Members answer on their own phone. You see the names, and who does what on the day.",
      ),
      stop(
        "/messages",
        "Messages",
        "The message is already written",
        "Birthdays, new guests and members who stayed away. One press opens WhatsApp.",
      ),
      stop(
        "/certificates",
        "Certificates",
        "Prepare it, the pastor signs it",
        "Choose the member and the day. The certificate waits for the pastor, then you print it.",
      ),
    ],
    treasurer: [
      stop(
        "/giving",
        "Counting the offering",
        "Two people count, on their own",
        "Start a day and enter what you counted. Then switch to the Secretary and count again: the day closes only when both agree.",
      ),
      stop(
        "/pledges",
        "Pledges",
        "Promised, paid and left",
        "Each gift for the building fund counts by itself. You see who is nearly there.",
      ),
      stop(
        "/expenses",
        "Expenses",
        "Ask, wait, pay",
        "Write down what is needed. The pastor approves it, and you record what was really paid.",
      ),
      stop(
        "/reports",
        "Giving statements",
        "A statement for every member",
        "What each member gave in the year, as PDF, one by one or all together.",
      ),
    ],
    usher: [
      stop(
        "/door",
        "Checking people in",
        "Scan the card, done",
        "No card? Type the first letters of the name. It works without internet and sends itself later.",
      ),
      stop(
        "/door/guests",
        "Welcoming a guest",
        "A guest in ten seconds",
        "Name, phone and what they would like. Somebody calls them during the week.",
      ),
      stop(
        "/door/today",
        "Who is in",
        "Pressed the wrong name?",
        "Take it back here. You see names only, never phone numbers or giving.",
      ),
    ],
    head: [
      stop(
        "/departments",
        "The choir",
        "Only your own department",
        "Your members, how to reach them, and who came to practice.",
      ),
      stop(
        "/soul-winning",
        "Your visits",
        "The people you look after",
        "Write down a call or a visit, and choose what comes next. Late ones are on top.",
      ),
      stop(
        "/bible",
        "The Bible",
        "Read it on the big screen",
        "All 66 books of the King James Version, with search. It opens large for a projector.",
      ),
    ],
    member: [
      stop(
        "/my",
        "Your card",
        "No app and no password",
        "The secretary sends a link, and this page opens. The usher scans this code at the door.",
      ),
      stop(
        "/my/giving",
        "Your giving",
        "Only you and the treasurer",
        "What you gave this year, what is left of your pledge, and a statement as PDF.",
      ),
      stop(
        "/my/events",
        "Events",
        "Say if you are coming",
        "Answer with one press, and see what you were asked to do.",
      ),
      stop(
        "/my/bible",
        "The Bible",
        "Your Bible, without internet",
        "It stays on the phone once it was opened, so it also works where there is no network.",
      ),
    ],
  },
  hotel: {
    owner: [
      stop(
        "/",
        "The hotel at a glance",
        "How the hotel is doing today",
        "Who comes and who leaves, how many rooms are sold, and what waits for a decision.",
      ),
      stop(
        "/reports",
        "Reports",
        "Which nights sell, and which do not",
        "Rooms sold, money taken by each person, who still owes you. Take it with you as an Excel file.",
      ),
      stop(
        "/activity",
        "Staff activity",
        "Who did what, and when",
        "Every price, discount and cancelled payment with a name and a time. Nobody can delete a line.",
      ),
      stop(
        "/prices",
        "Rooms and prices",
        "Your prices, your seasons",
        "A price for the week, for the weekend and for Christmas. The front desk cannot change them.",
      ),
      stop(
        "/settings",
        "Settings",
        "Switch on only what you need",
        "Halls, companies, the restaurant, the booking page. What you do not use is not in the way.",
      ),
    ],
    manager: [
      stop(
        "/",
        "What waits for you",
        "Your decisions in one place",
        "Refunds, discounts, expenses and mobile money to check. Open one and decide.",
      ),
      stop(
        "/close",
        "Closing the day",
        "The cash is counted every evening",
        "One person counts, another closes. Yesterday evening waits here, with money missing.",
      ),
      stop(
        "/calendar",
        "The calendar",
        "Four weeks on one page",
        "The full weekend is a wedding. The top floor is closed for repairs, so nobody can book it.",
      ),
      stop(
        "/halls",
        "Halls and events",
        "The wedding: hall, food and rooms on one bill",
        "Open the wedding to see what it costs, what was paid and which rooms belong to it.",
      ),
      stop(
        "/companies",
        "Company accounts",
        "One invoice each month",
        "The company's people stay and leave without paying, and you send one invoice.",
      ),
    ],
    desk: [
      stop(
        "/today",
        "Your day",
        "Who comes, who leaves",
        "Press Check in when a guest arrives. Every room shows if it is clean.",
      ),
      stop(
        "/rooms",
        "The room board",
        "Every room, right now",
        "Free, taken, to clean or under repair. Press a room to see its guest.",
      ),
      stop(
        "/calendar",
        "The calendar",
        "Press a free night to book it",
        "A room can never be booked twice for the same night, also when two people press together.",
      ),
      stop(
        "/bills",
        "Bills",
        "US and Liberian dollars on one bill",
        "Nights, laundry and the restaurant come on it by themselves. Take cash or mobile money and print the receipt.",
      ),
      stop(
        "/messages",
        "Messages",
        "The message is already written",
        "Who arrives tomorrow, whose deposit is missing, whom to thank. One press opens WhatsApp.",
      ),
    ],
    housekeeper: [
      stop(
        "/clean",
        "Rooms to clean",
        "The most urgent room is first",
        "Press Start, then Clean. The front desk sees it at once and can give the room away.",
      ),
      stop(
        "/repairs",
        "Problems",
        "Something is broken? Say it here",
        "Choose the room and write what is wrong. It does not get lost on a piece of paper.",
      ),
      stop(
        "/found",
        "Lost and found",
        "What a guest forgot",
        "Write down what you found and in which room. The front desk sees who slept there.",
      ),
    ],
    restaurant: [
      stop(
        "/orders/new",
        "A new bill",
        "Press the dishes, done",
        "Choose the table and what was ordered. The bill adds up by itself.",
      ),
      stop(
        "/orders",
        "Open bills",
        "Pay now, or on the room",
        "Open a bill: take the money, or put it on the room of a guest who is staying here.",
      ),
      stop(
        "/menu",
        "The menu",
        "Sold out? One switch",
        "A dish that is sold out cannot be ordered until you switch it back on.",
      ),
    ],
    guest: [
      stop(
        "/book",
        "Booking a room",
        "No app and no account",
        "Guests open this page from a link or a printed code. They see which rooms are free and what they cost.",
      ),
      stop(
        "/book",
        "What happens next",
        "The booking goes to the front desk",
        "Book a room here, then switch to the Front desk: it waits under Bookings. If you typed a deposit, the Manager checks it.",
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
