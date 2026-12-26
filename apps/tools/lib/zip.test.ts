import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { zip, zipParts } from "./zip";

const made = new Date(2026, 11, 26, 10, 30);
const files = [
  { name: "one-page-1.pdf", bytes: Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 0xff) },
  { name: "Kpɛlɛ.txt", text: "Ŋaŋa" },
];

it("another program opens the packet and finds the same files", () => {
  const folder = mkdtempSync(join(tmpdir(), "corex-zip-"));
  try {
    writeFileSync(join(folder, "a.zip"), zip(files, made));
    const code = [
      "import sys, zipfile",
      "z = zipfile.ZipFile(sys.argv[1])",
      "assert z.testzip() is None",
      "z.extract('one-page-1.pdf', sys.argv[2])",
      "print('|'.join(z.namelist()), z.read('Kpɛlɛ.txt').decode(), z.infolist()[0].date_time[:5])",
    ].join("\n");
    const said = execFileSync("python3", ["-c", code, join(folder, "a.zip"), folder], {
      encoding: "utf8",
      env: { ...process.env, PYTHONIOENCODING: "utf8", PYTHONUTF8: "1" },
    });
    expect(said.trim()).toBe("one-page-1.pdf|Kpɛlɛ.txt Ŋaŋa (2026, 12, 26, 10, 30)");
    expect(new Uint8Array(readFileSync(join(folder, "one-page-1.pdf")))).toEqual(files[0]?.bytes);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

it("the pieces are the same as the whole", () => {
  const pieces = zipParts(files, made).flatMap((piece) => [...piece]);
  expect(Uint8Array.from(pieces)).toEqual(zip(files, made));
});
