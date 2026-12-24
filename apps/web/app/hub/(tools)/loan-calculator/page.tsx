import { Suspense } from "react";
import { LoanCalculator, LoanCalculatorFromAddress } from "@/components/hub/loan-calculator";
import { NextTools } from "@/components/hub/next-tools";
import { ToolHero } from "@/components/hub/tool-hero";
import { JsonLd } from "@/components/json-ld";
import { loanCopy } from "@/content/hub/calculators";
import { codeTool } from "@/content/hub/tools";
import { pageMetadata } from "@/lib/seo";
import { calculatorSchema } from "@/lib/structured-data";

const tool = codeTool("loan-calculator");

export const metadata = pageMetadata({
  title: tool.title,
  description: loanCopy.description,
  path: `/hub/${tool.slug}`,
});

export default function LoanCalculatorPage() {
  const { next } = loanCopy;
  return (
    <>
      <JsonLd data={calculatorSchema(tool, loanCopy.description)} />
      <ToolHero type={tool.type} title={tool.title} heading={loanCopy.heading} />
      {/* The page is ready-made with the example; numbers in the address come after. */}
      <Suspense fallback={<LoanCalculator />}>
        <LoanCalculatorFromAddress />
      </Suspense>
      <NextTools title={next.title} slugs={next.slugs} other={[next.system]} />
    </>
  );
}
