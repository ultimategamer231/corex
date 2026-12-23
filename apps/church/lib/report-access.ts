import { redirect } from "next/navigation";
import { givingAccess } from "./giving-access";
import { OFFICE } from "./roles";
import { memberHas } from "./session";

/** Reports: the office about people, the treasurer about money, pastors about both. */
export async function reportAccess() {
  const access = await givingAccess();
  return { ...access, office: memberHas(access.member, OFFICE) };
}

/** Giving statements name who gave: the treasurer, and pastors when it was opened (CHU-14). */
export async function statementAccess() {
  const access = await reportAccess();
  if (!access.givers) redirect("/reports");
  return access;
}
