import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { PhotosTool } from "@/components/pdf/photos-tool";
import { jobMetadata } from "@/lib/seo";

export const metadata: Metadata = jobMetadata("photos");

export default function PhotosPage() {
  return (
    <>
      <PhotosTool />
      <AboutTool tool="pdf" job="photos" />
    </>
  );
}
