"use server";

import { hubStoreFromEnv } from "@/lib/hub/store";
import { logError } from "@/lib/log-error";

export type OrderDownload = { status: "ready"; url: string } | { status: "ended" | "failed" };

/** The Download button of a personal link: the only thing that uses up a download. */
export async function downloadOrder(token: string): Promise<OrderDownload> {
  if (typeof token !== "string") return { status: "ended" };
  try {
    const url = await hubStoreFromEnv().spendLink(token);
    return url ? { status: "ready", url } : { status: "ended" };
  } catch (error) {
    logError("hub order download", error);
    return { status: "failed" };
  }
}
