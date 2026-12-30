import { Archivo, IBM_Plex_Sans } from "next/font/google";

// Archivo for headings and large figures, IBM Plex Sans for the rest. next/font keeps them
// on our own server: the browser asks Google for nothing.
const archivo = Archivo({ subsets: ["latin"], display: "swap", variable: "--font-archivo" });
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
});

/** Class names that define the font CSS variables. Put on <html>. */
export const fontVariables = `${archivo.variable} ${plex.variable}`;
