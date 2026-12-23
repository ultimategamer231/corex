import { securityHeaders, withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

const options = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  // Staff scan a guest's QR code with the phone's camera.
  camera: true,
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
            // Presenter mode shows the guest's own card in a frame of the same app. Guest
            // pages also never use the camera, and links in them hold one-time codes.
            source: "/:section(me|t)/:path*",
            headers: securityHeaders({ ...options, camera: false, ownFrames: true }),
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
