// Every word a person reads in this app, by area. Pages and components take their texts from
// here, never from their own code; words.test.ts looks for texts elsewhere (FIN-93).
import { app, buttons, lists, offlinePage, status } from "./common";
import { device } from "./device";
import { home } from "./home";
import { books } from "./books";
import { menu } from "./menu";
import { pretend } from "./pretend";
import { reports } from "./reports";
import { start } from "./start";

const english = {
  app,
  books,
  buttons,
  device,
  home,
  lists,
  menu,
  offlinePage,
  reports,
  start,
  status,
};

export const words: typeof english =
  process.env.NEXT_PUBLIC_WORDS === "pretend" ? pretend(english) : english;
