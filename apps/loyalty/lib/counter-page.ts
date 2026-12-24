import { lookupText } from "./codes";
import { findGuest } from "./counter";
import { readOptions } from "./options";
import { getSettings } from "./org";
import { STAFF } from "./roles";
import { requireRoles } from "./session";

/** What the "Add a stamp" and "Give a reward" pages start with, `?code=` included. */
export async function counterProps(code: string | undefined) {
  const { supabase } = await requireRoles(STAFF);
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const text = code ? lookupText(code.slice(0, 40)) : null;
  const found = text ? await findGuest(supabase, text) : null;
  return {
    currency: settings.baseCurrency,
    timezone: settings.timezone,
    words,
    initial: code
      ? {
          text: text ?? "",
          found,
          message: found ? null : "No guest has this code. Check it with the guest.",
        }
      : undefined,
  };
}
