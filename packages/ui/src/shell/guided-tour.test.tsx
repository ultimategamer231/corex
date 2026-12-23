import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GuidedTour, type GuidedTourStop, type TourState } from "./guided-tour";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => push.mockClear());

const stops: GuidedTourStop[] = [
  { name: "Start", title: "Start here", text: "One page.", href: "/" },
  { name: "Students", title: "Every student", text: "In one place.", href: "/students" },
];

function Tour({ start }: { start: TourState }) {
  const [state, setState] = useState<TourState>(start);
  return (
    <>
      <nav aria-label="Main">
        <a href="/students">Students</a>
      </nav>
      <button type="button" onClick={() => setState("welcome")}>
        Take the tour
      </button>
      <GuidedTour
        state={state}
        onChange={setState}
        stops={stops}
        welcomeTitle="You are the Admin"
        welcomeLead="About a minute."
      />
    </>
  );
}

describe("guided tour", () => {
  it("opens each stop's page, goes back and finishes", async () => {
    const user = userEvent.setup();
    render(<Tour start="welcome" />);
    expect(screen.getByRole("dialog", { name: "You are the Admin" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Start the tour" }));
    expect(screen.getByRole("dialog", { name: "Start here" })).toHaveTextContent("Stop 1 of 2");
    expect(push).toHaveBeenLastCalledWith("/");
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next stop" }));
    expect(screen.getByRole("dialog", { name: "Every student" })).toHaveTextContent("Stop 2 of 2");
    expect(push).toHaveBeenLastCalledWith("/students");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("dialog", { name: "Start here" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next stop" }));
    await user.click(screen.getByRole("button", { name: "Finish" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("can be skipped, closed with Escape and started again", async () => {
    const user = userEvent.setup();
    render(<Tour start="welcome" />);
    await user.click(screen.getByRole("button", { name: "Explore on my own" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Take the tour" }));
    await user.click(screen.getByRole("button", { name: "Start the tour" }));
    await user.click(screen.getByRole("button", { name: "Skip the tour" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Take the tour" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
