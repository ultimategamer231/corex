import { cn } from "@corex/ui/lib/utils";
import Image from "next/image";
import { hub } from "@/content/hub/copy";
import type { HubArt } from "@/lib/hub/types";

/** One turn of a round: a ring in equal parts, one of them lit. */
function Round() {
  const parts = 6;
  const [cx, cy, radius] = [270, 170, 120];
  const gap = 0.07;
  const point = (angle: number) =>
    `${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  return (
    <svg
      viewBox="0 0 400 236"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
    >
      {Array.from({ length: parts }, (_, i) => {
        const start = (2 * Math.PI * i) / parts - Math.PI / 2 + gap;
        const end = (2 * Math.PI * (i + 1)) / parts - Math.PI / 2 - gap;
        return (
          <path
            key={i}
            d={`M${point(start)}A${radius} ${radius} 0 0 1 ${point(end)}`}
            fill="none"
            strokeWidth="52"
            className={i === parts - 1 ? "stroke-accent" : "stroke-primary"}
          />
        );
      })}
    </svg>
  );
}

function Receipt() {
  const row = "mt-2 flex justify-between gap-3";
  return (
    <div className="absolute top-8 left-1/2 h-60 w-[230px] -translate-x-1/2 bg-background px-5 py-5 text-sm text-ink shadow-[0_20px_40px_-16px_rgb(5_47_45/0.6)]">
      <p className="font-display text-[19px] font-extrabold">Receipt 1002</p>
      <p className="mt-3 flex justify-between">
        <span>Samuel W.</span>
        <span>Grade 7</span>
      </p>
      <p className={cn(row, "border-t border-border pt-2.5")}>
        <span>Paid</span>
        <b>$100</b>
      </p>
      <p className={row}>
        <span>Still owed</span>
        <b className="text-notice-icon">$80</b>
      </p>
    </div>
  );
}

/** The drawing on a tool's card. Decorative: the title beside it says what it is. */
export function ToolArt({ art, className }: { art: HubArt; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative h-[220px] overflow-hidden rounded-2xl text-white",
        art.kind === "round"
          ? "bg-primary-darker"
          : art.kind === "receipt"
            ? "bg-primary"
            : art.kind === "number"
              ? "bg-primary-dark"
              : "bg-primary/20",
        className,
      )}
    >
      {art.kind === "round" ? <Round /> : null}
      {art.kind === "receipt" ? <Receipt /> : null}
      {art.kind === "currencies" ? (
        <div className="absolute inset-0 grid grid-cols-2 font-display text-[clamp(56px,8.5vw,112px)] font-extrabold tracking-[-0.05em] max-sm:text-[84px]">
          <span className="flex items-center justify-center bg-tint text-primary-dark">$</span>
          <span className="flex items-center justify-center bg-accent text-accent-foreground">
            L$
          </span>
        </div>
      ) : null}
      {art.kind === "number" ? (
        <div className="absolute right-5 bottom-6 left-7">
          <p className="font-display text-[62px] leading-none font-extrabold tracking-[-0.05em] whitespace-nowrap max-sm:text-[52px]">
            {art.value}
          </p>
          <p className="mt-2 text-base max-sm:hidden">{art.caption}</p>
        </div>
      ) : null}
      {art.kind === "picture" ? (
        <Image
          src={art.src}
          alt=""
          width={1200}
          height={750}
          sizes="(min-width: 900px) 560px, 480px"
          className="absolute top-7 left-7 h-auto w-[480px] max-w-none rounded-lg shadow-[0_20px_40px_-20px_rgb(5_47_45/0.55)]"
        />
      ) : null}
    </div>
  );
}

/** Two drawers, one for each currency, never added together. */
export function Drawers({ className }: { className?: string }) {
  const { label, usd, lrd } = hub.hero.drawers;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "w-[clamp(190px,21vw,264px)] overflow-hidden rounded-2xl shadow-[0_26px_44px_-18px_rgb(5_30_28/0.7)]",
        className,
      )}
    >
      {[
        { ...usd, tone: "bg-tint text-primary-dark" },
        { ...lrd, tone: "bg-accent text-accent-foreground" },
      ].map((drawer) => (
        <div key={drawer.name} className={cn("flex flex-col gap-3 px-5 py-4", drawer.tone)}>
          <span className="text-[15px] font-semibold">{drawer.name}</span>
          <span className="font-display text-[clamp(36px,4.2vw,54px)] leading-none font-extrabold tracking-[-0.05em] tabular-nums">
            {drawer.amount}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The teal and orange diagonals behind a dark hero (wide screens only). */
export function Diagonals() {
  return (
    <div aria-hidden="true" className="max-lg:hidden">
      <div className="absolute inset-y-0 right-0 w-[46%] bg-primary [clip-path:polygon(26%_0,100%_0,100%_100%,0_100%)]" />
      <div className="absolute inset-y-0 right-[39%] w-[5%] bg-accent [clip-path:polygon(70%_0,100%_0,30%_100%,0_100%)]" />
    </div>
  );
}
