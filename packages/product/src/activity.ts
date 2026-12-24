/** One step in the history of who changed what, in words. */
export type Activity = {
  /** As the database wrote it, to the microsecond: also the place to continue from. */
  at: string;
  who: string;
  /** "submitted Grade 11 A Mathematics, Period 2 for approval" */
  what: string;
  /** The page of the record, where there is one. */
  href: string | null;
  reason: string | null;
  /** What was different, for one changed record. */
  details: { label: string; from: string; to: string }[];
};
