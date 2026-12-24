"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { cn } from "@corex/ui/lib/utils";
import { ScanLine } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

/** What a scanned text means: a code to use, or a sentence that says why not. */
export type Scanned = { code: string } | { hint: string };

/** The words around the camera, for example for a guest's or a member's code. */
export type ScanTexts = {
  /** The button and the title: "Scan the guest's code". */
  title: string;
  /** For screen readers: what the camera looks for. */
  description: string;
  /** Shown under the picture before anything is seen. */
  start: string;
};

/** Long side of the picture that is searched: enough for a phone screen at arm's length. */
const LONG_SIDE = 800;
/** Time between looks, so an old phone stays cool. */
const PAUSE = 120;

type Reader = (data: Uint8ClampedArray, width: number, height: number) => string | null;

/** The decoder is loaded with the first scan, so the page itself stays light. */
async function loadReader(): Promise<Reader> {
  const { default: jsQR } = await import("jsqr");
  return (data, width, height) =>
    jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "The camera is blocked. Allow it for this site in your browser, or type the code.";
  if (name === "NotFoundError") return "This device has no camera. Type the code instead.";
  if (name === "NotReadableError")
    return "Another app is using the camera. Close it and try again, or type the code.";
  return "The camera could not start. Type the code instead.";
}

/** The same code in front of the camera counts once in this time. */
const SAME_CODE = 4_000;

/**
 * Shows the camera and reports the first code that `read` accepts. With `keepGoing` it
 * goes on to the next one, for a line of people.
 */
export function Camera({
  start: startHint,
  read: readText,
  onCode,
  keepGoing = false,
  className,
}: {
  start: string;
  read: (text: string) => Scanned;
  onCode: (code: string) => void;
  keepGoing?: boolean;
  /** The shape of the picture; square when left out. */
  className?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [hint, setHint] = useState(startHint);
  const [problem, setProblem] = useState(false);
  const found = useEffectEvent(onCode);
  const understand = useEffectEvent(readText);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let last = { code: "", seen: 0 };
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    function look(read: Reader) {
      const source = video.current;
      if (stopped || !source || !context) return;
      if (source.readyState >= source.HAVE_CURRENT_DATA && source.videoWidth > 0) {
        const scale = Math.min(1, LONG_SIDE / Math.max(source.videoWidth, source.videoHeight));
        canvas.width = Math.round(source.videoWidth * scale);
        canvas.height = Math.round(source.videoHeight * scale);
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        const picture = context.getImageData(0, 0, canvas.width, canvas.height);
        const text = read(picture.data, picture.width, picture.height);
        if (text) {
          const scan = understand(text);
          if ("code" in scan) {
            const now = Date.now();
            const again = keepGoing && scan.code === last.code && now - last.seen < SAME_CODE;
            last = { code: scan.code, seen: now };
            if (!again) {
              navigator.vibrate?.(60);
              if (keepGoing) setHint(startHint);
              found(scan.code);
            }
            if (!keepGoing) return;
          } else {
            setHint(scan.hint);
          }
        }
      }
      timer = setTimeout(() => look(read), PAUSE);
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera support");
        const [camera, read] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          }),
          loadReader(),
        ]);
        stream = camera;
        // Closed while the permission question was open.
        if (stopped || !video.current) {
          camera.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current.srcObject = camera;
        await video.current.play();
        look(read);
      } catch (error) {
        if (stopped) return;
        stream?.getTracks().forEach((t) => t.stop());
        setProblem(true);
        setHint(cameraProblem(error));
      }
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [keepGoing, startHint]);

  return (
    <div className="flex flex-col gap-3">
      {problem ? null : (
        <div
          className={cn(
            "relative aspect-square w-full overflow-hidden rounded-xl bg-ink",
            className,
          )}
        >
          <video
            ref={video}
            muted
            playsInline
            aria-hidden="true"
            className="size-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 aspect-square h-[72%] -translate-1/2 rounded-2xl border-4 border-white/90"
          />
        </div>
      )}
      <p
        role={problem ? "alert" : "status"}
        className={cn("text-[15px]", problem ? "font-medium text-danger" : "text-ink-soft")}
      >
        {hint}
      </p>
    </div>
  );
}

/** The scan button beside the code field, or with its words where it stands alone. */
export function ScanButton({
  texts,
  read,
  onCode,
  wide = false,
}: {
  texts: ScanTexts;
  read: (text: string) => Scanned;
  onCode: (code: string) => void;
  /** Shows the title on the button. */
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {wide ? (
          <Button variant="secondary">
            <ScanLine aria-hidden="true" />
            {texts.title}
          </Button>
        ) : (
          <Button variant="secondary" aria-label={texts.title} className="size-13 px-0">
            <ScanLine aria-hidden="true" className="size-6" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogTitle className="pr-10 text-xl font-bold">{texts.title}</DialogTitle>
        <DialogDescription className="sr-only">{texts.description}</DialogDescription>
        {open ? (
          <Camera
            start={texts.start}
            read={read}
            onCode={(code) => {
              setOpen(false);
              onCode(code);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
