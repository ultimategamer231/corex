import { securityHeaders, withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

const options = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  // The front desk scans patient cards with the phone's or computer's camera.
  camera: true,
  dev: process.env.NODE_ENV !== "production",
};

export default withSerwist(
  withCorex(
    {
      transpilePackages: ["@corex/core", "@corex/pdf", "@corex/product"],
      // PDFs render on the server with react-pdf's own Node build.
      serverExternalPackages: ["@react-pdf/renderer"],
      // Patient attachments up to 10 MB travel in the form (CLN-06, lib/files.ts).
      experimental: { serverActions: { bodySizeLimit: "11mb" } },
      headers: () =>
        Promise.resolve([
          {
            // Patients who book never need the camera, and no other site learns what they opened.
            source: "/book/:path*",
            headers: [
              ...securityHeaders({ ...options, camera: false }),
              { key: "Referrer-Policy", value: "same-origin" },
            ],
          },
        ]),
    },
    options,
  ),
);
