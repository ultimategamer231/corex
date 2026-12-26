"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeft, ArrowRight, Plus, RotateCw, Trash2, Undo2 } from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useWide } from "@/lib/device";
import { PickButton } from "./parts";
import { useDrag } from "./use-drag";

/** What can be put in order: a page of a PDF, or a photo. */
export type Card = { id: string; caption: string };

type Act = "earlier" | "later" | "turn" | "delete";

const acts: { act: Act; name: string; icon: ReactNode }[] = [
  { act: "earlier", name: "Earlier", icon: <ArrowLeft aria-hidden="true" /> },
  { act: "later", name: "Later", icon: <ArrowRight aria-hidden="true" /> },
  { act: "turn", name: "Turn", icon: <RotateCw aria-hidden="true" /> },
  { act: "delete", name: "Delete", icon: <Trash2 aria-hidden="true" /> },
];
const spoken = (act: Act, word: string, number: number) =>
  act === "earlier" || act === "later"
    ? `Move ${word} ${number} ${act}`
    : `${act === "turn" ? "Turn" : "Delete"} ${word} ${number}`;

function OneCardNow<Item extends Card>({
  card,
  number,
  last,
  word,
  chosen,
  lifted,
  wide,
  picture,
  onChoose,
  onAct,
  onDown,
}: {
  card: Item;
  number: number;
  last: boolean;
  word: string;
  chosen: boolean;
  lifted: boolean;
  wide: boolean;
  picture: (item: Item) => ReactNode;
  onChoose: (id: string) => void;
  onAct: (act: Act, id: string) => void;
  onDown: (event: PointerEvent<HTMLElement>, id: string) => void;
}) {
  return (
    <li
      data-card={card.id}
      className={cn(
        "relative overflow-hidden rounded-xl border-[1.5px] bg-background transition-[border-color,box-shadow,opacity] duration-150 [contain-intrinsic-size:auto_260px] [content-visibility:auto]",
        chosen ? "border-primary shadow-[0_0_0_3px_var(--color-tint)]" : "border-border",
        lifted && "opacity-35",
      )}
    >
      <button
        type="button"
        aria-pressed={chosen}
        onClick={() => onChoose(card.id)}
        onPointerDown={(event) => onDown(event, card.id)}
        // A long touch moves the card; the phone would open a menu for the picture.
        onContextMenu={(event) => event.preventDefault()}
        className="block w-full cursor-grab touch-manipulation text-left -outline-offset-3 select-none [-webkit-touch-callout:none] active:cursor-grabbing"
      >
        {picture(card)}
        <span className="flex min-h-9 items-center justify-between gap-2 border-t border-border-subtle px-3 text-sm">
          <span className="sr-only">{word === "page" ? "Page" : "Photo"}</span>
          <b className="tabular-nums">{number}</b>
          <span className="min-w-0 truncate text-muted">{card.caption}</span>
        </span>
      </button>
      {wide ? (
        <div className="flex justify-between border-t border-border-subtle px-1.5">
          {acts.map(({ act, icon }) => (
            <Button
              key={act}
              variant="ghost"
              size="icon"
              aria-label={spoken(act, word, number)}
              disabled={(act === "earlier" && number === 1) || (act === "later" && last)}
              className={act === "delete" ? "text-danger" : undefined}
              onClick={() => onAct(act, card.id)}
            >
              {icon}
            </Button>
          ))}
        </div>
      ) : null}
    </li>
  );
}
/** Only the cards that changed are drawn again. */
const OneCard = memo(OneCardNow) as typeof OneCardNow;

/**
 * Pages or photos in their order. On a phone one is tapped and moved with the buttons
 * below; on a computer every card has its own. Both can be dragged.
 */
export function Arrange<Item extends Card>({
  items,
  word,
  title,
  about,
  picture,
  onMove,
  onTurn,
  onDelete,
  undo,
  add,
  main,
  children,
}: {
  items: Item[];
  /** "page" or "photo" */
  word: string;
  title: string;
  /** "5 pages now, 6 in the original" */
  about: string;
  /** Stays the same function while nothing about the pictures changes. */
  picture: (item: Item) => ReactNode;
  /** Puts a card at a place, counted from 0. */
  onMove: (id: string, to: number) => void;
  onTurn: (id: string) => void;
  onDelete: (id: string) => void;
  /** What was done last, and the way back. */
  undo: { words: string; back: () => void } | null;
  add: {
    name: string;
    accept: string;
    several?: boolean;
    /** While files are opened no others can be chosen. */
    busy?: boolean;
    onFiles: (files: File[]) => void;
  };
  main: { name: string; onClick: () => void };
  /** Choices that stand below the cards, and messages above them. */
  children?: { above?: ReactNode; below?: ReactNode };
}) {
  const wide = useWide();
  const [chosen, setChosen] = useState<string | null>(null);
  /** The order while a card is on its way. */
  const [trial, setTrial] = useState<string[] | null>(null);
  const ids = items.map((item) => item.id);
  const { drag, ghost, begin, wasDrag } = useDrag({
    over(id, other) {
      setTrial((before) => {
        const list = before ?? ids;
        const to = list.indexOf(other);
        if (to < 0 || !list.includes(id)) return before;
        return list.filter((one) => one !== id).toSpliced(to, 0, id);
      });
    },
    drop(id) {
      const to = trial?.indexOf(id) ?? -1;
      setTrial(null);
      setChosen(id);
      if (to >= 0 && to !== ids.indexOf(id)) onMove(id, to);
    },
    cancel: () => setTrial(null),
  });
  const order = trial ? trial.flatMap((id) => items.find((item) => item.id === id) ?? []) : items;
  const at = ids.indexOf(chosen ?? "");

  const act = (what: Act, id: string) => {
    const place = ids.indexOf(id);
    if (what === "turn") onTurn(id);
    else if (what === "delete") {
      // The next one is chosen, so several can go one after the other.
      setChosen(ids[place + 1] ?? ids[place - 1] ?? null);
      onDelete(id);
      return;
    } else onMove(id, place + (what === "earlier" ? -1 : 1));
    setChosen(id);
  };
  const newest = useRef(act);
  useEffect(() => {
    newest.current = act;
  });
  const onAct = useCallback((what: Act, id: string) => newest.current(what, id), []);
  const choose = useCallback(
    (id: string) => {
      if (!wasDrag()) setChosen((before) => (before === id ? null : id));
    },
    [wasDrag],
  );
  const lifted = drag ? items.find((item) => item.id === drag.id) : undefined;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-4 sm:p-6 lg:border-b lg:border-border lg:px-8">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold lg:text-xl">{title}</p>
          <p className="text-[15px] text-muted">
            <span role="status">{about}</span>
            {wide ? ". Drag one, or use the arrows." : null}
          </p>
          {wide ? null : (
            <p className="mt-3 text-ink-soft">
              Tap a {word}, then choose below. You can also hold it and drag it.
            </p>
          )}
        </div>
        {wide ? (
          <div className="flex flex-wrap gap-3">
            <PickButton
              accept={add.accept}
              several={add.several}
              onFiles={add.onFiles}
              disabled={add.busy}
              variant="secondary"
              size="lg"
            >
              <Plus aria-hidden="true" />
              {add.busy ? "Opening…" : add.name}
            </PickButton>
            <Button variant="secondary" size="lg" disabled={!undo} onClick={undo?.back}>
              <Undo2 aria-hidden="true" />
              Undo
            </Button>
            <Button variant="accent" size="lg" disabled={ids.length === 0} onClick={main.onClick}>
              {main.name}
            </Button>
          </div>
        ) : null}
      </div>
      {children?.above ? (
        <div className="grid gap-3 px-4 pb-4 sm:px-6">{children.above}</div>
      ) : null}
      <div className="px-4 pb-4 sm:px-6 lg:rounded-b-[20px] lg:bg-surface lg:p-8">
        <ul
          aria-label={`The ${word}s in their order`}
          className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5 lg:gap-5"
        >
          {order.map((item, i) => (
            <OneCard
              key={item.id}
              card={item}
              number={i + 1}
              last={i === order.length - 1}
              word={word}
              chosen={item.id === chosen}
              lifted={item.id === drag?.id}
              wide={wide}
              picture={picture}
              onChoose={choose}
              onAct={onAct}
              onDown={begin}
            />
          ))}
          {wide ? null : (
            <li className="flex min-h-[180px]">
              <PickButton
                accept={add.accept}
                several={add.several}
                onFiles={add.onFiles}
                disabled={add.busy}
                variant="ghost"
                className="h-full w-full flex-col border-[1.5px] border-dashed border-border-strong bg-background text-base text-primary"
              >
                <Plus aria-hidden="true" />
                {add.busy ? "Opening…" : add.name}
              </PickButton>
            </li>
          )}
        </ul>
        {children?.below}
      </div>
      <p role="status" className="sr-only">
        {undo?.words}
      </p>
      {wide ? null : (
        <div className="sticky bottom-0 z-10 rounded-b-[20px] border-t border-border bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          {undo ? (
            <div className="mb-3 flex min-h-12 items-center justify-between gap-3 rounded-xl bg-ink pl-4 text-white">
              <span className="min-w-0 truncate" aria-hidden="true">
                {undo.words}
              </span>
              <Button
                variant="ghost"
                className="dark-surface text-white hover:bg-white/10"
                onClick={undo.back}
              >
                <Undo2 aria-hidden="true" />
                Undo
              </Button>
            </div>
          ) : null}
          {at >= 0 && chosen ? (
            <div className="mb-3">
              <p className="mb-2 font-semibold">
                {word[0]?.toUpperCase()}
                {word.slice(1)} {at + 1} is chosen
              </p>
              <div className="grid grid-cols-4 gap-2">
                {acts.map(({ act: what, name, icon }) => (
                  <Button
                    key={what}
                    variant="secondary"
                    aria-label={spoken(what, word, at + 1)}
                    disabled={
                      (what === "earlier" && at === 0) ||
                      (what === "later" && at === ids.length - 1)
                    }
                    className={cn(
                      "min-h-15 flex-col gap-1 border-border-strong px-1 text-[13px]",
                      what === "delete" ? "text-danger" : "text-ink",
                    )}
                    onClick={() => act(what, chosen)}
                  >
                    {icon}
                    {name}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          <Button
            variant="accent"
            size="lg"
            className="w-full"
            disabled={ids.length === 0}
            onClick={main.onClick}
          >
            {main.name}
          </Button>
        </div>
      )}
      {drag && lifted ? (
        <div
          ref={ghost}
          aria-hidden="true"
          className="pointer-events-none invisible fixed top-0 left-0 z-50 overflow-hidden rounded-xl border-[1.5px] border-primary shadow-[0_24px_48px_-16px_rgb(3_30_28/0.6)]"
          style={{ width: drag.width }}
        >
          {picture(lifted)}
        </div>
      ) : null}
    </>
  );
}
