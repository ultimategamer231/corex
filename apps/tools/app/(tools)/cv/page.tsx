import type { Metadata } from "next";
import { CvTool } from "@/components/cv/cv-tool";

export const metadata: Metadata = { title: "Write your CV" };

export default function CvPage() {
  return <CvTool />;
}
