// What the service worker may keep, shared by the worker and the pages (TOOL-03).

export const KEEP_MESSAGE = "corex-tools-keep";
export const FILES_CACHE = "corex-tools-files";
export const PAGES_CACHE = "corex-tools-pages";
/** Where the letters lie that some PDF files expect (app/pdf-files). */
export const PDF_FILES = "/pdf-files";

/** Corex's own scripts, styles, fonts and icons: the same for everybody. */
export function isPageFile(path: string): boolean {
  return (
    /^\/_next\/static\/[\w./~%()[\]-]+$/.test(path) ||
    /^\/pdf-files\/[\d.]+\/[\w.-]+$/.test(path) ||
    /^\/(fonts\/[\w.-]+|icon[\w.-]*|manifest\.webmanifest)$/.test(path)
  );
}

/** Tool pages. Pages about a person's account always come from the server. */
export function isKeptPage(path: string): boolean {
  return /^\/$|^\/(qr|invoices|cv|pdf|privacy|help)(\/[\w-]+)*$/.test(path);
}
