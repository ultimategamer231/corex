// An invented person, shown in the looks until somebody types their own words.
import { type Cv, readCv } from "./draft";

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
  numbers: [
    { number: "5", about: "years in accounts" },
    { number: "80", about: "sales a day" },
    { number: "2", about: "audits without corrections" },
  ],
});
