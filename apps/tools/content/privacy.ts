// The privacy page of Corex Tools. Every sentence is true for the code as it is (ACC-05):
// change it together with what the server and the database keep.
export const privacy = {
  title: "Privacy at Corex Tools",
  lead: "What you make here stays on your phone or computer. This page says what Corex keeps, and how you remove it.",
  /** The day of the last change. */
  changed: "2026-12-25",
  parts: [
    {
      title: "What you make",
      text: [
        "The words you type, your pictures and your finished files stay in your browser. They are never sent to Corex, also not when you have an account.",
        "On a phone your work is saved while you type. On a computer we ask first whether it is your own. “Clear everything” at the top of every tool removes it all from the device.",
        "When you send a file by WhatsApp or email, that app sends it. Then its own rules count.",
      ],
    },
    {
      title: "Your free account",
      text: [
        "You need an account only for downloads without the small Corex line. We then keep your name, your email address, your answer about news, the dates, and the first tool you used. We keep no phone number and no password.",
        "We use your email address for the codes you ask for. News comes only when you said yes, and every news email has a link to stop it with one tap.",
        "We do not sell or give away your details. Three companies work for us: Supabase stores the accounts, Vercel runs this website, and Resend sends the emails.",
      ],
    },
    {
      title: "How you change or delete it",
      text: [
        "Your account page shows everything we keep. You can change it there, or delete the account. Deleting works at once and signs you out on every phone.",
        "Our safety copies of the database are kept for up to 30 days. After that, a deleted account is gone from them too.",
        "An account that nobody uses for 2 years is deleted. We send one email 30 days before.",
      ],
    },
    {
      title: "Cookies and counting",
      text: [
        "Without an account we set no cookies. When you sign in, two small cookies keep you signed in on this device for up to 90 days, or until the browser closes on a shared computer.",
        "To stop misuse of the codes, we keep a scrambled form of your internet address for up to 2 days. Nobody can read the address from it.",
        "We count visits with Cloudflare Web Analytics. It sets no cookies and does not follow you to other websites. It never sees what you type.",
      ],
    },
  ],
  contact: {
    title: "Questions",
    text: "Write to us, and a person at Corex answers.",
    email: "hello@corexlr.com",
  },
} as const;
