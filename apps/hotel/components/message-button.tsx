import { formatPhone } from "@corex/core/phone";
import { rows } from "@corex/product/queries";
import type { ButtonProps } from "@corex/ui/components/button";
import type * as React from "react";
import { demoInstance } from "@/lib/demo";
import { momentWords } from "@/lib/events";
import type { MessageKind } from "@/lib/messages";
import { getChannels, getRoomNumbers, writeMessages } from "@/lib/messages-data";
import { getSettings } from "@/lib/org";
import { getSession } from "@/lib/session";
import { getToday } from "@/lib/today";
import { MessageDialog } from "./message-dialog";

/**
 * Writes a message about one booking, event, payment or invoice. Nothing while messages are
 * off, and for a guest who did not agree (HOT-19).
 */
export async function MessageButton({
  kind,
  about,
  size,
  children = "WhatsApp",
}: {
  kind: MessageKind;
  /** The id of the booking, the event, the payment or the invoice. */
  about: string;
  size?: ButtonProps["size"];
  children?: React.ReactNode;
}) {
  const channels = await getChannels();
  if (!channels.whatsapp && !channels.sms) return null;
  const { supabase } = await getSession();
  const [[message], last, rooms, { timezone }, today] = await Promise.all([
    writeMessages([{ kind, ref: about }]),
    supabase
      .from("messages")
      .select("sent_at")
      .eq("ref_id", about)
      .eq("kind", kind)
      .eq("status", "sent")
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(rows),
    getRoomNumbers(),
    getSettings(),
    getToday(),
  ]);
  if (!message?.number) return null;
  const { ref, name, guest, number, text, phone } = message;
  return (
    <MessageDialog
      label={children}
      size={size}
      detail={`${formatPhone(phone)}. ${last ? `Last sent: ${momentWords(last.sent_at, timezone, today)}.` : "Not sent yet."}`}
      message={{ kind, ref, name, guest, number, text }}
      channels={{ whatsapp: channels.whatsapp, sms: channels.sms }}
      rooms={rooms}
      demo={demoInstance() !== null}
    />
  );
}
