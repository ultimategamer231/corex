// Takes the emails that wait in the database and hands them to the email service.
import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { newSecret, secretHash } from "@corex/product/device-secret";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { demoInstance } from "./demo";
import type { SalesDocument } from "./document";
import { loadPaper } from "./documents";
import { figuresOf, fill, firstWords, letter, subjectOf } from "./letter";
import { canEmail, type MailResult, sendMail } from "./mail";
import { fileName } from "./paper";
import { PAPER_FONTS } from "./paper-fonts";
import { showFor } from "./show";
import { getAdminSupabase } from "./supabase";

const W = words.selling;

/** What take_message gives (packages/db/finance/migrations/0008_regular.sql). */
type Taken = {
  id: string;
  to: string;
  subject: string | null;
  words: string;
  params: Record<string, string>;
  document: SalesDocument;
};

const PROBLEM: Record<Exclude<MailResult, "sent">, string> = {
  address: W.problems.address,
  setup: W.problems.setup,
  busy: W.problems.busy,
};

/**
 * Sends one waiting email, or the one with this id. Null when there is nothing to send. Two
 * servers at once never take the same one, and the service knows its id, so it goes out once.
 */
async function sendNext(address: string, id?: string): Promise<{ problem: string | null } | null> {
  const db = getAdminSupabase();
  const taken = rows(
    await db.rpc("take_message", id ? { p_id: id } : {}),
  ) as unknown as Taken | null;
  if (!taken) return null;
  const { document: doc } = taken;
  let result: MailResult = "busy";
  try {
    const show = showFor(doc.country);
    // A new link for each email, so one that is closed later takes no other with it.
    const secret = newSecret();
    rows(
      await db.rpc("make_link", {
        p_token_hash: secretHash(secret),
        p_kind: doc.kind,
        p_document_id: doc.id,
        p_params: taken.params,
      }),
    );
    // One that repeats by itself has no words of its own yet.
    const written =
      taken.words === "{invoice}" ? firstWords(doc, show) : fill(taken.words, figuresOf(doc, show));
    const paper = await loadPaper(doc);
    result = await sendMail({
      id: taken.id,
      to: taken.to,
      name: doc.paper.seller.name,
      replyTo: doc.paper.seller.email,
      subject: taken.subject ? fill(taken.subject, figuresOf(doc, show)) : subjectOf(doc),
      ...letter(doc, written, `${address}/d/${secret}`, show),
      file: { name: fileName(paper), bytes: await renderBusinessPaper(paper, PAPER_FONTS) },
    });
  } catch {
    // Whatever went wrong: the office sees that it did not go out, and can send it again.
  }
  const problem = result === "sent" ? null : PROBLEM[result];
  rows(
    await db.rpc("finish_message", {
      p_id: taken.id,
      p_sent: problem === null,
      p_problem: problem ?? undefined,
    }),
  );
  return { problem };
}

/** One email that somebody waits for. Answers what went wrong, or null when it is on its way. */
export async function deliverOne(address: string, id: string): Promise<string | null> {
  const sent = await sendNext(address, id);
  return sent ? sent.problem : W.problems.limit;
}

/** Everything that waits, until the time is up. The rest goes out the next time. */
export async function deliverAll(address: string, milliseconds = 40_000): Promise<number> {
  if (demoInstance() || !canEmail()) return 0;
  const end = Date.now() + milliseconds;
  let count = 0;
  while (Date.now() < end) {
    const sent = await sendNext(address);
    if (!sent) break;
    count++;
    // The service itself does not work now: the others would only fail too.
    if (sent.problem && sent.problem !== PROBLEM.address) break;
  }
  return count;
}
