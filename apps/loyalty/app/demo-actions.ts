"use server";

// The public demo's own buttons. Every action does nothing outside DEMO_MODE.
import type { FormState } from "@corex/product/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { demoInstance } from "@/lib/demo";
import { demoNextVisit, openDemoGuest } from "@/lib/demo-guest";
import { forgetDevice, withinLimit } from "@/lib/guest";
import { auth } from "@/lib/sign-in";

const NOT_HERE: FormState = { status: "error", message: "This is only in the demo." };
const TOO_MANY: FormState = {
  status: "error",
  message: "Too many tries from this network. Wait a few minutes and try again.",
};

const allowed = () => withinLimit("demo", 200);

/** Gives this visitor a guest with three visits, for the waiter's and presenter's pages. */
export async function makeDemoGuest(): Promise<FormState> {
  if (!demoInstance()) return NOT_HERE;
  if (!(await allowed())) return TOO_MANY;
  await openDemoGuest();
  revalidatePath("/", "layout");
  return { status: "success" };
}

/** A real card takes weeks; this moves the visitor's own guest on to the next visit. */
export async function nextVisit(): Promise<FormState> {
  if (!demoInstance()) return NOT_HERE;
  if (!(await allowed())) return TOO_MANY;
  const moved = await demoNextVisit();
  revalidatePath("/", "layout");
  return moved
    ? { status: "success" }
    : { status: "error", message: "Add a stamp first, then go to the next visit." };
}

/** Presenter mode: the next person joins from the start. */
export async function newGuest(): Promise<FormState> {
  if (!demoInstance()) return NOT_HERE;
  await forgetDevice();
  revalidatePath("/", "layout");
  return { status: "success" };
}

/** Opens presenter mode as the owner, with a phone that has no card yet. */
export async function startPresenting(): Promise<FormState> {
  if (!demoInstance()) return NOT_HERE;
  await forgetDevice();
  const result = await auth.enterDemo("owner", "/presenter");
  redirect(result.status === "error" ? "/login" : "/presenter");
}
