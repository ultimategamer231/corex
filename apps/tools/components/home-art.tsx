import { cn } from "@corex/ui/lib/utils";
import Image, { type StaticImageData } from "next/image";
import cvFile from "@/content/art/cv-modern.svg";
import studentFile from "@/content/art/cv-student.svg";
import invoiceFile from "@/content/art/invoice.svg";
import codeFile from "@/content/art/qr-code.svg";
import pictureFile from "@/content/art/qr-picture.svg";
import type { ToolId } from "@/content/tools";

// Next.js gives the address and size of a drawing without saying so in its types.
const [cv, student, code, picture, invoice] = [
  cvFile,
  studentFile,
  codeFile,
  pictureFile,
  invoiceFile,
] as StaticImageData[] as [
  StaticImageData,
  StaticImageData,
  StaticImageData,
  StaticImageData,
  StaticImageData,
];

function Paper({ src, className }: { src: StaticImageData; className: string }) {
  return (
    <Image
      src={src}
      alt=""
      unoptimized
      loading="eager"
      className={cn(
        "absolute h-auto bg-white shadow-[0_24px_48px_-18px_rgb(3_30_28/0.7)]",
        className,
      )}
    />
  );
}

/** Real results of the tools, laid out like papers on a table. */
export function Papers() {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto h-[270px] w-full max-w-[420px] lg:mx-0 lg:h-full lg:min-h-[520px] lg:max-w-none"
    >
      <Paper
        src={cv}
        className="top-10 -left-3 w-[52%] -rotate-6 lg:top-14 lg:left-2 lg:w-[290px]"
      />
      <Paper
        src={invoice}
        className="top-3 left-[30%] w-[54%] rotate-3 lg:top-7 lg:left-[210px] lg:w-[320px]"
      />
      <Paper
        src={picture}
        className="right-2 bottom-5 w-[33%] rounded-xl p-1.5 lg:right-0 lg:bottom-8 lg:w-[190px] lg:p-3"
      />
    </div>
  );
}

const pictures: Partial<
  Record<ToolId, { src: StaticImageData; ground: string; className: string }>
> = {
  qr: {
    src: code,
    ground: "bg-primary-dark",
    className: "top-[17%] left-[17%] w-[66%] rounded-lg p-1 lg:rounded-xl lg:p-2",
  },
  invoices: {
    src: invoice,
    ground: "bg-primary",
    className: "top-[14%] left-[16%] w-[84%] rounded-tl-md",
  },
  cv: {
    src: student,
    ground: "bg-tint",
    className: "top-[14%] left-[15%] w-[70%] shadow-[0_8px_20px_-8px_rgb(3_30_28/0.4)]",
  },
};

/** Three pages in their order, for the PDF tools. */
function Sheets() {
  return (
    <span
      aria-hidden="true"
      className="relative block aspect-[11/12] w-[108px] shrink-0 overflow-hidden rounded-2xl bg-accent lg:w-[184px]"
    >
      {["top-[14%] left-[13%]", "top-[26%] left-[28%]", "top-[38%] left-[43%]"].map((place, i) => (
        <span
          key={place}
          className={cn(
            "absolute flex aspect-[21/27] w-[44%] bg-white p-1.5 font-display text-[18px] leading-none font-extrabold text-primary-dark shadow-[0_8px_18px_-8px_rgb(3_30_28/0.6)] lg:p-2.5 lg:text-[30px]",
            place,
          )}
        >
          {i + 1}
        </span>
      ))}
    </span>
  );
}

/** The picture next to the name of a tool. */
export function ToolPicture({ tool }: { tool: ToolId }) {
  if (tool === "pdf") return <Sheets />;
  const shown = pictures[tool];
  if (!shown) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block aspect-[11/12] w-[108px] shrink-0 overflow-hidden rounded-2xl lg:w-[184px]",
        shown.ground,
      )}
    >
      <Image
        src={shown.src}
        alt=""
        unoptimized
        className={cn("absolute h-auto bg-white", shown.className)}
      />
    </span>
  );
}
