import { cn } from "@corex/ui/lib/utils";
import { FileText } from "lucide-react";
import { CARD } from "@/components/card";
import type { StoredFile } from "@/lib/files";
import { words } from "@/words";

const W = words.money;

/** The photos of a receipt or bill. Each opens large; the addresses work for five minutes. */
export function PhotoList({ files, className }: { files: StoredFile[]; className?: string }) {
  if (files.length === 0) return null;
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", className)}>
      {files.map((file, i) => (
        <li key={file.id}>
          <a
            href={file.url}
            target="_blank"
            rel="noreferrer"
            aria-label={files.length > 1 ? W.photoOpen(i + 1) : W.openPhoto}
            className={`${CARD} grid aspect-[4/3] place-items-center overflow-hidden transition-colors hover:border-primary`}
          >
            {file.picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- a private file with an address for five minutes
              <img src={file.url} alt="" className="size-full object-cover" />
            ) : (
              <FileText className="size-10 text-primary" aria-hidden="true" />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}
