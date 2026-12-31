// Every word a person reads in this app, by area. Pages and components take their texts from
// here, never from their own code; words.test.ts looks for texts elsewhere (FIN-93).
import { accounts } from "./accounts";
import { attention } from "./attention";
import { bank } from "./bank";
import { closing } from "./closing";
import { contacts } from "./contacts";
import { approvals, budgets, costs, forecast, kept } from "./control";
import { starting } from "./starting";
import { app, buttons, lists, noPage, offlinePage, status } from "./common";
import { days } from "./days";
import { device } from "./device";
import { grants, shared } from "./grants";
import { guest } from "./guest";
import { history } from "./history";
import { home } from "./home";
import { books } from "./books";
import { buying } from "./buying";
import { menu } from "./menu";
import { money } from "./money";
import { packages } from "./package";
import { papers } from "./papers";
import { paying } from "./paying";
import { payroll } from "./payroll";
import { pretend } from "./pretend";
import { branches, hours, labels, projects } from "./projects";
import { reports } from "./reports";
import { repeating } from "./repeating";
import { selling } from "./selling";
import { setup } from "./setup";
import { start } from "./start";
import { loans } from "./loans";
import { stock } from "./stock";
import { things } from "./things";
import { taxes } from "./taxes";

const english = {
  accounts,
  app,
  approvals,
  attention,
  bank,
  budgets,
  closing,
  starting,
  contacts,
  costs,
  books,
  branches,
  buttons,
  buying,
  days,
  device,
  forecast,
  grants,
  guest,
  history,
  home,
  hours,
  kept,
  labels,
  lists,
  menu,
  money,
  noPage,
  offlinePage,
  package: packages,
  papers,
  paying,
  payroll,
  projects,
  reports,
  repeating,
  selling,
  setup,
  shared,
  start,
  stock,
  things,
  loans,
  taxes,
  status,
};

export const words: typeof english =
  process.env.NEXT_PUBLIC_WORDS === "pretend" ? pretend(english) : english;
