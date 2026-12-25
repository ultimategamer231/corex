"use client";

import { Button } from "@corex/ui/components/button";
import { ChevronRight, Download, Share2 } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { tools } from "@/content/tools";
import { firstName, type Person } from "@/lib/account";
import { isPhone } from "@/lib/device";
import { fileSize, saveFile, sendFile } from "@/lib/files";
import type { FilePlan, Made } from "@/lib/use-made";

function SendButton({ made, main }: { made: Made | null; main?: boolean }) {
  const [saved, setSaved] = useState(false);
  return (
    <div>
      <Button
        variant={main ? "accent" : "secondary"}
        size="lg"
        className="w-full"
        disabled={!made}
        onClick={() => {
          if (made)
            void sendFile(made.blob, made.plan.name).then((end) => setSaved(end === "saved"));
        }}
      >
        <Share2 aria-hidden="true" />
        Send by WhatsApp or email
      </Button>
      <p role="status" className="text-sm text-ink-soft not-empty:mt-2">
        {saved
          ? "This browser cannot send files itself. We saved the file. Open WhatsApp or your email and attach it there."
          : null}
      </p>
    </div>
  );
}

/** The file with its name and size, and the ways to get it. */
export function GetFile({
  plan,
  made,
  problem,
  again,
  onSaved,
  person,
  onJoin,
}: {
  plan: FilePlan;
  made: Made | null;
  problem: string | null;
  again: () => void;
  onSaved: () => void;
  /** Who is signed in; their files have no line. */
  person: Person | null;
  /** Opens "Get it without the line". */
  onJoin: () => void;
}) {
  return (
    <div>
      <p className="text-[17px] font-semibold break-words">{plan.name}</p>
      <p className="mt-0.5 text-sm text-muted">
        {plan.detail}
        {made ? `, ${fileSize(made.blob.size)}` : ""}
      </p>
      {problem ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-notice-border bg-notice-subtle p-4"
        >
          <p className="font-semibold">{problem}</p>
          <Button variant="outline" className="mt-3" onClick={again}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="mt-5 grid gap-5">
          <div>
            <Button
              variant={person ? "accent" : "primary"}
              size="lg"
              className="w-full"
              disabled={!made}
              onClick={() => {
                if (!made) return;
                saveFile(made.blob, plan.name);
                onSaved();
              }}
            >
              <Download aria-hidden="true" />
              {made ? "Download" : "Making your file…"}
            </Button>
            <p className="mt-2 text-sm text-ink-soft">
              {person
                ? `Without the Corex line. You are signed in as ${firstName(person)}.`
                : `With a small line at the bottom: “${tools.madeWith}”.`}
            </p>
          </div>
          {person ? null : (
            <div>
              <Button variant="accent" size="lg" className="w-full" onClick={onJoin}>
                Download without watermark
              </Button>
              <p className="mt-2 text-sm text-ink-soft">
                Needs a free account: your name, your email and a code. No password.
              </p>
            </div>
          )}
          <SendButton made={made} />
        </div>
      )}
    </div>
  );
}

const never = () => () => undefined;
function useWhere(): string {
  return useSyncExternalStore(
    never,
    () => (isPhone() ? "Look in Files, then Downloads." : "Look in your Downloads folder."),
    () => "",
  );
}

/** After the download: where the file is, sending it, and what people often do next. */
export function AfterDownload({
  plan,
  made,
  picture,
  children,
}: {
  plan: FilePlan;
  made: Made | null;
  picture: ReactNode;
  children: ReactNode;
}) {
  const where = useWhere();
  return (
    <>
      <div className="flex items-center gap-4 p-4 sm:p-6">
        <div className="w-[76px] shrink-0 overflow-hidden rounded ring-1 ring-border">
          {picture}
        </div>
        <div className="min-w-0">
          <p className="font-semibold break-words">{plan.name}</p>
          <p className="mt-1 text-[15px] leading-snug text-ink-soft">{where}</p>
        </div>
      </div>
      <div className="grid gap-2.5 border-t border-border p-4 sm:p-6">
        <SendButton made={made} main />
        <Button
          variant="secondary"
          size="lg"
          disabled={!made}
          onClick={() => made && saveFile(made.blob, plan.name)}
        >
          <Download aria-hidden="true" />
          Download again
        </Button>
      </div>
      <ul className="px-4 pb-2 sm:px-6">{children}</ul>
    </>
  );
}

/** One line of the list "what next". */
export function NextStep({
  icon,
  title,
  text,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="group flex min-h-14 w-full cursor-pointer items-center gap-3.5 border-t border-border py-3 text-left [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-primary"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink group-hover:underline group-hover:underline-offset-4">
            {title}
          </span>
          {text ? <span className="block text-sm text-muted">{text}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" />
      </button>
    </li>
  );
}
