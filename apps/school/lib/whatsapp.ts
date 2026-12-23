// Messages to a parent through WhatsApp's own "click to chat" link. Nothing is sent by the
// school system: WhatsApp opens with the text ready and the person presses send.

/** A phone number the way WhatsApp wants it: country code and digits. Null when unusable. */
export function whatsappNumber(phone: string | null | undefined, country = "231"): string | null {
  const international = /^\s*(\+|00)/.test(phone ?? "");
  let digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (!international) {
    if (digits.startsWith("0")) digits = country + digits.slice(1);
    // Written without the first 0 or the country code.
    else if (!digits.startsWith(country)) digits = country + digits;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export type ParentMessage = { key: string; label: string; text: string };

/** Ready-made messages; the person can change the words before sending. */
export function parentMessages(input: {
  greeting: string;
  guardian: string;
  school: string;
  /** The student's first name. */
  student: string;
  /** For example "US$75.00 and L$1,500.00"; leave out when the member may not see fees. */
  owes?: string | null;
  /** Leave out for members who do not handle attendance or grades. */
  absent?: boolean;
  results?: boolean;
}): ParentMessage[] {
  const { student } = input;
  const start = `${input.greeting} ${input.guardian}. This is ${input.school}.`;
  const messages: ParentMessage[] = [];
  if (input.owes)
    messages.push({
      key: "fees",
      label: "Fee reminder",
      text: `${start} ${student} has ${input.owes} left to pay. Please call us with any questions. Thank you.`,
    });
  if (input.absent)
    messages.push({
      key: "absent",
      label: "Absent today",
      text: `${start} ${student} is not in school today. Please let us know if everything is all right. Thank you.`,
    });
  if (input.results)
    messages.push({
      key: "results",
      label: "Results are out",
      text: `${start} ${student}'s results are ready. You can see them in the parent portal or collect the report card at the office. Thank you.`,
    });
  messages.push({ key: "own", label: "Your own words", text: `${start} ` });
  return messages;
}
