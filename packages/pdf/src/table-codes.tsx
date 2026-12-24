import { Document, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import { pdfColors, pdfFonts } from "./theme";

export type TableCodesPdfData = {
  orgName: string;
  /** "Eat with us, and the 5th visit is half price." */
  headline: string;
  codes: {
    /** "Table 4" */
    label: string;
    /** The QR code as one path in a square of `size` units. */
    qr: { size: number; path: string };
  }[];
};

const PER_PAGE = 4;
const bold = { fontFamily: pdfFonts.bold } as const;

/** QR codes to stand on tables: four to an A4 page, to cut along the lines. */
export function TableCodesDocument({ data }: { data: TableCodesPdfData }) {
  const pages = Array.from({ length: Math.ceil(data.codes.length / PER_PAGE) }, (_, i) =>
    data.codes.slice(i * PER_PAGE, (i + 1) * PER_PAGE),
  );
  return (
    <Document title="QR codes" author={data.orgName}>
      {pages.map((codes, i) => (
        <Page
          key={i}
          size="A4"
          style={{
            fontFamily: pdfFonts.body,
            color: pdfColors.ink,
            flexDirection: "row",
            flexWrap: "wrap",
          }}
        >
          {codes.map((code) => (
            <View
              key={code.label}
              style={{
                width: "50%",
                // Half of A4 (841.89 points), a little less so four always fit.
                height: 420,
                padding: 26,
                alignItems: "center",
                justifyContent: "space-between",
                borderWidth: 0.5,
                borderStyle: "dashed",
                borderColor: pdfColors.border,
              }}
              wrap={false}
            >
              <Text style={[bold, { fontSize: 14, color: pdfColors.primaryDark }]}>
                {data.orgName}
              </Text>
              <Text style={[bold, { fontSize: 18, lineHeight: 1.25, textAlign: "center" }]}>
                {data.headline}
              </Text>
              <Svg
                viewBox={`0 0 ${code.qr.size} ${code.qr.size}`}
                style={{ width: 178, height: 178 }}
              >
                <Path d={code.qr.path} fill={pdfColors.ink} />
              </Svg>
              <View style={{ alignItems: "center" }}>
                <Text style={{ fontSize: 11 }}>Point your phone&apos;s camera here.</Text>
                <Text style={{ fontSize: 9, color: pdfColors.muted, marginTop: 5 }}>
                  No app and no password needed. {code.label}
                </Text>
              </View>
            </View>
          ))}
        </Page>
      ))}
    </Document>
  );
}
