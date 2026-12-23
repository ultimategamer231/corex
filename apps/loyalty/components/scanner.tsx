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
import { readScan } from "@/lib/codes";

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

/** Shows the camera and reports the first guest code it sees. */
function Camera({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [hint, setHint] = useState("Hold the guest's code in front of the camera.");
  const [problem, setProblem] = useState(false);
  const found = useEffectEvent(onCode);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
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
          const scan = readScan(text);
          if (scan.type === "guest") {
            navigator.vibrate?.(60);
            found(scan.code);
            return;
          }
          setHint(
            scan.type === "place"
              ? "That is the code for guests to join. Scan the one on the guest's phone."
              : "That is not a guest's code.",
          );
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
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {problem ? null : (
        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-ink">
          <video
            ref={video}
            muted
            playsInline
            aria-hidden="true"
            className="size-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-[14%] rounded-2xl border-4 border-white/90"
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

/** The scan button beside the code field. */
export function ScanButton({ onCode }: { onCode: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" aria-label="Scan the guest's code" className="size-13 px-0">
          <ScanLine aria-hidden="true" className="size-6" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogTitle className="pr-10 text-xl font-bold">Scan the guest&apos;s code</DialogTitle>
        <DialogDescription className="sr-only">
          The camera looks for the code on the guest&apos;s phone and closes by itself.
        </DialogDescription>
        {open ? (
          <Camera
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
