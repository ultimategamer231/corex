import type { Metadata } from "next";
import { PicturesTool } from "@/components/pdf/pictures-tool";
import { pdfJobs } from "@/content/pdf";

export const metadata: Metadata = { title: pdfJobs.pictures.name };

export default function PicturesPage() {
  return <PicturesTool />;
}
