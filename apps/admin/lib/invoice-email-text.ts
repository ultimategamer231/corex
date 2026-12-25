/** Yearly: 14 and 3 days before the due date. Monthly: once, when it is late. */
export type ReminderStage = "14d" | "3d" | "late";

/** The subject and first lines of an invoice email or a reminder. */
export function invoiceEmailText(p: {
  number: string;
  company: string;
  amount: string;
  due: string;
  reminder?: ReminderStage;
}): { subject: string; heading: string; opening: string } {
  const { number, company, amount, due } = p;
  if (!p.reminder) {
    return {
      subject: `Invoice ${number} from ${company}`,
      heading: `Invoice ${number}`,
      opening: `Please find invoice ${number} for ${amount}, due ${due}. The PDF is attached.`,
    };
  }
  const paid = "If you have already paid, thank you, and please ignore this message.";
  return p.reminder === "late"
    ? {
        subject: `Reminder: invoice ${number} from ${company} was due ${due}`,
        heading: `Reminder: invoice ${number}`,
        opening: `Invoice ${number} was due ${due}, and ${amount} is not paid yet. ${paid} If you need more time, please reply and tell us.`,
      }
    : {
        subject: `Reminder: invoice ${number} from ${company} is due ${due}`,
        heading: `Reminder: invoice ${number}`,
        opening: `A reminder that invoice ${number} for ${amount} is due ${due}. ${paid}`,
      };
}
