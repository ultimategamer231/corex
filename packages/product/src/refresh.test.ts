import { revalidatePath } from "next/cache";
import { expect, it, vi } from "vitest";
import { refreshPages } from "./refresh";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

it("refreshes the pages of the app and never the finished files, such as the service worker", () => {
  refreshPages("/", "/messages");
  expect(vi.mocked(revalidatePath).mock.calls).toEqual([
    ["/(app)", "layout"],
    ["/messages", "layout"],
  ]);
});
