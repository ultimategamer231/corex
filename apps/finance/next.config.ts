import { withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

export default withSerwist(
  withCorex(
    {
      transpilePackages: ["@corex/core", "@corex/pdf", "@corex/product"],
      // PDFs render on the server with react-pdf's own Node build.
      serverExternalPackages: ["@react-pdf/renderer"],
      // The fonts of the documents are read from the disk (lib/paper-fonts.ts), where a document
      // is printed or goes out by email.
      outputFileTracingIncludes: { "/**": ["./assets/fonts/*.woff"] },
      // Receipt photos up to 5 MB travel in the form (lib/files.ts).
      experimental: { serverActions: { bodySizeLimit: "6mb" } },
    },
    { supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL },
  ),
);
