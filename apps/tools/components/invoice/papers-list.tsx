"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Sheet } from "@corex/ui/components/sheet";
import {
  ChevronRight,
  Copy,
  FileText,
  MoreVertical,
  Plus,
  ReceiptText,
  Trash2,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { BackupPanel } from "@/components/backup-panel";
import { BottomSheet } from "@/components/bottom-sheet";
import { Panel, ToolPage } from "@/components/tool-page";
import { useKeeping } from "@/lib/use-draft";
import { shortDay } from "@/lib/day";
import { useDeviceWord } from "@/lib/device";
import {
  amountOf,
  type InvoicePaper,
  type Paper,
  type PaperKind,
  personOf,
  searchPapers,
  titleOf,
} from "@/lib/invoice/draft";

/** Lists shorter than this are read faster than searched. */
const SEARCH_FROM = 4;
const PAGE = 50;

const nameOf = (paper: Paper) =>
  `${titleOf(paper.style, paper.kind) || paper.kind} ${paper.content.number}`.trim();

function Action({
  icon,
  onClick,
  children,
  danger,
}: {
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`flex min-h-14 w-full cursor-pointer items-center gap-3.5 border-t border-border text-left font-semibold [&>svg]:size-5 [&>svg]:shrink-0 ${danger ? "text-danger" : "[&>svg]:text-primary"}`}
      >
        {icon}
        {children}
      </button>
    </li>
  );
}

/** All saved documents, the newest first, and the backup of them. */
export function PapersList({
  papers,
  begun,
  onNew,
  onOpen,
  onGoOn,
  onReceipt,
  onCopy,
  onRemove,
}: {
  papers: Paper[];
  /** Work that is not finished, so not in the list. */
  begun: Paper[];
  onNew: (kind: PaperKind) => void;
  onOpen: (paper: Paper) => void;
  onGoOn: (kind: PaperKind) => void;
  onReceipt: (paper: InvoicePaper) => void;
  onCopy: (paper: InvoicePaper) => void;
  onRemove: (paper: Paper) => void;
}) {
  const device = useDeviceWord();
  const kept = useKeeping() === "keep";
  const [typed, setTyped] = useState("");
  const [most, setMost] = useState(PAGE);
  const [menu, setMenu] = useState<Paper | null>(null);
  const [removing, setRemoving] = useState(false);
  // The words stay while the window closes.
  const [last, setLast] = useState<Paper | null>(null);
  if (menu && menu !== last) setLast(menu);
  const about = menu ?? last;
  const found = useMemo(() => searchPapers(papers, typed), [papers, typed]);
  const saved = useMemo(() => papers.map((paper) => paper.saved), [papers]);
  const close = () => setMenu(null);

  return (
    <ToolPage title="Your invoices and receipts" trail={[{ name: "Invoices and receipts" }]}>
      <Panel className="mx-auto max-w-[760px]">
        <div className="p-4 pb-6 sm:p-6 lg:p-8">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button variant="accent" size="lg" onClick={() => onNew("invoice")}>
              <Plus aria-hidden="true" />
              New invoice
            </Button>
            <Button variant="secondary" size="lg" onClick={() => onNew("receipt")}>
              <ReceiptText aria-hidden="true" />
              New receipt
            </Button>
          </div>
          {begun.map((paper) => (
            <button
              key={paper.kind}
              type="button"
              onClick={() => onGoOn(paper.kind)}
              className="mt-4 flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-xl bg-tint px-4 py-3 text-left text-primary-dark"
            >
              <span className="min-w-0 flex-1">
                <b className="block">Go on with your {paper.kind}</b>
                <span className="block truncate text-[15px]">
                  {[paper.content.number, personOf(paper)].filter(Boolean).join(", ") ||
                    "Not finished yet"}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
            </button>
          ))}
          {papers.length >= SEARCH_FROM ? (
            <Field name="search" label="Search" className="mt-5">
              <Input
                type="search"
                className="min-h-12"
                autoComplete="off"
                placeholder="Name or number"
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setMost(PAGE);
                }}
              />
            </Field>
          ) : null}
          {papers.length === 0 ? (
            <p className="mt-6 text-ink-soft">
              Every invoice and receipt you finish is listed here
              {kept ? `, on this ${device} only` : " until you close this page"}. You can open it
              again, change it, or turn an invoice into a receipt.
            </p>
          ) : (
            <>
              <p role="status" className="sr-only">
                {typed.trim() ? `${found.length} found` : ""}
              </p>
              {found.length === 0 ? (
                <p className="mt-6 text-ink-soft">
                  Nothing found for “{typed.trim()}”. Try a part of the name or the number.
                </p>
              ) : (
                <ul aria-label="Invoices and receipts" className="mt-3">
                  {found.slice(0, most).map((paper) => (
                    <li
                      key={paper.id}
                      className="flex items-center gap-1 border-t border-border-subtle first:border-0"
                    >
                      <button
                        type="button"
                        onClick={() => onOpen(paper)}
                        className="flex min-h-[72px] min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 py-2 text-left"
                      >
                        <span className="min-w-0">
                          <b className="block [overflow-wrap:anywhere]">{nameOf(paper)}</b>
                          <span className="block truncate text-sm text-muted">
                            {personOf(paper) || "No name"}
                          </span>
                        </span>
                        <span className="max-w-[55%] shrink-0 text-right">
                          <b className="block [overflow-wrap:anywhere] tabular-nums">
                            {amountOf(paper)}
                          </b>
                          <span className="block text-sm text-muted">
                            {paper.content.date ? shortDay(paper.content.date) : "No date"}
                          </span>
                        </span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`More for ${nameOf(paper)}`}
                        onClick={() => {
                          setRemoving(false);
                          setMenu(paper);
                        }}
                      >
                        <MoreVertical aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {found.length > most ? (
                <Button
                  variant="outline"
                  className="mt-4 w-full"
                  onClick={() => setMost(most + PAGE)}
                >
                  Show {Math.min(PAGE, found.length - most)} more
                </Button>
              ) : null}
            </>
          )}
        </div>
        <BackupPanel saved={saved} />
      </Panel>
      <Sheet open={menu !== null} onOpenChange={(open) => (open ? undefined : close())}>
        {about ? (
          <BottomSheet title={removing ? `Delete ${nameOf(about)}?` : nameOf(about)}>
            {removing ? (
              <>
                <p className="mt-3 text-ink-soft">
                  It is deleted from this {device} for good. A file you downloaded stays.
                </p>
                <div className="mt-5 grid gap-2.5">
                  <Button
                    variant="danger"
                    size="lg"
                    onClick={() => {
                      close();
                      onRemove(about);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete it
                  </Button>
                  <Button variant="ghost" size="lg" onClick={close}>
                    Keep it
                  </Button>
                </div>
              </>
            ) : (
              <ul className="mt-4">
                <Action icon={<FileText aria-hidden="true" />} onClick={() => onOpen(about)}>
                  Open it
                </Action>
                {about.kind === "invoice" ? (
                  <>
                    <Action
                      icon={<ReceiptText aria-hidden="true" />}
                      onClick={() => onReceipt(about)}
                    >
                      Make a receipt for it
                    </Action>
                    <Action icon={<Copy aria-hidden="true" />} onClick={() => onCopy(about)}>
                      Copy it to a new invoice
                    </Action>
                  </>
                ) : null}
                <Action
                  danger
                  icon={<Trash2 aria-hidden="true" />}
                  onClick={() => setRemoving(true)}
                >
                  Delete it
                </Action>
              </ul>
            )}
          </BottomSheet>
        ) : null}
      </Sheet>
    </ToolPage>
  );
}
