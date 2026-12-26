import type { MetadataRoute } from "next";
import { tools } from "@/content/tools";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: tools.name,
    short_name: "Tools",
    description: tools.description,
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
