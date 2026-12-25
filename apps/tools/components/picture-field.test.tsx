import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { SavedPicture } from "@/lib/draw/open-picture";
import { clearEverything } from "@/lib/store";
import { PictureField } from "./picture-field";

const opening = vi.hoisted(() => new Map<string, (picture: SavedPicture) => void>());
vi.mock("@/lib/draw/open-picture", () => ({
  openPicture: (file: File) => new Promise((done) => opening.set(file.name, done)),
}));

const picture = (name: string) => ({ name, data: "data:," }) as SavedPicture;
const old = picture("old.png");
const onChange = vi.fn();
beforeEach(() => {
  opening.clear();
  onChange.mockClear();
});

function show() {
  const page = render(
    <PictureField label="Logo" add="Add your logo" value={old} onChange={onChange} longest={600} />,
  );
  const choose = (name: string) =>
    fireEvent.change(screen.getByLabelText("Add your logo"), {
      target: { files: [new File(["x"], name)] },
    });
  const ready = async (name: string) => {
    opening.get(name)?.(picture(name));
    await new Promise((done) => setTimeout(done));
  };
  return { ...page, choose, ready };
}

it("takes the picture chosen last, also when an earlier one is ready later", async () => {
  const { choose, ready } = show();
  choose("large.png");
  choose("small.png");
  await ready("small.png");
  await ready("large.png");
  expect(onChange.mock.calls).toEqual([[picture("small.png")]]);
});

it("does not bring a removed picture back", async () => {
  const { choose, ready } = show();
  choose("large.png");
  fireEvent.click(screen.getByRole("button", { name: "Remove it" }));
  await ready("large.png");
  expect(onChange.mock.calls).toEqual([[null]]);
});

it("forgets a picture that was still opening when everything was cleared", async () => {
  const { choose, ready } = show();
  choose("large.png");
  await clearEverything();
  await ready("large.png");
  expect(onChange).not.toHaveBeenCalled();
  choose("next.png");
  await waitFor(() => expect(opening.has("next.png")).toBe(true));
  await ready("next.png");
  expect(onChange).toHaveBeenCalledOnce();
});
