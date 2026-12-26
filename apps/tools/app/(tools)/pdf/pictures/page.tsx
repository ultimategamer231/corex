import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { PicturesTool } from "@/components/pdf/pictures-tool";
import { jobMetadata } from "@/lib/seo";

export const metadata: Metadata = jobMetadata("pictures");

export default function PicturesPage() {
  return (
    <>
      <PicturesTool />
      <AboutTool tool="pdf" job="pictures" />
    </>
  );
}
