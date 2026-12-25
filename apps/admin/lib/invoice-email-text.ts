/** Days before the last day; only yearly invoices get the first one. */
export type ReminderStage = "7d" | "1d";

/** What an invoice for a next period pays for: a system Corex runs, or support only. */
export type Renews = "system" | "support" | null;

/** What happens after the due date, in the client's words (END-01). */
export function afterDueText(renews: Renews): string {
  if (renews === "system")
    return " This is the last day of your subscription. After it you can still look at your records and export them for 30 days, but nothing new can be saved until the invoice is paid.";
  if (renews === "support")
    return " This is the last day of your maintenance. Your system keeps working after it, but support and updates stop until the invoice is paid.";
  return "";
}

/** The subject and first lines of an invoice email or a reminder. */
export function invoiceEmailText(p: {
  number: string;
  company: string;
  amount: string;
  due: string;
  renews?: Renews;
  reminder?: ReminderStage;
}): { subject: string; heading: string; opening: string } {
  const { number, company, amount, due } = p;
  const after = afterDueText(p.renews ?? null);
  if (!p.reminder) {
    return {
      subject: `Invoice ${number} from ${company}`,
      heading: `Invoice ${number}`,
      opening: `Please find invoice ${number} for ${amount}, due ${due}.${after} The PDF is attached.`,
    };
  }
  return {
    subject: `Reminder: invoice ${number} from ${company} is due ${due}`,
    heading: `Reminder: invoice ${number}`,
    opening: `A reminder that invoice ${number} for ${amount} is due ${due}.${after} If you have already paid, thank you, and please ignore this message.`,
  };
}
