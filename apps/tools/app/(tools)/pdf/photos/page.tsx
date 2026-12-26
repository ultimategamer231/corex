import type { Metadata } from "next";
import { PhotosTool } from "@/components/pdf/photos-tool";
import { pdfJobs } from "@/content/pdf";

export const metadata: Metadata = { title: pdfJobs.photos.name };

export default function PhotosPage() {
  return <PhotosTool />;
}
