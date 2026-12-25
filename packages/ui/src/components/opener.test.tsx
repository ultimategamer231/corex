import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPENER_MAX, OPENER_MIN, openerScript } from "../lib/opener";
import { Opener } from "./opener";

function open(width: number, path = "/", style: "letters" | "work" = "letters") {
  vi.stubGlobal("innerWidth", width);
  window.history.pushState({}, "", path);
  const { container } = render(<Opener style={style} name="School Management" />);
  const box = container.querySelector<HTMLElement>(".opener");
  if (!box) throw new Error("no opener");
  // jsdom does not run scripts that React renders; the browser runs this same text.
  const run = new Function("document", openerScript(style)) as (d: unknown) => void;
  run({ currentScript: { parentElement: box } });
  return box;
}

describe("Opener", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows on a phone, and leaves when the page is ready", () => {
    const box = open(390);
    expect(box).toHaveAttribute("data-on");
    window.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(OPENER_MIN.letters - 1);
    expect(box).not.toHaveAttribute("data-leave");
    vi.advanceTimersByTime(1);
    expect(box).toHaveAttribute("data-leave");
    vi.advanceTimersByTime(500);
    expect(box).not.toHaveAttribute("data-on");
  });

  it("shows once each time the system is opened", () => {
    open(390);
    expect(open(390)).not.toHaveAttribute("data-on");
  });

  it("does not show on tablets and computers", () => {
    expect(open(768)).not.toHaveAttribute("data-on");
  });

  it("leaves by itself when the page never finishes loading", () => {
    const box = open(390);
    vi.advanceTimersByTime(OPENER_MAX + 500);
    expect(box).not.toHaveAttribute("data-on");
  });

  it("can be skipped with a tap or a key", () => {
    const box = open(390);
    box.dispatchEvent(new Event("pointerdown"));
    expect(box).toHaveAttribute("data-leave");
    sessionStorage.clear();
    const again = open(390);
    window.dispatchEvent(new Event("keydown"));
    expect(again).toHaveAttribute("data-leave");
  });

  it("draws no page outline on the sign-in page", () => {
    expect(open(390, "/login", "work")).toHaveAttribute("data-plain");
  });

  it("does not show where storage is blocked, because it would come back on every page", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      clear: () => undefined,
    });
    expect(open(390)).not.toHaveAttribute("data-on");
  });

  it("is hidden from screen readers and adds no words to the page", () => {
    const box = open(390);
    expect(box).toHaveAttribute("aria-hidden", "true");
    expect(box.textContent).not.toContain("School Management");
  });
});
