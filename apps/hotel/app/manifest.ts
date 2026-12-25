import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Corex Hotel",
    short_name: "Hotel",
    description: "Hotel and guesthouse management by Corex Digital Solutions.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#064644",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
