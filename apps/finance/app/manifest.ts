import type { MetadataRoute } from "next";
import { words } from "@/words";

/** Installable app (SPEC.md 10.2): Windows, Android and other platforms. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: words.app.name,
    short_name: words.app.short,
    description: words.app.about,
    start_url: "/",
    display: "standalone",
    background_color: "#F5F6FB",
    theme_color: "#2B2F92",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
