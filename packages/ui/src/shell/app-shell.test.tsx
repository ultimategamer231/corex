import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell, type AppShellProps } from "./app-shell";

const pathname = vi.hoisted(() => ({ current: "/students" }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useSearchParams: () => new URLSearchParams(),
}));

const nav: AppShellProps["nav"] = [
  { href: "/", label: "Dashboard", icon: <svg />, exact: true, primary: true },
  { href: "/students", label: "Students", icon: <svg />, primary: true },
  { href: "/grades", label: "Grades", icon: <svg />, primary: true },
  { href: "/fees", label: "Fees and receipts", shortLabel: "Fees", icon: <svg />, primary: true },
  { href: "/reports", label: "Reports", icon: <svg /> },
  { href: "/settings", label: "Settings", icon: <svg /> },
];

function renderShell(props: Partial<AppShellProps> = {}) {
  return render(
    <AppShell
      org={{ name: "Sample College" }}
      nav={nav}
      user={{ displayName: "Jartu Kollie", roleLabel: "Registrar" }}
      {...props}
    >
      <h1>Students</h1>
    </AppShell>,
  );
}

function setOnline(value: boolean) {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value);
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

beforeEach(() => {
  pathname.current = "/students";
  window.localStorage.setItem("corex.sidebar.collapsed", "0");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AppShell", () => {
  it("shows the organization name passed in from settings (CORE-01)", () => {
    renderShell({ org: { name: "Bethel High School" } });
    expect(screen.getByText("Bethel High School")).toBeInTheDocument();
  });

  it("puts top bar actions in the banner, before the user menu", () => {
    renderShell({ topBarActions: <button type="button">Search</button> });
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("button", { name: "Search" })).toBeInTheDocument();
  });

  it("starts with a skip link that targets the main landmark", async () => {
    renderShell();
    await userEvent.tab();
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("marks the current section in the navigation", () => {
    pathname.current = "/students/42";
    renderShell();
    const current = screen
      .getAllByRole("link", { name: "Students" })
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.length).toBeGreaterThan(0);
    for (const link of screen.getAllByRole("link", { name: "Dashboard" })) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("collapses the sidebar but keeps link names for screen readers", async () => {
    renderShell();
    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(window.localStorage.getItem("corex.sidebar.collapsed")).toBe("1");
    expect(screen.getAllByRole("link", { name: "Reports" }).length).toBeGreaterThan(0);
  });

  it("shows online and offline status with the pending-sync count", () => {
    renderShell({ pendingSyncCount: 3 });
    const status = screen.getAllByRole("status")[0];
    if (!status) throw new Error("status region missing");
    setOnline(true);
    expect(within(status).getByText("Online")).toBeInTheDocument();
    expect(status).toHaveTextContent("3 changes waiting");
    setOnline(false);
    expect(within(status).getByText("Offline")).toBeInTheDocument();
  });

  it("uses singular wording for one pending change and hides the count at zero", () => {
    const { rerender } = renderShell({ pendingSyncCount: 1 });
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("1 change waiting");
    rerender(
      <AppShell
        org={{ name: "Sample College" }}
        nav={nav}
        user={{ displayName: "Jartu Kollie", roleLabel: "Registrar" }}
        pendingSyncCount={0}
      >
        <p>content</p>
      </AppShell>,
    );
    expect(screen.queryByText(/waiting/)).not.toBeInTheDocument();
  });

  it("puts extra sections under More in the mobile bar", async () => {
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const dialog = await screen.findByRole("dialog", { name: "More" });
    expect(within(dialog).getByRole("link", { name: "Reports" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: "Students" })).not.toBeInTheDocument();
  });

  it("uses the short label in the phone bar and the full one in the sidebar", () => {
    renderShell();
    const bars = screen.getAllByRole("navigation", { name: "Main" });
    expect(bars.some((n) => within(n).queryByRole("link", { name: "Fees" }))).toBe(true);
    expect(bars.some((n) => within(n).queryByRole("link", { name: "Fees and receipts" }))).toBe(
      true,
    );
  });

  it("shows a loading bar from a tap on a link until the next page arrives", async () => {
    render(
      <AppShell
        org={{ name: "Sample College" }}
        nav={nav}
        user={{ displayName: "Jartu Kollie", roleLabel: "Registrar" }}
      >
        {/* Like a Next.js link: it cancels the browser's own navigation. */}
        <a href="/reports/new" onClick={(e) => e.preventDefault()}>
          Add report
        </a>
        <a href="/reports/1/pdf">Report PDF</a>
      </AppShell>,
    );
    expect(screen.queryByText("Loading page")).not.toBeInTheDocument();
    // A file download is not a page.
    await userEvent.click(screen.getByRole("link", { name: "Report PDF" }));
    expect(screen.queryByText("Loading page")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Add report" }));
    expect(await screen.findByText("Loading page")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "true");
  });

  it("shows the loading bar when a search form is sent, not when a form saves", async () => {
    // A form that saves handles the submit itself (preventDefault), like ActionForm.
    // jsdom cannot load another page, so the search is stopped after the shell sees it.
    const stop = (e: Event) => e.preventDefault();
    window.addEventListener("submit", stop);
    render(
      <AppShell
        org={{ name: "Sample College" }}
        nav={nav}
        user={{ displayName: "Jartu Kollie", roleLabel: "Registrar" }}
      >
        <form method="post" aria-label="Save" onSubmit={(e) => e.preventDefault()}>
          <button type="submit">Save</button>
        </form>
        <form role="search" aria-label="Find">
          <input name="q" aria-label="Name" />
          <button type="submit">Search</button>
        </form>
      </AppShell>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByText("Loading page")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("Loading page")).toBeInTheDocument();
    window.removeEventListener("submit", stop);
  });

  /** The phone's account menu is in the top bar, the computer's at the foot of the sidebar. */
  const places = ["banner", "complementary"] as const;
  const accountMenu = (place: (typeof places)[number]) =>
    within(screen.getByRole(place)).getByRole("button", {
      name: /^Account menu for Jartu Kollie, Registrar/,
    });

  it.each(places)("signs out from the keyboard-accessible account menu (%s)", async (place) => {
    const onSignOut = vi.fn();
    renderShell({ onSignOut });
    accountMenu(place).focus();
    await userEvent.keyboard("{Enter}");
    const item = await screen.findByRole("menuitem", { name: "Sign out" });
    await userEvent.click(item);
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("signs out with one press beside the person in the sidebar", async () => {
    const onSignOut = vi.fn();
    renderShell({ onSignOut });
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("keeps the account menu, without the extra button, in the collapsed sidebar", async () => {
    renderShell({ onSignOut: vi.fn() });
    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    await userEvent.click(accountMenu("complementary"));
    expect(await screen.findByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it("hides sign out when no handler is given", async () => {
    renderShell();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    await userEvent.click(accountMenu("complementary"));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("has only the top bar's account menu when there is no sidebar", () => {
    renderShell({ layout: "tabs" });
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(accountMenu("banner")).toBeInTheDocument();
  });
});
