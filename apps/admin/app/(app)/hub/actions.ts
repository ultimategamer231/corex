"use server";

import { randomUUID } from "node:crypto";
import {
  HUB_FILE_TYPES,
  HUB_PICTURE_TYPES,
  HUB_RESERVED_ADDRESSES,
  hubAddress,
  type HubFileType,
  type HubPictureType,
} from "@corex/core/hub";
import { checkHubFile, checkHubPicture, HubFileError } from "@corex/core/hub-file";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, dbMessage, must, runAction } from "@/lib/action";
import { hashToken, randomToken } from "@/lib/auth/tokens";
import { uuid } from "@/lib/fields";
import type { FormState } from "@/lib/form-state";
import {
  buyerChat,
  buyerSchema,
  fileStartSchema,
  linkMessage,
  newToolSchema,
  orderSchema,
  pictureStartSchema,
  refundSchema,
  toolSchema,
  websiteUrl,
} from "@/lib/hub";
import { hubBucket } from "@/lib/hub-data";
import type { AdminSession } from "@/lib/session";

const HUB = ["/hub"];
const toolRef = z.object({ toolId: uuid("a tool") });

export async function addTool(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { schema: newToolSchema, revalidate: HUB },
    async (data, session): Promise<FormState> => {
      const slug = hubAddress(data.title);
      if (slug.length < 3)
        return { status: "error", fieldErrors: { title: "Use a title with letters" } };
      if (HUB_RESERVED_ADDRESSES.includes(slug))
        return {
          status: "error",
          fieldErrors: { title: "The website already has a page with this name" },
        };
      const id = randomUUID();
      const { error } = await session.supabase
        .from("hub_tools")
        .insert({ id, slug, title: data.title, type: data.type });
      if (error?.code === "23505")
        return { status: "error", fieldErrors: { title: "Another tool already has this name" } };
      if (error) throw new ActionError(dbMessage(error));
      return { status: "success", message: "Added as a draft.", data: { toolId: id } };
    },
  );
}

export async function saveTool(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { schema: toolSchema, revalidate: HUB },
    async (data, session): Promise<FormState> => {
      const { data: saved, error } = await session.supabase
        .from("hub_tools")
        .update({
          title: data.title,
          type: data.type,
          line: data.line,
          description: data.description,
          inside: data.inside,
          words: data.words,
          job: data.job,
          demo: data.demo,
          price_cents: data.price,
          position: data.position,
          ...(data.slug ? { slug: data.slug } : {}),
        })
        .eq("id", data.toolId)
        .select("status");
      if (error?.code === "23505")
        return { status: "error", fieldErrors: { slug: "Another tool already has this address" } };
      if (error) throw new ActionError(dbMessage(error));
      const status = saved[0]?.status;
      if (!status) throw new ActionError("This tool was not found.");
      return {
        status: "success",
        message:
          status === "published" ? "Saved. The website shows it within 5 minutes." : "Saved.",
      };
    },
  );
}

async function setStatus(session: AdminSession, toolId: string, status: "published" | "hidden") {
  const changed = must(
    await session.supabase.from("hub_tools").update({ status }).eq("id", toolId).select("id"),
  );
  if (changed.length === 0) throw new ActionError("This tool was not found.");
}

export async function publishTool(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: toolRef, revalidate: HUB }, async (data, session) => {
    await setStatus(session, data.toolId, "published");
    return "Published. The website shows it within 5 minutes.";
  });
}

export async function hideTool(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: toolRef, revalidate: HUB }, async (data, session) => {
    await setStatus(session, data.toolId, "hidden");
    return "Hidden. It leaves the website within 5 minutes.";
  });
}

export async function deleteTool(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: toolRef, revalidate: HUB }, async (data, session) => {
    const [files, pictures] = await Promise.all([
      session.supabase.from("hub_files").select("storage_path").eq("tool_id", data.toolId),
      session.supabase.from("hub_pictures").select("storage_path").eq("tool_id", data.toolId),
    ]);
    const paths = [...must(files), ...must(pictures)].map((row) => row.storage_path);
    // The database refuses a published or sold tool; only then do the files go.
    const removed = must(
      await session.supabase.from("hub_tools").delete().eq("id", data.toolId).select("id"),
    );
    if (removed.length === 0) throw new ActionError("This tool was not found.");
    if (paths.length > 0) {
      const cleared = await session.service().storage.from(hubBucket()).remove(paths);
      if (cleared.error) redirect("/hub?deleted=files-left");
    }
    redirect("/hub?deleted=yes");
  });
}

type Upload = { id: string; path: string };

async function uploadLink(session: AdminSession, { id, path }: Upload): Promise<FormState> {
  const signed = await session.service().storage.from(hubBucket()).createSignedUploadUrl(path);
  if (signed.error) return { status: "error", message: "The upload could not start. Try again." };
  return {
    status: "success",
    data: { uploadId: id, path, token: signed.data.token, bucket: hubBucket() },
  };
}

/**
 * Step 1 of an upload: records the file as the admin and returns a one-time link with
 * which the browser puts it straight into the private bucket. Nobody can download it
 * before step 2.
 */
export async function startFileUpload(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(formData, { schema: fileStartSchema }, async (data, session) => {
    const id = randomUUID();
    const path = `${data.toolId}/files/${id}.${HUB_FILE_TYPES[data.type]}`;
    must(
      await session.supabase.from("hub_files").insert({
        id,
        tool_id: data.toolId,
        note: data.note,
        storage_path: path,
        size_bytes: data.size,
        mime_type: data.type,
      }),
    );
    return uploadLink(session, { id, path });
  });
}

export async function startPictureUpload(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(formData, { schema: pictureStartSchema }, async (data, session) => {
    // A picture that never arrived must not take one of the four places.
    const waiting = must(
      await session.supabase
        .from("hub_pictures")
        .delete()
        .eq("tool_id", data.toolId)
        .is("uploaded_at", null)
        .select("storage_path"),
    );
    if (waiting.length > 0)
      await session
        .service()
        .storage.from(hubBucket())
        .remove(waiting.map((row) => row.storage_path));
    const last = must(
      await session.supabase.from("hub_pictures").select("position").eq("tool_id", data.toolId),
    );
    const id = randomUUID();
    const path = `${data.toolId}/pictures/${id}.${HUB_PICTURE_TYPES[data.type]}`;
    must(
      await session.supabase.from("hub_pictures").insert({
        id,
        tool_id: data.toolId,
        name: data.name,
        alt: data.alt,
        position: Math.min(4, Math.max(0, ...last.map((row) => row.position)) + 1),
        storage_path: path,
        size_bytes: data.size,
        mime_type: data.type,
      }),
    );
    return uploadLink(session, { id, path });
  });
}

const uploadRef = z.object({ toolId: uuid("a tool"), uploadId: uuid("a file") });

/** The stored file itself; its size and kind must be what step 1 announced. */
async function storedFile(
  session: AdminSession,
  row: { storage_path: string; size_bytes: number; mime_type: string },
): Promise<Buffer | null> {
  const { data } = await session.service().storage.from(hubBucket()).download(row.storage_path);
  if (!data || data.size !== row.size_bytes || data.type.split(";")[0] !== row.mime_type)
    return null;
  return Buffer.from(await data.arrayBuffer());
}

/** Clears an upload away that did not arrive or may not be used, then says why. */
async function refuseUpload(
  session: AdminSession,
  table: "hub_files" | "hub_pictures",
  row: { id: string; storage_path: string },
  why: string,
): Promise<never> {
  await session.service().storage.from(hubBucket()).remove([row.storage_path]);
  await session.supabase.from(table).delete().eq("id", row.id).is("uploaded_at", null);
  throw new ActionError(why);
}

const INCOMPLETE = "The file did not arrive complete. Upload it again.";

/** Step 2: opens the stored file, checks what is in it and makes it the current version. */
export async function finishFileUpload(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(formData, { schema: uploadRef, revalidate: HUB }, async (data, session) => {
    const row = must(
      await session.supabase
        .from("hub_files")
        .select("id, storage_path, size_bytes, mime_type")
        .eq("id", data.uploadId)
        .eq("tool_id", data.toolId)
        .is("uploaded_at", null)
        .maybeSingle(),
    );
    if (!row) throw new ActionError("This file was not found.");
    const file = await storedFile(session, row);
    if (!file) return refuseUpload(session, "hub_files", row, INCOMPLETE);
    let names: string[];
    try {
      names = checkHubFile(file, row.mime_type as HubFileType).names;
    } catch (error) {
      if (!(error instanceof HubFileError)) throw error;
      return refuseUpload(session, "hub_files", row, error.message);
    }
    const version = must(await session.service().rpc("finish_hub_file", { p_file: row.id }));
    const note = names.length
      ? ` The file's properties show ${names.join(", ")}, and everyone who downloads it can read that. In Excel, choose File, Info, Check for Issues, Inspect Document to remove names, then upload it again.`
      : "";
    return { status: "success", message: `Version ${version} is ready.${note}` };
  });
}

export async function finishPictureUpload(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(formData, { schema: uploadRef, revalidate: HUB }, async (data, session) => {
    const row = must(
      await session.supabase
        .from("hub_pictures")
        .select("id, storage_path, size_bytes, mime_type")
        .eq("id", data.uploadId)
        .eq("tool_id", data.toolId)
        .is("uploaded_at", null)
        .maybeSingle(),
    );
    if (!row) throw new ActionError("This picture was not found.");
    const file = await storedFile(session, row);
    if (!file) return refuseUpload(session, "hub_pictures", row, INCOMPLETE);
    let size: { width: number; height: number };
    try {
      size = checkHubPicture(file, row.mime_type as HubPictureType);
    } catch (error) {
      if (!(error instanceof HubFileError)) throw error;
      return refuseUpload(session, "hub_pictures", row, error.message);
    }
    const done = await session.service().rpc("finish_hub_picture", {
      p_picture: row.id,
      p_width: size.width,
      p_height: size.height,
    });
    if (done.error) throw new ActionError(dbMessage(done.error));
    return { status: "success", message: "Picture added." };
  });
}

export async function removePicture(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      schema: z.object({ toolId: uuid("a tool"), pictureId: uuid("a picture") }),
      revalidate: HUB,
    },
    async (data, session) => {
      const removed = must(
        await session.supabase
          .from("hub_pictures")
          .delete()
          .eq("id", data.pictureId)
          .eq("tool_id", data.toolId)
          .select("storage_path"),
      );
      const picture = removed[0];
      if (!picture) throw new ActionError("This picture was not found.");
      await session.service().storage.from(hubBucket()).remove([picture.storage_path]);
      return "Picture removed.";
    },
  );
}

/**
 * What the dialog shows once: the link, the message and the chat with the buyer. The two
 * actions that use it do not refresh the page: the dialog does when it closes.
 */
function linkResult(
  message: string,
  token: string,
  order: {
    buyerName: string;
    phone: string;
    number: string;
    title: string;
    cents: number;
    corrected?: boolean;
  },
): FormState {
  const link = `${websiteUrl()}/hub/order/${token}`;
  const text = linkMessage({ ...order, link });
  return { status: "success", message, data: { text, chat: buyerChat(order.phone, text) } };
}

export async function createOrder(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: orderSchema }, async (data, session): Promise<FormState> => {
    const token = randomToken();
    const { data: made, error } = await session.supabase.rpc("create_hub_order", {
      p: {
        tool_id: data.toolId,
        buyer_name: data.buyerName,
        buyer_phone: data.buyerPhone,
        price_cents: data.price,
        paid_with: data.paidWith,
        reference: data.reference,
        paid_on: data.paidOn,
      },
      p_token_hash: hashToken(token),
    });
    if (error?.message.includes("reference is already used"))
      return {
        status: "error",
        message: "Please check the highlighted fields.",
        fieldErrors: { reference: error.message },
      };
    if (error) throw new ActionError(dbMessage(error));
    const { number } = made as { number: string };
    const tool = must(
      await session.supabase.from("hub_tools").select("title").eq("id", data.toolId).single(),
    );
    return linkResult(`Order ${number} is saved.`, token, {
      buyerName: data.buyerName,
      phone: data.buyerPhone,
      number,
      title: tool.title,
      cents: data.price,
    });
  });
}

/** A new personal link; the order's older link stops working at once. */
export async function renewLink(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      schema: z.object({ orderId: uuid("an order"), corrected: z.literal("yes").optional() }),
    },
    async (data, session): Promise<FormState> => {
      const order = must(
        await session.supabase
          .from("hub_orders")
          .select("number, buyer_name, buyer_phone, price_cents, hub_tools!inner (title)")
          .eq("id", data.orderId)
          .maybeSingle(),
      );
      if (!order) throw new ActionError("This order was not found.");
      if (!order.buyer_name || !order.buyer_phone)
        throw new ActionError("The buyer's details were removed after two years.");
      const token = randomToken();
      must(
        await session.supabase.rpc("renew_hub_link", {
          p_order: data.orderId,
          p_token_hash: hashToken(token),
        }),
      );
      return linkResult("The new link is ready. The old one no longer works.", token, {
        buyerName: order.buyer_name,
        phone: order.buyer_phone,
        number: order.number,
        title: order.hub_tools.title,
        cents: order.price_cents,
        corrected: data.corrected === "yes",
      });
    },
  );
}

export async function refundOrder(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: refundSchema, revalidate: HUB }, async (data, session) => {
    const { error } = await session.supabase.rpc("refund_hub_order", {
      p_order: data.orderId,
      p_reason: data.reason,
    });
    if (error) throw new ActionError(dbMessage(error));
    return "Marked as refunded. The download link no longer works.";
  });
}

export async function saveBuyer(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, { schema: buyerSchema, revalidate: HUB }, async (data, session) => {
    const saved = must(
      await session.supabase
        .from("hub_orders")
        .update({ buyer_name: data.buyerName, buyer_phone: data.buyerPhone })
        .eq("id", data.orderId)
        .select("id"),
    );
    if (saved.length === 0) throw new ActionError("This order was not found.");
    return "Saved.";
  });
}
