import type { Metadata } from "next";
import { ToolLink } from "@/components/tool-link";
import { day } from "@/content/account";
import { privacy } from "@/content/privacy";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy",
  description: privacy.lead,
  path: "/privacy",
});

export default function PrivacyPage() {
  const link =
    "inline-flex min-h-11 items-center font-bold text-primary underline underline-offset-4";
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] py-[clamp(40px,6vw,80px)] outline-none"
    >
      <h1 className="text-[clamp(33px,4vw,48px)] leading-[1.05] font-extrabold tracking-[-0.035em]">
        {privacy.title}
      </h1>
      <p className="mt-4 max-w-[60ch] text-[clamp(18px,1.6vw,20px)] leading-normal text-ink-soft">
        {privacy.lead}
      </p>
      <div className="mt-10 grid max-w-[680px] gap-10">
        {privacy.parts.map((part) => (
          <section key={part.title}>
            <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{part.title}</h2>
            {part.text.map((text) => (
              <p key={text} className="mt-3 text-[17px] leading-relaxed">
                {text}
              </p>
            ))}
            {part.title === "How you change or delete it" ? (
              <ToolLink href="/account" className={link}>
                Open your account page
              </ToolLink>
            ) : null}
          </section>
        ))}
        <section>
          <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{privacy.contact.title}</h2>
          <p className="mt-3 text-[17px] leading-relaxed">{privacy.contact.text}</p>
          <a href={`mailto:${privacy.contact.email}`} className={link}>
            {privacy.contact.email}
          </a>
        </section>
        <p className="text-[15px] text-muted">Last changed on {day(privacy.changed)}.</p>
      </div>
    </main>
  );
}
