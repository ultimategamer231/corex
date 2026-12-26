/** Words of the QR tool. */
export const qrKinds = {
  website: { name: "Website", ready: ["Visit our website", "See our menu", "Leave us a review"] },
  whatsapp: {
    name: "WhatsApp",
    ready: ["Scan to chat with us", "Order on WhatsApp", "Ask us a question"],
  },
  call: { name: "Call", ready: ["Scan to call us", "Call to order", "Need help? Call us"] },
  text: { name: "Text", ready: ["Scan to read", "Scan for a message", "Read our notice"] },
  wifi: { name: "Wi-Fi", ready: ["Join our Wi-Fi", "Free Wi-Fi for guests", "Scan to get online"] },
  contact: {
    name: "Contact",
    ready: ["Save our contact", "Keep our number", "Scan to save my card"],
  },
  email: {
    name: "Email",
    ready: ["Scan to write to us", "Send us an email", "Tell us what you think"],
  },
} as const;

export type QrKind = keyof typeof qrKinds;
export const qrKindList = Object.keys(qrKinds) as QrKind[];
