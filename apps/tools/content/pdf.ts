/** The five jobs with a PDF: names, addresses and the words of the list. */
export type PdfJobId = "photos" | "order" | "join" | "split" | "pictures";

export const pdfJobs: Record<
  PdfJobId,
  { path: string; name: string; title: string; text: string }
> = {
  photos: {
    path: "/pdf/photos",
    name: "Photos to PDF",
    title: "Photos to PDF",
    text: "One PDF from photos of papers",
  },
  order: {
    path: "/pdf/order",
    name: "Put pages in order",
    title: "Put pages in order",
    text: "Move, turn or delete pages",
  },
  join: {
    path: "/pdf/join",
    name: "Join files",
    title: "Join files",
    text: "Several PDFs become one",
  },
  split: {
    path: "/pdf/split",
    name: "Split a file",
    title: "Split a file",
    text: "Take out the pages you need",
  },
  pictures: {
    path: "/pdf/pictures",
    name: "PDF to pictures",
    title: "PDF to pictures",
    text: "One picture for each page",
  },
};

export const pdfList: PdfJobId[] = ["photos", "order", "join", "split", "pictures"];
