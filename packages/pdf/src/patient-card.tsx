import { formatDate } from "@corex/core/dates";
import { Document, Image, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import type { LetterheadData } from "./letterhead";
import { pdfColors, pdfFonts } from "./theme";

export type PatientCardPdfData = {
  org: Pick<LetterheadData, "orgName" | "logoSrc" | "address" | "phone">;
  name: string;
  /** "PT-2026-00318" */
  number: string;
  dateOfBirth?: string | null;
  /** The patient number as a QR code: one path in a square of `size` units. */
  qr: { size: number; path: string };
};

const mm = (value: number) => (value * 72) / 25.4;
// The size of a bank card (ISO/IEC 7810 ID-1).
const face = {
  width: mm(85.6),
  height: mm(53.98),
  borderWidth: 0.5,
  borderColor: pdfColors.border,
} as const;
const bold = { fontFamily: pdfFonts.bold } as const;
const PALE = "#C8E0DE";

/**
 * One patient card at its real size, front and back side by side: cut around both and fold
 * in the middle. It names no illness and no doctor, so a lost card tells nothing.
 */
export function PatientCardDocument({ data }: { data: PatientCardPdfData }) {
  const { org } = data;
  const orgSize = org.orgName.length > 34 ? 9 : 11;
  return (
    <Document title={`Patient card ${data.number}`} author={org.orgName}>
      <Page
        size="A4"
        style={{ fontFamily: pdfFonts.body, color: pdfColors.ink, padding: 40, fontSize: 9 }}
      >
        <Text style={{ color: pdfColors.muted, marginBottom: 14 }}>
          Print at 100% on thick paper, cut around both sides and fold in the middle.
        </Text>
        <View style={{ flexDirection: "row" }}>
          <View style={face}>
            <View
              style={{
                height: 36,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 11,
                backgroundColor: pdfColors.primaryDark,
              }}
            >
              {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img */}
              {org.logoSrc ? <Image style={{ width: 22, height: 22 }} src={org.logoSrc} /> : null}
              <View>
                <Text style={[bold, { fontSize: orgSize, color: "#FFFFFF" }]}>{org.orgName}</Text>
                <Text style={{ fontSize: 7, color: PALE, marginTop: 1 }}>Patient card</Text>
              </View>
            </View>
            <View style={{ flex: 1, flexDirection: "row", gap: 8, padding: 11 }}>
              <View style={{ flex: 1, justifyContent: "space-between" }}>
                <Text style={[bold, { fontSize: data.name.length > 20 ? 11 : 14 }]}>
                  {data.name}
                </Text>
                <View>
                  <Text style={{ fontSize: 6.5, color: pdfColors.muted }}>Patient number</Text>
                  <Text style={[bold, { fontSize: 10, marginTop: 1 }]}>{data.number}</Text>
                  {data.dateOfBirth ? (
                    <>
                      <Text style={{ fontSize: 6.5, color: pdfColors.muted, marginTop: 5 }}>
                        Born
                      </Text>
                      <Text style={[bold, { fontSize: 9, marginTop: 1 }]}>
                        {formatDate(data.dateOfBirth, "UTC")}
                      </Text>
                    </>
                  ) : null}
                </View>
              </View>
              <Svg
                viewBox={`0 0 ${data.qr.size} ${data.qr.size}`}
                style={{ width: 88, height: 88 }}
              >
                <Path d={data.qr.path} fill={pdfColors.ink} />
              </Svg>
            </View>
          </View>
          <View
            style={{
              ...face,
              padding: 14,
              justifyContent: "space-between",
              backgroundColor: pdfColors.primaryDark,
            }}
          >
            <Text style={[bold, { fontSize: 11, color: "#FFFFFF", lineHeight: 1.4 }]}>
              {"Bring this card to every visit.\nWe scan it and find your record."}
            </Text>
            <View>
              <Text style={{ fontSize: 8, color: PALE }}>
                If you find this card, please return it to
              </Text>
              <Text style={[bold, { fontSize: 8.5, color: "#FFFFFF", marginTop: 2 }]}>
                {[org.orgName, org.address].filter(Boolean).join(", ")}
              </Text>
              {org.phone ? (
                <Text style={{ fontSize: 8, color: PALE, marginTop: 2 }}>{org.phone}</Text>
              ) : null}
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
