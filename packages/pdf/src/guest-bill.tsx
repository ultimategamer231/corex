import { formatMoney, type Money } from "@corex/core/money";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { DocumentFooter } from "./document-footer";
import { formatDateTime } from "@corex/core/dates";
import { docStyles } from "./invoice";
import { Letterhead, type LetterheadData } from "./letterhead";
import { pdfColors } from "./theme";

/** The bill of a hotel guest, also in the middle of a stay (Corex Hotel). */
export type GuestBillPdfData = {
  org: LetterheadData;
  timezone: string;
  /** The number of the booking, for example SG-1002. */
  number: string;
  guest: string;
  /** Room and days, for example "Room 104, 12 to 15 January". */
  stay: string;
  lines: { day: string; what: string; amount: Money }[];
  discount: Money | null;
  total: Money;
  tax: { name: string; amount: Money } | null;
  payments: { day: string; how: string; receipt: string; amount: Money; counts: Money }[];
  paid: Money;
  balance: Money;
  generatedAt: Date;
};

const day = { width: 62 };
const what = { flex: 1, paddingRight: 8 };
const amount = { width: 90, textAlign: "right" as const };

export function GuestBillDocument({ data }: { data: GuestBillPdfData }) {
  const owes = data.balance.amountMinor >= 0n;
  const balance = owes ? data.balance : { ...data.balance, amountMinor: -data.balance.amountMinor };
  return (
    <Document title={`Bill ${data.number}`} author={data.org.orgName}>
      <Page size="A4" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <View>
            <Text style={docStyles.title}>Bill</Text>
            <Text style={docStyles.value}>{data.number}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={docStyles.label}>Guest</Text>
            <Text style={[docStyles.value, docStyles.bold]}>{data.guest}</Text>
            <Text style={docStyles.value}>{data.stay}</Text>
          </View>
        </View>
        <View style={docStyles.tableHead}>
          <Text style={day}>Day</Text>
          <Text style={what}>What</Text>
          <Text style={amount}>Amount</Text>
        </View>
        {data.lines.map((l, i) => (
          <View key={i} style={docStyles.tableRow} wrap={false}>
            <Text style={day}>{l.day}</Text>
            <Text style={what}>{l.what}</Text>
            <Text style={amount}>{formatMoney(l.amount)}</Text>
          </View>
        ))}
        <View style={docStyles.totals} wrap={false}>
          {data.discount ? (
            <View style={docStyles.totalRow}>
              <Text>Discount</Text>
              <Text>{formatMoney(data.discount)}</Text>
            </View>
          ) : null}
          <View style={docStyles.totalRow}>
            <Text>Total</Text>
            <Text style={docStyles.bold}>{formatMoney(data.total)}</Text>
          </View>
          {data.tax ? (
            <View style={docStyles.totalRow}>
              <Text style={{ color: pdfColors.muted }}>{data.tax.name} in it</Text>
              <Text style={{ color: pdfColors.muted }}>{formatMoney(data.tax.amount)}</Text>
            </View>
          ) : null}
          <View style={docStyles.totalRow}>
            <Text>Paid</Text>
            <Text>{formatMoney(data.paid)}</Text>
          </View>
          <View style={[docStyles.totalRow, { borderTopWidth: 1, borderTopColor: pdfColors.ink }]}>
            <Text style={docStyles.bold}>{owes ? "Left to pay" : "To give back"}</Text>
            <Text style={docStyles.bold}>{formatMoney(balance)}</Text>
          </View>
        </View>
        {data.payments.length > 0 ? (
          <View style={{ marginTop: 18 }}>
            <Text style={docStyles.label}>Payments</Text>
            {data.payments.map((p, i) => (
              <View key={i} style={[docStyles.tableRow, { paddingHorizontal: 0 }]} wrap={false}>
                <Text style={day}>{p.day}</Text>
                <Text style={what}>
                  {p.how}, receipt {p.receipt}
                </Text>
                <Text style={amount}>
                  {formatMoney(p.amount)}
                  {p.amount.currency === p.counts.currency
                    ? ""
                    : `\ncounts as ${formatMoney(p.counts)}`}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <DocumentFooter
          documentLabel={`Bill ${data.number}`}
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}

/** The receipt of one payment or refund of a hotel guest. */
export type GuestReceiptPdfData = {
  org: LetterheadData;
  timezone: string;
  number: string;
  refund: boolean;
  guest: string;
  bill: string;
  amount: Money;
  how: string;
  reference: string | null;
  /** Only when it was paid in the other currency. */
  rate: string | null;
  countsFor: Money | null;
  at: string;
  by: string;
  /** Mobile money that nobody has seen in the account yet. */
  toCheck: boolean;
  takenBack: string | null;
  balance: Money;
  generatedAt: Date;
};

export function GuestReceiptDocument({ data }: { data: GuestReceiptPdfData }) {
  const title = data.refund ? "Refund" : "Receipt";
  const rows: [string, string][] = [
    [data.refund ? "Given to" : "Received from", data.guest],
    ["For bill", data.bill],
    ["Paid with", data.how],
    ...(data.reference ? ([["Reference", data.reference]] as [string, string][]) : []),
    ...(data.rate && data.countsFor
      ? ([
          ["Rate", data.rate],
          ["Counts on the bill as", formatMoney(data.countsFor)],
        ] as [string, string][])
      : []),
    ["When", formatDateTime(data.at, data.timezone)],
    ["By", data.by],
    ...(data.balance.amountMinor >= 0n
      ? ([["Left to pay today", formatMoney(data.balance)]] as [string, string][])
      : []),
  ];
  return (
    <Document title={`${title} ${data.number}`} author={data.org.orgName}>
      <Page size="A5" style={docStyles.page}>
        <Letterhead data={data.org} />
        <View style={docStyles.row}>
          <View>
            <Text style={docStyles.title}>{title}</Text>
            <Text>{data.number}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={docStyles.label}>{data.refund ? "Amount given" : "Amount received"}</Text>
            <Text style={[docStyles.bold, { fontSize: 16, color: pdfColors.primaryDark }]}>
              {formatMoney(data.amount)}
            </Text>
          </View>
        </View>
        {data.takenBack ? (
          <Text style={docStyles.voidBanner}>TAKEN BACK: {data.takenBack}</Text>
        ) : null}
        {data.toCheck ? (
          <Text style={docStyles.voidBanner}>
            Counts as soon as the money is found in the account
          </Text>
        ) : null}
        <View style={{ marginTop: 16 }}>
          {rows.map(([name, value]) => (
            <View key={name} style={[docStyles.tableRow, { paddingHorizontal: 0 }]}>
              <Text style={{ flex: 1, color: pdfColors.muted }}>{name}</Text>
              <Text style={{ flex: 1, textAlign: "right" }}>{value}</Text>
            </View>
          ))}
        </View>
        <DocumentFooter
          documentLabel={`${title} ${data.number}`}
          generatedAt={data.generatedAt}
          timezone={data.timezone}
        />
      </Page>
    </Document>
  );
}
