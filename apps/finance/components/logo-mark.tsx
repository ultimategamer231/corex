import type * as React from "react";

/** The sign of this product: three sheets of a receipt book, booked, waiting and wrong. */
export function LogoMark(props: React.ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 34 34" aria-hidden="true" focusable="false" {...props}>
      <rect
        x="8"
        y="2"
        width="20"
        height="24"
        rx="2"
        className="stroke-danger-edge fill-danger-subtle"
      />
      <rect
        x="5"
        y="5"
        width="20"
        height="24"
        rx="2"
        className="stroke-wait-edge fill-warning-subtle"
      />
      <rect x="2" y="8" width="20" height="24" rx="2" className="fill-primary" />
      <path d="M7 15h10M7 20h10M7 25h6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
