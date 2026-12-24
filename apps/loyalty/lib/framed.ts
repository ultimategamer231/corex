import { headers } from "next/headers";

/** True when the browser asks for this page to show in a frame (presenter mode). */
export async function framed(): Promise<boolean> {
  return (await headers()).get("sec-fetch-dest") === "iframe";
}
