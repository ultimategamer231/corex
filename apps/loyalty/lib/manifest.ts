// Two installable things from one app: the staff app, and a guest's own card. The card
// opens in the browser, because an installed app on an iPhone would not know the guest.
const ICONS = [
  { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
];

const COMMON = { background_color: "#F6FAF9", theme_color: "#064644", icons: ICONS };

const MANIFESTS = {
  staff: {
    ...COMMON,
    id: "/",
    name: "Corex Loyalty",
    short_name: "Loyalty",
    description: "Stamp cards and rewards by Corex Digital Solutions.",
    start_url: "/",
    display: "standalone",
  },
  card: {
    ...COMMON,
    id: "/me",
    name: "My stamp card",
    short_name: "My card",
    start_url: "/me",
    display: "browser",
  },
};

export function manifestResponse(which: keyof typeof MANIFESTS): Response {
  return Response.json(MANIFESTS[which], {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
