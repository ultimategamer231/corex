import { withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

export default withSerwist(
  withCorex(
    {
      transpilePackages: ["@corex/core", "@corex/pdf", "@corex/product"],
      // PDFs render on the server with react-pdf's own Node build.
      serverExternalPackages: ["@react-pdf/renderer"],
      // The photo of a repair or a receipt.
      experimental: { serverActions: { bodySizeLimit: "4mb" } },
    },
    {
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      dev: process.env.NODE_ENV !== "production",
    },
  ),
);
