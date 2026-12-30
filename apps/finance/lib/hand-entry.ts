// An entry written by hand: what a person typed becomes the lines the database books
// (packages/db/finance/migrations/0016_closing.sql). The screen and the server use the same rules.
import { words } from "@/words";
import { minorOf } from "./amounts";

const E = words.closing.hand.errors;

export type HandLine = {
  key: string;
  account: string;
  debit: string;
  credit: string;
  memo: string;
};
export type BookedLine = { account: string; debit?: number; credit?: number; memo?: string };

const nothing = (typed: string) => !/[1-9]/.test(typed);
export const emptyHandLine = (l: HandLine) =>
  !l.account && nothing(l.debit) && nothing(l.credit) && !l.memo.trim();

/** What would be booked, what is still missing by line, and both sides. */
export function handWork(lines: readonly HandLine[], main: string, country: string) {
  const problems = new Map<string, string>();
  const booked: BookedLine[] = [];
  let debit = 0;
  let credit = 0;
  for (const l of lines) {
    if (emptyHandLine(l)) continue;
    const [left, right] = [l.debit, l.credit].map((typed) =>
      nothing(typed) ? 0 : minorOf(typed, main, country),
    );
    debit += left ?? 0;
    credit += right ?? 0;
    if (!l.account) problems.set(l.key, E.account);
    else if (left === null || right === null) problems.set(l.key, E.amount);
    else if (Boolean(left) === Boolean(right)) problems.set(l.key, E.side);
    else
      booked.push({
        account: l.account,
        ...(left ? { debit: left } : { credit: right ?? 0 }),
        ...(l.memo.trim() ? { memo: l.memo.trim() } : {}),
      });
  }
  return { problems, booked, debit, credit };
}
