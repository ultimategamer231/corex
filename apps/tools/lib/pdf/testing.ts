// For tests only: invented PDF files with everything that can go wrong with other people's.
import {
  degrees,
  PDFArray,
  type PDFContext,
  PDFDict,
  PDFDocument,
  PDFName,
  type PDFPage,
  PDFString,
  StandardFonts,
} from "@cantoo/pdf-lib";

export type MakePdf = {
  /** The text of every page. */
  pages: string[];
  size?: [number, number];
  /** How the pages are already turned. */
  turn?: number;
  /** The last chance to change the file before it is written. */
  more?: (pdf: PDFDocument, pages: PDFPage[]) => void | Promise<void>;
  /** Many programs write long lists in packed form, others in plain form. */
  packed?: boolean;
};

export async function makePdf({ pages, size = [595, 842], turn = 0, more, packed }: MakePdf) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheets = pages.map((text) => {
    const page = pdf.addPage(size);
    page.drawText(text, { x: 40, y: size[1] - 60, size: 20, font });
    if (turn) page.setRotation(degrees(turn));
    return page;
  });
  await more?.(pdf, sheets);
  return pdf.save({ useObjectStreams: packed ?? true });
}

export const lockedPdf = (password: string) =>
  makePdf({
    pages: ["Locked"],
    more: (pdf) => pdf.encrypt({ userPassword: password, ownerPassword: "owner", permissions: {} }),
  });

const dict = (context: PDFContext, entries: Record<string, unknown>) =>
  context.obj(entries as Parameters<PDFContext["obj"]>[0]) as unknown as PDFDict;

/** Looks signed to every program that only reads: the signature itself is invented. */
export const signedPdf = (pages = ["Rental contract"]) =>
  makePdf({
    pages,
    more: (pdf, [first]) => {
      const { context } = pdf;
      const signature = context.register(
        dict(context, {
          Type: "Sig",
          Filter: "Adobe.PPKLite",
          SubFilter: "adbe.pkcs7.detached",
          ByteRange: [0, 100, 200, 100],
          Contents: PDFString.of("invented"),
        }),
      );
      const field = context.register(
        dict(context, {
          Type: "Annot",
          Subtype: "Widget",
          FT: "Sig",
          T: PDFString.of("Signature1"),
          Rect: [40, 40, 200, 90],
          V: signature,
        }),
      );
      first?.node.set(PDFName.of("Annots"), context.obj([field]));
      pdf.catalog.set(
        PDFName.of("AcroForm"),
        context.register(dict(context, { Fields: [field], SigFlags: 3 })),
      );
    },
  });

export { dict, PDFArray, PDFDict, PDFName };
