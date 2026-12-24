import { type DocumentProps, Font, renderToBuffer } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import {
  GradeReportDocument,
  type GradeReportPdfData,
  TranscriptDocument,
  type TranscriptPdfData,
} from "./academic";
import {
  PayslipDocument,
  type PayslipPdfData,
  ReportDocument,
  type ReportPdfData,
} from "./finance";
import { CertificateDocument, type CertificatePdfData } from "./certificate";
import { BillingDocument, type BillingDocData } from "./corex-billing";
import { IdCardDocument, type IdCardPdfData } from "./id-card";
import { InvoiceDocument, type InvoicePdfData } from "./invoice";
import { MemberCardsDocument, type MemberCardsPdfData } from "./member-cards";
import { ReportCardDocument, type ReportCardPdfData } from "./report-card";
import { ReceiptDocument, type ReceiptPdfData } from "./receipt";
import { StatementsDocument, type StatementsPdfData } from "./statement";
import { TableCodesDocument, type TableCodesPdfData } from "./table-codes";

export {
  type CourseResultRow,
  GradeReportDocument,
  type GradeReportPdfData,
  type StudentHeading,
  TranscriptDocument,
  type TranscriptPdfData,
} from "./academic";
export { BillingDocument, type BillingDocData } from "./corex-billing";
export { CertificateDocument, type CertificatePdfData } from "./certificate";
export { DocumentFooter } from "./document-footer";
export {
  PayslipDocument,
  type PayslipPdfData,
  ReportDocument,
  type ReportPdfData,
} from "./finance";
export { documentNumber } from "./format";
export { IdCardDocument, type IdCardPdfData } from "./id-card";
export { InvoiceDocument, type InvoicePdfData } from "./invoice";
export { Letterhead, type LetterheadData } from "./letterhead";
export { MemberCardsDocument, type MemberCardsPdfData } from "./member-cards";
export { ReceiptDocument, type ReceiptPdfData } from "./receipt";
export { ReportCardDocument, type ReportCardPdfData } from "./report-card";
export { StatementsDocument, type StatementsPdfData } from "./statement";
export { TableCodesDocument, type TableCodesPdfData } from "./table-codes";

/** Renders an invoice PDF on the server (SPEC.md 2: generated server-side). */
export function renderInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return renderToBuffer(InvoiceDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a receipt PDF on the server. */
export function renderReceiptPdf(data: ReceiptPdfData): Promise<Buffer> {
  return renderToBuffer(ReceiptDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a semester grade report PDF. */
export function renderGradeReportPdf(data: GradeReportPdfData): Promise<Buffer> {
  return renderToBuffer(GradeReportDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a transcript PDF. */
export function renderTranscriptPdf(data: TranscriptPdfData): Promise<Buffer> {
  return renderToBuffer(TranscriptDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a High School report card PDF. */
export function renderReportCardPdf(data: ReportCardPdfData): Promise<Buffer> {
  return renderToBuffer(ReportCardDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders student ID cards, five to a page. */
export function renderIdCardsPdf(data: IdCardPdfData): Promise<Buffer> {
  return renderToBuffer(IdCardDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders church member cards, ten to a page. */
export function renderMemberCardsPdf(data: MemberCardsPdfData): Promise<Buffer> {
  return renderToBuffer(MemberCardsDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a church certificate on one landscape page. */
export function renderCertificatePdf(data: CertificatePdfData): Promise<Buffer> {
  return renderToBuffer(CertificateDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders giving statements, one page for each member. */
export function renderStatementsPdf(data: StatementsPdfData): Promise<Buffer> {
  return renderToBuffer(StatementsDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders QR code stands for tables, four to a page. */
export function renderTableCodesPdf(data: TableCodesPdfData): Promise<Buffer> {
  return renderToBuffer(TableCodesDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a payslip PDF from its approved lines. */
export function renderPayslipPdf(data: PayslipPdfData): Promise<Buffer> {
  return renderToBuffer(PayslipDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a report table PDF (Finance reports). */
export function renderReportPdf(data: ReportPdfData): Promise<Buffer> {
  return renderToBuffer(ReportDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a Corex invoice, receipt or quote (Corex Admin, SPEC-ADMIN.md 9.4). */
export function renderBillingPdf(data: BillingDocData): Promise<Buffer> {
  // Corex documents wrap whole words ("Digital", not "Dig-ital"). Only Corex Admin
  // renders these, so the setting does not reach the product apps' PDFs.
  Font.registerHyphenationCallback((word) => [word]);
  return renderToBuffer(BillingDocument({ data }) as ReactElement<DocumentProps>);
}
