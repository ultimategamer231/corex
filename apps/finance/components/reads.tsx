"use client";

import Link from "next/link";
import type * as React from "react";
import { createContext, use } from "react";

/**
 * True for an outside accountant, who reads the same pages as the office. Forms, questions and links
 * that change something ask here and are not shown (components/action-form.tsx). The action behind
 * each of them and the database refuse that role anyway (FIN-44).
 */
const Reads = createContext(false);
export const ReadsProvider = Reads.Provider;
export const useReads = () => use(Reads);

/** A link to a page where something is written down or changed. */
export function WriteLink(props: React.ComponentProps<typeof Link>) {
  return useReads() ? null : <Link {...props} />;
}

/** What only makes sense together with a form: its card, its heading. */
export function Writes({ children }: { children: React.ReactNode }) {
  return useReads() ? null : children;
}
