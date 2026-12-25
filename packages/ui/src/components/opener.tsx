import type { CSSProperties } from "react";
import "../styles/opener.css";
import { openerScript } from "../lib/opener";

/** How a system opens on a phone. The more often it is opened in a hurry, the less it shows. */
export type OpenerStyle = "letters" | "work" | "circuit";

const order = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * The opening screen on phones, once each time a system is opened. Everything is in the
 * page's first HTML, so it shows before any of the app's code has arrived, and it leaves as
 * soon as the page can be used. A tap or a key skips it. Screen readers never meet it.
 * Put it first in the layouts for people who sign in; pages for visitors open directly.
 */
export function Opener({ style, name }: { style: OpenerStyle; name?: string }) {
  return (
    <div className="opener" data-style={style} aria-hidden="true" suppressHydrationWarning>
      {style === "work" ? <PageOutline /> : null}
      <svg viewBox="0 0 40 40" focusable="false" className="opener-mark">
        <circle cx="20" cy="20" r="20" fill="#0B6A67" />
        <g
          fill="none"
          stroke="#FF5A12"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path pathLength="1" d="M5 20h7l5-7h7" style={order(1)} />
          <path pathLength="1" d="M5 20h19" style={order(0)} />
          <path pathLength="1" d="M12 20l5 7h7" style={order(2)} />
          <circle cx="27" cy="13" r="2.6" style={order(1)} />
          <circle cx="27" cy="20" r="2.6" style={order(0)} />
          <circle cx="27" cy="27" r="2.6" style={order(2)} />
        </g>
      </svg>
      {style === "work" ? null : (
        <>
          <div className="opener-word">
            {[..."CoreX"].map((letter, i) => (
              <span key={i} style={order(i)}>
                {letter}
              </span>
            ))}
          </div>
          {/* Drawn by the stylesheet, so searching the page for these words finds the page. */}
          {name ? <div className="opener-name" data-name={name} /> : null}
        </>
      )}
      <script dangerouslySetInnerHTML={{ __html: openerScript(style) }} />
    </div>
  );
}

const bar = (width: number | string, height: number, radius?: number) => (
  <i style={{ width, height, ...(radius === undefined ? {} : { borderRadius: radius }) }} />
);

/** The top bar, some cards and the bottom bar of a page, in light grey. */
function PageOutline() {
  return (
    <div className="opener-outline">
      <div className="opener-outline-top">
        {bar(36, 36, 18)}
        {bar("38%", 16)}
      </div>
      <div className="opener-outline-page">
        {bar("46%", 26)}
        {bar("64%", 14)}
        {bar("100%", 104, 12)}
        {bar("100%", 104, 12)}
        {bar("100%", 190, 12)}
      </div>
      <div className="opener-outline-foot">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} style={{ width: 34, height: 24 }} />
        ))}
      </div>
    </div>
  );
}
