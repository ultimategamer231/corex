import { withCorex } from "@corex/config/next";
import { withSerwist } from "@serwist/turbopack";

// Pages may talk only to Corex Tools itself and to the visit counter (TOOL-01). There is
// no address of a database here on purpose: only the server talks to it.
export default withSerwist(
  withCorex(
    { transpilePackages: ["@corex/core", "@corex/product"] },
    {
      scriptSrc: ["https://static.cloudflareinsights.com"],
      connectSrc: ["https://cloudflareinsights.com"],
    },
  ),
);
