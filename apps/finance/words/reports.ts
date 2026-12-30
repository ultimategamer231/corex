export const reports = {
  none: "Nothing in this period.",
  downloadAs: "Download",
  download: { pdf: "PDF", xlsx: "Excel" },
  demoLimit: (rows: number) =>
    `Files in the demo hold at most ${rows} rows. Choose a shorter period.`,
};
