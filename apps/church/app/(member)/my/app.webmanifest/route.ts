import { getChurch } from "@/lib/my";

/** The member's page on the home screen of a phone, under the church's name. */
export async function GET() {
  const { orgName } = await getChurch();
  return Response.json(
    {
      id: "/my",
      name: orgName,
      short_name: orgName.length > 12 ? "My church" : orgName,
      description: `Your page at ${orgName}.`,
      start_url: "/my",
      scope: "/",
      display: "standalone",
      background_color: "#F6FAF9",
      theme_color: "#064644",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
