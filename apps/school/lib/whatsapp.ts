// Messages to a parent through WhatsApp's own "click to chat" link. Nothing is sent by the
// school system: WhatsApp opens with the text ready and the person presses send.

export { whatsappLink, whatsappNumber } from "@corex/core/phone";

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
