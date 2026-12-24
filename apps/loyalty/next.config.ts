import { securityHeaders, withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

const options = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  // Staff scan a guest's QR code with the phone's camera.
  camera: true,
  // The demo's presenter mode shows two pages of this app in frames; other sites cannot.
  ownFrames: true,
  dev: process.env.NODE_ENV !== "production",
};

export default withSerwist(
  withCorex(
    {
      transpilePackages: ["@corex/core", "@corex/pdf", "@corex/product"],
      // PDFs render on the server with react-pdf's own Node build.
      serverExternalPackages: ["@react-pdf/renderer"],
      headers: () =>
        Promise.resolve([
          {
            // Guest pages never use the camera.
            source: "/:section(me|t)/:path*",
            headers: securityHeaders({ ...options, camera: false }),
          },
          {
            source: "/:section(link|stop)/:path*",
            headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
          },
        ]),
    },
    options,
  ),
);
