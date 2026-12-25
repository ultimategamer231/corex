import { TABLE_HEAD } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { Children, isValidElement, type ReactNode } from "react";
import { headingId, tableRows } from "@/lib/hub/guide";

/** The words inside an element, without its tags. */
function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") return String(child);
      return isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : "";
    })
    .join("");
}

/** Amounts line up on the right, words on the left. */
const isAmount = (text: string) => /^[-+]?[\d,.]+%?$/.test(text);

const minus = (text: string) => (/^-\d/.test(text) ? text.replace("-", "−") : text);

/**
 * A Markdown table with its title and note. The reader (next-mdx-remote) leaves Markdown
 * tables as one paragraph of text, so the rows are read from there.
 */
function Table({
  title,
  note,
  total,
  children,
}: {
  title: string;
  note?: string;
  /** Any value makes the last row a total. */
  total?: string;
  children: ReactNode;
}) {
  const [head = [], ...rows] = tableRows(textOf(children));
  const amounts = head.map((_, c) => rows.every((row) => !row[c] || isAmount(row[c])));
  const cell = "px-4 py-3 max-sm:px-2 max-sm:first:pl-3 max-sm:last:pr-3";
  const align = (c: number) => (c > 0 && amounts[c] ? "text-right" : "text-left");
  return (
    <figure className="my-3 overflow-hidden rounded-2xl border border-primary-dark">
      <div
        role="region"
        aria-label={title}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
        tabIndex={0}
        className="overflow-x-auto"
      >
        <table className="striped-rows w-full border-collapse text-base tabular-nums max-sm:text-[15px]">
          <caption
            className={cn(cell, "text-left font-display text-lg font-bold tracking-[-0.02em]")}
          >
            {title}
          </caption>
          <thead>
            <tr className={TABLE_HEAD}>
              {head.map((text, c) => (
                <th
                  key={c}
                  scope="col"
                  className={cn(cell, "text-[15px] font-bold max-sm:text-[13px]", align(c))}
                >
                  {text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const isTotal = total !== undefined && r === rows.length - 1;
              return (
                <tr
                  key={r}
                  className={cn("border-t border-border-subtle", isTotal && "bg-tint font-bold")}
                >
                  {head.map((_, c) =>
                    c === 0 ? (
                      <th
                        key={c}
                        scope="row"
                        className={cn(cell, "text-left", isTotal ? "font-bold" : "font-semibold")}
                      >
                        {row[c]}
                      </th>
                    ) : (
                      <td key={c} className={cn(cell, align(c), "whitespace-nowrap")}>
                        {minus(row[c] ?? "")}
                      </td>
                    ),
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {note ? (
        <figcaption className="border-t border-border-subtle px-4 py-3.5 text-[15px] leading-normal text-ink-soft">
          {note}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** Two amounts side by side that tell the point of a section. */
function Compare(props: {
  first: string;
  firstAmount: string;
  second: string;
  secondAmount: string;
  caption: string;
}) {
  return (
    <figure className="dark-surface my-3 rounded-[20px] bg-primary-dark p-[clamp(24px,3.4vw,40px)] text-white">
      <div className="grid items-end gap-x-10 gap-y-6 sm:grid-cols-2">
        {[
          [props.first, props.firstAmount, "text-white"],
          [props.second, props.secondAmount, "text-accent"],
        ].map(([name, amount, color]) => (
          <p key={name}>
            <span className="block text-base text-on-dark">{name}</span>
            <span
              className={cn(
                "mt-2 block font-display text-[clamp(64px,9vw,112px)] leading-none font-extrabold tracking-[-0.055em]",
                color,
              )}
            >
              {amount}
            </span>
          </p>
        ))}
      </div>
      <figcaption className="mt-5 text-[17px] text-on-dark">{props.caption}</figcaption>
    </figure>
  );
}

/** Words to copy into a message. */
function Message({ children }: { children: ReactNode }) {
  return (
    <blockquote className="my-1 max-w-[560px] rounded-2xl rounded-bl-sm bg-tint px-6 py-5 [&_p]:text-[18px]">
      {children}
    </blockquote>
  );
}

/** How the text of a guide looks. */
export const guideParts = {
  h2: ({ children }: { children?: ReactNode }) => (
    <h2
      id={headingId(textOf(children))}
      className="mt-10 scroll-mt-28 text-[clamp(27px,2.8vw,36px)] leading-[1.15] font-extrabold tracking-[-0.025em] text-balance"
    >
      {children}
    </h2>
  ),
  p: ({ children }: { children?: ReactNode }) => (
    <p className="text-[clamp(17px,1.4vw,19px)] leading-[1.65] text-pretty">{children}</p>
  ),
  ul: ({ children }: { children?: ReactNode }) => (
    <ul className="flex list-disc flex-col gap-2.5 pl-6 text-[clamp(17px,1.4vw,19px)] leading-[1.6] marker:text-primary">
      {children}
    </ul>
  ),
  ol: ({ children }: { children?: ReactNode }) => (
    <ol className="flex list-decimal flex-col gap-3 pl-7 text-[clamp(17px,1.4vw,19px)] leading-[1.6] marker:font-bold marker:text-primary">
      {children}
    </ol>
  ),
  li: ({ children }: { children?: ReactNode }) => <li className="pl-1">{children}</li>,
  a: ({ href = "", children }: { href?: string; children?: ReactNode }) => {
    const className =
      "font-semibold text-primary underline underline-offset-4 hover:text-primary-dark";
    return href.startsWith("/") ? (
      <Link href={href} className={className}>
        {children}
      </Link>
    ) : (
      <a href={href} rel="noopener" className={className}>
        {children}
      </a>
    );
  },
  Table,
  Compare,
  Message,
};
