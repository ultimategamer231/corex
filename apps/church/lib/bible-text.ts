"use client";

import { KEPT_CACHE } from "@corex/core/offline/react";
import { BOOKS, type BookText } from "./bible";

// A new number when a file in public/kjv changes, so devices fetch the words again.
const CACHE = `${KEPT_CACHE}kjv-1`;
const address = (book: number) => `/kjv/${String(book).padStart(2, "0")}.json`;
const read = new Map<number, Promise<BookText>>();

async function store(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(CACHE);
  } catch {
    // A private window may refuse: the words then come from the internet each time.
    return null;
  }
}

async function fetchBook(book: number): Promise<BookText> {
  const cache = await store();
  const kept = await cache?.match(address(book));
  if (kept) return (await kept.json()) as BookText;
  const answer = await fetch(address(book));
  if (!answer.ok) throw new Error("The Bible could not be opened.");
  await cache?.put(address(book), answer.clone()).catch(() => undefined);
  return (await answer.json()) as BookText;
}

/** One book, from the device when it was read before. */
export function getBook(book: number): Promise<BookText> {
  let text = read.get(book);
  if (!text) {
    text = fetchBook(book);
    read.set(book, text);
    text.catch(() => read.delete(book));
  }
  return text;
}

/** Every book, which also keeps the whole Bible on the device. */
export async function getAll(onProgress?: (done: number) => void): Promise<BookText[]> {
  const all: BookText[] = [];
  for (let first = 1; first <= BOOKS.length; first += 6) {
    const some = Array.from({ length: Math.min(6, BOOKS.length - first + 1) }, (_, i) =>
      getBook(first + i),
    );
    all.push(...(await Promise.all(some)));
    onProgress?.(all.length);
  }
  return all;
}

/** Whether the whole Bible is on the device, so it opens without internet. */
export async function isKept(): Promise<boolean> {
  const cache = await store();
  return cache ? (await cache.keys()).length >= BOOKS.length : false;
}
