import { formatDateTime } from "@corex/core/dates";
import { formatMoney, type Money } from "@corex/core/money";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { documentNumber } from "./format";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

const METHOD_LABEL = {
  cash: "Cash",
  mobile_money: "Mobile money",
  bank: "Bank transfer",
  other: "Other",
} as const;

export type ReceiptPdfData = {
  org: LetterheadData;
  timezone: string;
  number: number;
  /** Null for money taken before there is a bill: then `purpose` says what it is for. */
  invoiceNumber: number | string | null;
  purpose?: string;
  receivedFrom: string;
  amount: Money;
  method: keyof typeof METHOD_LABEL;
  reference?: string | null;
  /** Paid in several ways at once: each with its amount, instead of `method` (CLN-33). */
  parts?: { method: keyof typeof METHOD_LABEL; amount: Money; reference?: string | null }[];
  receivedAt: string;
  receivedBy?: string | null;
  balanceAfter: Money | null;
  /** A voided payment's receipt stays printable, marked void with the reason (CORE-07). */
  voidReason?: string | null;
  generatedAt: Date;
};

export function ReceiptDocument({ data }: { data: ReceiptPdfData }) {
  const deposit = data.invoiceNumber === null;
  const title = deposit ? "Deposit receipt" : "Receipt";
  const label = documentNumber(deposit ? "DEP" : "RCT", data.number);
  const rows: [string, string][] = [
    ["Received from", data.receivedFrom],
    ...(data.invoiceNumber === null
      ? []
      : ([
          [
            "For invoice",
            typeof data.invoiceNumber === "string"
              ? data.invoiceNumber
              : documentNumber("INV", data.invoiceNumber),
          ],
        ] as [string, string][])),
    ...(data.purpose ? ([["For", data.purpose]] as [string, string][]) : []),
    ...(data.parts && data.parts.length > 1
      ? data.parts.map((p): [string, string] => [
          p.reference ? `${METHOD_LABEL[p.method]}, ${p.reference}` : METHOD_LABEL[p.method],
          formatMoney(p.amount),
        ])
      : ([
          ["Payment method", METHOD_LABEL[data.method]],
          ...(data.reference ? [["Reference", data.reference]] : []),
        ] as [string, string][])),
    ["Date received", formatDateTime(data.receivedAt, data.timezone)],
    ...(data.receivedBy ? ([["Received by", data.receivedBy]] as [string, string][]) : []),
    ...(data.balanceAfter
      ? ([["Balance after this payment", formatMoney(data.balanceAfter)]] as [string, string][])
      : []),
  ];
  return (
    <Document title={`${title} ${label}`} author={data.org.orgName}>
      <Page size="A5" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <View>
            <Text style={docStyles.title}>{title}</Text>
            <Text>{label}</Text>
          </View>
          <View>
            <Text style={docStyles.label}>Amount received</Text>
            <Text style={[docStyles.bold, { fontSize: 16, color: pdfColors.primaryDark }]}>
              {formatMoney(data.amount)}
            </Text>
          </View>
        </View>
        {data.voidReason ? <Text style={docStyles.voidBanner}>VOID: {data.voidReason}</Text> : null}
        <View style={{ marginTop: 16 }}>
          {rows.map(([name, value], i) => (
            <View key={i} style={[docStyles.tableRow, { paddingHorizontal: 0 }]}>
              <Text style={{ flex: 1, color: pdfColors.muted }}>{name}</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>{value}</Text>
            </View>
          ))}
        </View>
        <DocumentFooter
          documentLabel={`${title} ${label}`}
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
