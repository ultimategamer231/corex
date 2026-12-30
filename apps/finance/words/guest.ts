/** What a customer reads behind a private link. */
export const guest = {
  download: "Download as PDF",
  payTitle: "Did you pay already?",
  payAbout: (business: string) =>
    `Tell ${business}. They look in their account and write it down. This page never asks for a card or a password.`,
  how: "How you paid",
  choose: "Choose one",
  reference: "Reference of the payment",
  referenceHint: "So they find it faster.",
  note: "Anything else",
  send: "I have paid",
  sent: (business: string) => `Thank you. ${business} will look for your payment.`,
  paid: "This is paid. Thank you.",
  tooMany: "They have your message already. Please wait until they looked.",
  goneTitle: "This link does not work any more",
  goneAbout: "Ask the business that sent it for a new one.",
  goneShort: "This link does not work any more.",
  demo: "In the demo no message is sent.",
  method: "Choose how you paid",
  check: "Please look at the marked fields.",
  title: "Your document",
  about: "A private link. Please do not pass it on.",
};
