// What the form of hours sends, checked the same way on the server and on a device without internet.
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { minutesOf } from "./hours";

const E = words.hours.errors;

export const hoursSchema = z
  .object({
    id: z.uuid(),
    /** Not asked of staff: they write their own. */
    employee: z.union([z.literal(""), z.uuid()]).optional(),
    needs_who: z.literal("yes").optional(),
    date: z.iso.date({ error: E.day }),
    time: z.string({ error: E.time }).transform((typed, ctx) => {
      const minutes = minutesOf(typed);
      if (minutes === null) ctx.addIssue({ code: "custom", message: E.time });
      else if (minutes > 1440) ctx.addIssue({ code: "custom", message: E.long });
      return minutes ?? 0;
    }),
    project: z.union([z.literal(""), z.uuid()]).optional(),
    billable: z.string().optional(),
    note: optionalText.pipe(z.string().max(500).nullable()),
    /** What stood there when somebody opened hours to change them. */
    seen: z.string().max(64).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.needs_who && !v.employee)
      ctx.addIssue({ code: "custom", path: ["employee"], message: E.who });
    if (v.billable && !v.project)
      ctx.addIssue({ code: "custom", path: ["project"], message: E.project });
  });
export type HoursInput = z.output<typeof hoursSchema>;

/** For save_hours() and for the work of a device. */
export const hoursData = (d: HoursInput) => ({
  ...(d.employee ? { employee: d.employee } : {}),
  date: d.date,
  minutes: d.time,
  project: d.project || null,
  billable: d.billable !== undefined,
  note: d.note,
});
