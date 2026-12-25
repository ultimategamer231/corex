import type { OpenerStyle } from "../components/opener";

/** The shortest time each style needs to make sense, in milliseconds. */
export const OPENER_MIN: Record<OpenerStyle, number> = { letters: 900, work: 650, circuit: 1150 };
/** However slow the connection is, the page shows by then. */
export const OPENER_MAX = 2600;

/** Runs while the page is still being read, before the app's own code. */
function opener(box: HTMLElement | null | undefined, min: number, max: number) {
  if (!box) return;
  try {
    // Phones only; and not in automated browsers, which would test the opener and not the page.
    if (innerWidth >= 768 || navigator.webdriver) return;
    if (sessionStorage.getItem("corex:opened")) return;
    sessionStorage.setItem("corex:opened", "1");
  } catch {
    // Storage is blocked: nothing would remember that it was shown, so it is not shown.
    return;
  }
  const started = Date.now();
  let leaving = false;
  const leave = () => {
    if (leaving) return;
    leaving = true;
    box.dataset.leave = "";
    // Hidden and not removed: React still owns this element.
    setTimeout(() => {
      delete box.dataset.on;
      delete box.dataset.leave;
    }, 500);
  };
  // The sign-in page has no menu, so an outline with a menu would be wrong there.
  if (/^\/(login|forgot-password|reset-password|invite)/.test(location.pathname))
    box.dataset.plain = "";
  box.dataset.on = "";
  addEventListener("load", () => setTimeout(leave, Math.max(0, min - (Date.now() - started))));
  setTimeout(leave, max);
  box.addEventListener("pointerdown", leave);
  addEventListener("keydown", leave, { once: true });
}

export function openerScript(style: OpenerStyle): string {
  return `(${opener.toString()})(document.currentScript.parentElement,${OPENER_MIN[style]},${OPENER_MAX})`;
}
