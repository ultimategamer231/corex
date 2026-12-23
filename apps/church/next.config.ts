import { securityHeaders, withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

const options = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  // Ushers scan members' QR codes with the phone's camera.
  camera: true,
  dev: process.env.NODE_ENV !== "production",
};

export default withSerwist(
  withCorex(
    {
      transpilePackages: ["@corex/core", "@corex/pdf", "@corex/product"],
      // PDFs render on the server with react-pdf's own Node build.
      serverExternalPackages: ["@react-pdf/renderer"],
      // An Excel list of members, up to 3 MB (lib/import.ts), or the photo of a receipt.
      experimental: { serverActions: { bodySizeLimit: "4mb" } },
      headers: () =>
        Promise.resolve([
          {
            // Members' pages never use the camera.
            source: "/:section(my|m)/:path*",
            headers: securityHeaders({ ...options, camera: false }),
          },
          {
            source: "/:section(link|stop|certificate)/:path*",
            headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
          },
        ]),
    },
    options,
  ),
);
