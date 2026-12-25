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
import {
  AccountStatementDocument,
  type AccountStatementPdfData,
  GuestBillDocument,
  type GuestBillPdfData,
  GuestReceiptDocument,
  type GuestReceiptPdfData,
} from "./guest-bill";
import { IdCardDocument, type IdCardPdfData } from "./id-card";
import { InvoiceDocument, type InvoicePdfData } from "./invoice";
import { LabResultDocument, type LabResultPdfData } from "./lab-result";
import { MemberCardsDocument, type MemberCardsPdfData } from "./member-cards";
import { PatientCardDocument, type PatientCardPdfData } from "./patient-card";
import { PrescriptionDocument, type PrescriptionPdfData } from "./prescription";
import { ReferralDocument, type ReferralPdfData } from "./referral";
import { ReportCardDocument, type ReportCardPdfData } from "./report-card";
import { ReceiptDocument, type ReceiptPdfData } from "./receipt";
import { StatementsDocument, type StatementsPdfData } from "./statement";
import {
  AgainstAdviceDocument,
  type AgainstAdvicePdfData,
  StaySummaryDocument,
  type StaySummaryPdfData,
} from "./stay-papers";
import { TableCodesDocument, type TableCodesPdfData } from "./table-codes";
import { TreatmentPlanDocument, type TreatmentPlanPdfData } from "./treatment-plan";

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
export {
  AccountStatementDocument,
  type AccountStatementPdfData,
  GuestBillDocument,
  type GuestBillPdfData,
  GuestReceiptDocument,
  type GuestReceiptPdfData,
} from "./guest-bill";
export { IdCardDocument, type IdCardPdfData } from "./id-card";
export { InvoiceDocument, type InvoicePdfData } from "./invoice";
export { LabResultDocument, type LabResultPdfData } from "./lab-result";
export { Letterhead, type LetterheadData } from "./letterhead";
export { MemberCardsDocument, type MemberCardsPdfData } from "./member-cards";
export { PatientCardDocument, type PatientCardPdfData } from "./patient-card";
export { PrescriptionDocument, type PrescriptionPdfData } from "./prescription";
export { ReferralDocument, type ReferralPdfData } from "./referral";
export { ReceiptDocument, type ReceiptPdfData } from "./receipt";
export { ReportCardDocument, type ReportCardPdfData } from "./report-card";
export { StatementsDocument, type StatementsPdfData } from "./statement";
export {
  AgainstAdviceDocument,
  type AgainstAdvicePdfData,
  StaySummaryDocument,
  type StaySummaryPdfData,
} from "./stay-papers";
export { TableCodesDocument, type TableCodesPdfData } from "./table-codes";
export { TreatmentPlanDocument, type TreatmentPlanPdfData } from "./treatment-plan";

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

/** Renders one patient card, front and back. */
export function renderPatientCardPdf(data: PatientCardPdfData): Promise<Buffer> {
  return renderToBuffer(PatientCardDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a doctor's referral letter. */
export function renderReferralPdf(data: ReferralPdfData): Promise<Buffer> {
  return renderToBuffer(ReferralDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders a lab result with the normal values. */
export function renderLabResultPdf(data: LabResultPdfData): Promise<Buffer> {
  return renderToBuffer(LabResultDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the medicines of one visit. */
export function renderPrescriptionPdf(data: PrescriptionPdfData): Promise<Buffer> {
  return renderToBuffer(PrescriptionDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the offer of a treatment plan. */
export function renderTreatmentPlanPdf(data: TreatmentPlanPdfData): Promise<Buffer> {
  return renderToBuffer(TreatmentPlanDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the summary a patient takes home after a stay in the ward. */
export function renderStaySummaryPdf(data: StaySummaryPdfData): Promise<Buffer> {
  return renderToBuffer(StaySummaryDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the form for leaving against medical advice, to sign by hand. */
export function renderAgainstAdvicePdf(data: AgainstAdvicePdfData): Promise<Buffer> {
  return renderToBuffer(AgainstAdviceDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the bill of a hotel guest. */
export function renderGuestBillPdf(data: GuestBillPdfData): Promise<Buffer> {
  return renderToBuffer(GuestBillDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the statement of a company account of a hotel. */
export function renderAccountStatementPdf(data: AccountStatementPdfData): Promise<Buffer> {
  return renderToBuffer(AccountStatementDocument({ data }) as ReactElement<DocumentProps>);
}

/** Renders the receipt of a hotel guest. */
export function renderGuestReceiptPdf(data: GuestReceiptPdfData): Promise<Buffer> {
  return renderToBuffer(GuestReceiptDocument({ data }) as ReactElement<DocumentProps>);
}
