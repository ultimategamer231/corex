"use client";

import { Button } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { toast } from "@corex/ui/components/sonner";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight, Copy, Download, Search, Share2 } from "lucide-react";
import type * as React from "react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  bookName,
  BOOKS,
  type BookText,
  chapterName,
  chaptersOf,
  type Found,
  inPassage,
  nextChapter,
  type Passage,
  passageName,
  pressVerse,
  quote,
  readPassage,
  searchBible,
} from "@/lib/bible";
import { getAll, getBook, isKept } from "@/lib/bible-text";
import { hasPage, keepPage, MY_PAGES } from "@/lib/keep-page";
import { BigScreen } from "./big-screen";

const START: Passage = { book: 19, chapter: 100 };
/** The page's own address changes while reading, without asking the server for anything. */
const MOVED = "bible-moved";
/** A longer passage is shared by its name only. */
const LONGEST = 1200;

const readAddress = () => window.location.search;
function onMoved(change: () => void) {
  window.addEventListener("popstate", change);
  window.addEventListener(MOVED, change);
  return () => {
    window.removeEventListener("popstate", change);
    window.removeEventListener(MOVED, change);
  };
}

/** What is open, from `?at=Psalm 100`. Null until the browser has the page. */
function usePassage() {
  const search = useSyncExternalStore(onMoved, readAddress, () => null);
  const at =
    search === null ? null : (readPassage(new URLSearchParams(search).get("at") ?? "") ?? START);
  const go = useCallback((to: Passage, keep = false) => {
    const url = `?at=${encodeURIComponent(passageName(to))}`;
    if (keep) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    window.dispatchEvent(new Event(MOVED));
  }, []);
  return { at, go };
}

type Loaded = { book: number; text: BookText | null };

/** What is chosen, for the buttons beside the text. */
export type Chosen = { at: Passage; name: string; words: string };

/** The words on the device, and the page that shows them: true when both open offline. */
async function keepAll(): Promise<boolean> {
  if (!(await isKept())) return false;
  const [name, path, files] = window.location.pathname.startsWith("/my/")
    ? ([MY_PAGES, "/my/bible", true] as const)
    : (["bible-page", "/bible", false] as const);
  return (await keepPage(name, path, files)) || (await hasPage(name, path));
}

/**
 * The Bible: books, one chapter, and a search of every verse. Words are fetched one book at a
 * time and stay on the device. `tools` adds buttons for the chosen passage.
 */
export function Bible({
  tools,
  readings = [],
}: {
  tools?: (chosen: Chosen) => React.ReactNode;
  readings?: { id: string; reading: string; name: string }[];
}) {
  const { at, go } = usePassage();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [again, setAgain] = useState(0);
  const [results, setResults] = useState<{ text: string; total: number; found: Found[] } | null>(
    null,
  );
  const [busy, setBusy] = useState<number | null>(null);
  const [kept, setKept] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const move = useRef<"heading" | "verse" | null>(null);
  const book = at?.book;

  useEffect(() => {
    void keepAll().then(setKept);
  }, []);
  useEffect(() => {
    if (!book) return;
    let current = true;
    getBook(book).then(
      (text) => current && setLoaded({ book, text }),
      () => current && setLoaded({ book, text: null }),
    );
    return () => {
      current = false;
    };
  }, [book, again]);

  const text = loaded && loaded.book === book ? loaded.text : undefined;
  const verses = at && text ? (text.chapters[at.chapter - 1] ?? []) : null;
  const place = at ? `${at.book}:${at.chapter}` : "";
  // After a press on a chapter, a verse or a result, the reading starts there.
  const ready = verses !== null;
  useEffect(() => {
    if (!ready || !move.current) return;
    if (move.current === "verse") {
      const verse = document.getElementById("chosen-verse");
      verse?.scrollIntoView({ block: "center" });
      verse?.focus({ preventScroll: true });
    } else heading.current?.focus();
    move.current = null;
  }, [ready, place]);

  if (!at) return <p className="text-muted">Opening the Bible...</p>;

  const open = (to: Passage) => {
    move.current = to.from ? "verse" : "heading";
    setResults(null);
    setProblem(null);
    go(to);
  };
  const all = async () => {
    setProblem(null);
    setBusy(0);
    try {
      const books = await getAll(setBusy);
      setKept(await keepAll());
      return books;
    } catch {
      setProblem("Not every book could be fetched. Check the internet and try again.");
      return null;
    } finally {
      setBusy(null);
    }
  };
  const find = async (form: FormData) => {
    const typed = form.get("words");
    const words = typeof typed === "string" ? typed.trim() : "";
    const passage = readPassage(words);
    if (passage) {
      open(passage);
      return;
    }
    if (words.length < 2) {
      setProblem("Write at least two letters.");
      return;
    }
    const books = await all();
    if (books) setResults({ text: words, ...searchBible(books, words) });
  };

  const last = verses?.length ?? 0;
  // An address can name a verse that is not there.
  const shown: Passage =
    verses && at.from && at.from > last ? { book: at.book, chapter: at.chapter } : at;
  const words = verses ? quote(shown, verses) : "";
  const name = passageName(shown);
  const message = words.length > LONGEST ? `${name} (KJV)` : words;
  const [before, after] = [nextChapter(at, -1), nextChapter(at, 1)];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_18.5rem]">
      <Card className="flex flex-col gap-4 p-4">
        <form
          method="post"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            void find(new FormData(e.currentTarget));
          }}
          className="flex flex-col gap-1.5"
        >
          <Label htmlFor="bible-search">Search words or a verse</Label>
          <div className="flex gap-2">
            <Input
              id="bible-search"
              name="words"
              type="search"
              placeholder="John 3:16"
              autoComplete="off"
              maxLength={80}
            />
            <Button type="submit" variant="secondary" size="icon" aria-label="Search">
              <Search aria-hidden="true" />
            </Button>
          </div>
        </form>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1 lg:hidden">
            <Label htmlFor="bible-book" className="sr-only">
              Book
            </Label>
            <Select
              id="bible-book"
              value={at.book}
              onChange={(e) => open({ book: Number(e.target.value), chapter: 1 })}
            >
              {BOOKS.map((b, i) => (
                <option key={b.name} value={i + 1}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-28 shrink-0 lg:flex lg:w-full lg:items-center lg:gap-3">
            <Label htmlFor="bible-chapter" className="sr-only lg:not-sr-only">
              Chapter
            </Label>
            <Select
              id="bible-chapter"
              value={at.chapter}
              onChange={(e) => open({ book: at.book, chapter: Number(e.target.value) })}
            >
              {Array.from({ length: chaptersOf(at.book) }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <BookList book={at.book} open={(b) => open({ book: b, chapter: 1 })} />
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        {problem ? (
          <p role="alert" className="font-medium text-danger">
            {problem}
          </p>
        ) : null}
        <p role="status" className={busy === null ? "sr-only" : "text-ink-soft"}>
          {busy !== null ? `Fetching the whole Bible, ${busy} of ${BOOKS.length} books` : ""}
        </p>
        {results ? (
          <Results results={results} open={open} close={() => setResults(null)} />
        ) : (
          <Card className="px-4 py-5 sm:px-6 lg:px-9 lg:py-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2
                ref={heading}
                tabIndex={-1}
                className="font-display text-2xl font-extrabold outline-none md:text-4xl"
              >
                {chapterName(at.book, at.chapter)}
              </h2>
              {kept ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 text-sm font-semibold text-primary-dark">
                  <Download aria-hidden="true" className="size-4" />
                  Works offline
                </span>
              ) : kept === false ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void all()}
                >
                  <Download aria-hidden="true" />
                  Save for offline
                </Button>
              ) : null}
            </div>
            {at.book === 19 && text?.headings?.[at.chapter] ? (
              <p className="mt-2 text-ink-soft italic">{text.headings[at.chapter]}</p>
            ) : null}
            {text === null ? (
              <div className="mt-5 flex flex-col items-start gap-3">
                <p>{bookName(at.book)} is not on this device yet. It needs the internet once.</p>
                <Button type="button" variant="secondary" onClick={() => setAgain((n) => n + 1)}>
                  Try again
                </Button>
              </div>
            ) : verses === null ? (
              <p className="mt-5 text-muted">Opening {bookName(at.book)}...</p>
            ) : (
              <>
                <p id="verse-hint" className="sr-only">
                  Press a verse to choose it, and another one to choose all between them.
                </p>
                <ol aria-describedby="verse-hint" className="-mx-2 mt-3 flex flex-col gap-0.5">
                  {verses.map((v, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        id={shown.from === i + 1 ? "chosen-verse" : undefined}
                        aria-pressed={inPassage(shown, i + 1)}
                        onClick={() => go(pressVerse(shown, i + 1), true)}
                        className={cn(
                          "min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-[17px] leading-relaxed md:text-xl md:leading-relaxed",
                          inPassage(shown, i + 1) ? "bg-warning-subtle" : "hover:bg-surface",
                        )}
                      >
                        <span className="mr-2 text-[0.75em] font-bold text-primary">{i + 1}</span>
                        {v}
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <nav aria-label="Chapters" className="mt-6 flex flex-wrap justify-between gap-2">
              {before ? (
                <Button type="button" variant="secondary" onClick={() => open(before)}>
                  <ChevronLeft aria-hidden="true" />
                  {chapterName(before.book, before.chapter)}
                </Button>
              ) : (
                <span />
              )}
              {after ? (
                <Button type="button" variant="secondary" onClick={() => open(after)}>
                  {chapterName(after.book, after.chapter)}
                  <ChevronRight aria-hidden="true" />
                </Button>
              ) : null}
            </nav>
          </Card>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:col-start-2 xl:col-start-auto">
        <Card className="p-5">
          <h2 className="text-lg font-bold">Use this passage</h2>
          <p className="mb-3 text-[15px] text-ink-soft">
            {name}
            {shown.from ? "" : ". Press a verse to use only that."}
          </p>
          <div className="flex flex-col gap-2.5">
            {verses ? tools?.({ at: shown, name, words }) : null}
            <Button
              type="button"
              variant="secondary"
              disabled={!verses}
              onClick={() =>
                void navigator.clipboard.writeText(words).then(
                  () => toast.success("Copied."),
                  () => toast.error("This browser does not allow copying."),
                )
              }
            >
              <Copy aria-hidden="true" />
              Copy
            </Button>
            <Button asChild variant="secondary">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message || name)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Share2 aria-hidden="true" />
                Share on WhatsApp
              </a>
            </Button>
            <BigScreen
              chapter={chapterName(at.book, at.chapter)}
              verses={verses ?? []}
              from={shown.from ?? 1}
            />
          </div>
        </Card>
        {readings.length > 0 ? (
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-bold">Readings coming up</h2>
            <ul className="divide-y divide-border-subtle">
              {readings.map((r) => {
                const passage = readPassage(r.reading);
                return (
                  <li key={r.id} className="py-2.5">
                    {passage ? (
                      <button
                        type="button"
                        onClick={() => open(passage)}
                        className="flex min-h-11 w-full flex-col justify-center text-left"
                      >
                        <span className="font-semibold text-primary underline-offset-4 hover:underline">
                          {r.reading}
                        </span>
                        <span className="text-sm text-ink-soft">{r.name}</span>
                      </button>
                    ) : (
                      <>
                        <p className="font-semibold">{r.reading}</p>
                        <p className="text-sm text-ink-soft">{r.name}</p>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function BookList({ book, open }: { book: number; open: (book: number) => void }) {
  const list = useRef<HTMLUListElement>(null);
  // The open book is in view, without moving the page.
  useEffect(() => {
    const item = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (item && list.current)
      list.current.scrollTop = item.offsetTop - list.current.clientHeight / 2 + 22;
  }, [book]);
  return (
    <ul
      ref={list}
      aria-label="Books"
      className="relative hidden max-h-[27rem] flex-col gap-0.5 overflow-y-auto lg:flex"
    >
      {BOOKS.map((b, i) => (
        <li key={b.name}>
          <button
            type="button"
            aria-current={book === i + 1 ? "true" : undefined}
            onClick={() => open(i + 1)}
            className={cn(
              "min-h-11 w-full rounded-lg px-3 text-left text-[15px] font-semibold focus-visible:-outline-offset-2",
              book === i + 1 ? "bg-tint text-primary-dark" : "text-ink-soft hover:bg-surface",
            )}
          >
            {b.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Results({
  results,
  open,
  close,
}: {
  results: { text: string; total: number; found: Found[] };
  open: (at: Passage) => void;
  close: () => void;
}) {
  const { text, total, found } = results;
  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 role="status" className="text-lg font-bold">
          {total === 0
            ? `No verse has "${text}"`
            : `${total.toLocaleString("en-US")} ${total === 1 ? "verse" : "verses"} with "${text}"`}
        </h2>
        <Button type="button" variant="secondary" size="sm" onClick={close}>
          Back to reading
        </Button>
      </div>
      {total > found.length ? (
        <p className="text-sm text-muted">
          The first {found.length}. Write more words to find others.
        </p>
      ) : null}
      {total === 0 ? (
        <p className="text-muted">Try fewer words, or only the start of a word.</p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {found.map((f) => (
            <li key={`${f.book}:${f.chapter}:${f.verse}`}>
              <button
                type="button"
                onClick={() => open({ book: f.book, chapter: f.chapter, from: f.verse })}
                className="w-full rounded-lg px-1 py-3 text-left hover:bg-surface"
              >
                <span className="block font-semibold text-primary">
                  {passageName({ book: f.book, chapter: f.chapter, from: f.verse })}
                </span>
                <span className="block">{f.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
