// Sends a backup file piece by piece. Every piece is still locked: only the server can open it,
// and only for the Owner. What is there already is recognized. Only for the browser.
import { inOrder, renumber } from "./line";
import { type BackupFile, backupFile, workAnswer } from "./work";

type Item = BackupFile["work"][number] | BackupFile["photos"][number];

export async function sendBackup(
  file: File,
  progress: (n: number, of: number) => void,
): Promise<{ arrived: number; attention: number } | "wrong" | "cut"> {
  const read = backupFile.safeParse(
    await file
      .text()
      .then((text) => JSON.parse(text) as unknown)
      .catch(() => null),
  );
  if (!read.success) return "wrong";
  const { device, work, photos } = read.data;
  const all = work.length + photos.length;
  let done = 0;
  const send = async (item: Item) => {
    const response = await fetch("/api/books/file", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ device, item }),
    }).catch(() => null);
    if (response?.status === 422 || response?.status === 400) return "wrong";
    return response?.ok ? ((await response.json()) as unknown) : "cut";
  };
  const result = { arrived: 0, attention: 0 };
  // Every person has their own line, and each goes in its own order.
  for (const user of new Set(work.map((w) => w.user))) {
    let line = inOrder(work.filter((w) => w.user === user));
    while (line[0]) {
      const answer = await send(line[0]);
      if (answer === "wrong" || answer === "cut") return answer;
      const { state, expected } = workAnswer.parse(answer);
      if (state === "gap") {
        if (!expected || expected === line[0].seq) return "wrong";
        line = renumber(line, expected);
        continue;
      }
      line = line.slice(1);
      done += 1;
      result.arrived += 1;
      if (state === "waiting") result.attention += 1;
      progress(done, all);
    }
  }
  for (const photo of photos) {
    const answer = await send(photo);
    if (answer === "wrong" || answer === "cut") return answer;
    done += 1;
    progress(done, all);
  }
  return result;
}
