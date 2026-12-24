import { PlanCalculator } from "@/components/hub/plan-calculator";
import { ToolHero } from "@/components/hub/tool-hero";
import { JsonLd } from "@/components/json-ld";
import { Container } from "@/components/layout";
import { planCopy } from "@/content/hub/calculators";
import { codeTool } from "@/content/hub/tools";
import { pageMetadata } from "@/lib/seo";
import { calculatorSchema } from "@/lib/structured-data";

const tool = codeTool("plan-cost");

export const metadata = pageMetadata({
  title: tool.title,
  description: planCopy.description,
  path: `/hub/${tool.slug}`,
});

export default function PlanCostPage() {
  return (
    <>
      <JsonLd data={calculatorSchema(tool, planCopy.description)} />
      <ToolHero type={tool.type} title={tool.title} heading={planCopy.heading} />
      <PlanCalculator />
      <section className="bg-tint">
        <Container className="grid gap-9 py-[clamp(56px,6vw,88px)] md:grid-cols-2 md:gap-[72px]">
          {planCopy.choose.map((plan) => (
            <div key={plan.title}>
              <h2 className="text-[28px] font-bold tracking-[-0.015em]">{plan.title}</h2>
              <p className="mt-3 text-[clamp(18px,1.6vw,21px)] leading-normal text-ink-soft">
                {plan.text}
              </p>
            </div>
          ))}
        </Container>
      </section>
    </>
  );
}
