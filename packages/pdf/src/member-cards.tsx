import { Document, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import type { LetterheadData } from "./letterhead";
import { pdfColors, pdfFonts } from "./theme";

export type MemberCardsPdfData = {
  org: Pick<LetterheadData, "orgName" | "phone">;
  cards: {
    name: string;
    /** "CCC-0214" */
    number: string;
    /** The QR code as one path in a square of `size` units. */
    qr: { size: number; path: string };
  }[];
};

const mm = (value: number) => (value * 72) / 25.4;
// The size of a bank card (ISO/IEC 7810 ID-1): ten on an A4 page.
const WIDTH = mm(85.6);
const HEIGHT = mm(53.98);
const PER_PAGE = 10;
const bold = { fontFamily: pdfFonts.bold } as const;

function Card({
  org,
  card,
}: Pick<MemberCardsPdfData, "org"> & { card: MemberCardsPdfData["cards"][number] }) {
  return (
    <View
      style={{
        width: WIDTH,
        height: HEIGHT,
        borderWidth: 0.5,
        borderColor: pdfColors.border,
        backgroundColor: "#FFFFFF",
      }}
      wrap={false}
    >
      <View
        style={{
          height: 26,
          justifyContent: "center",
          paddingHorizontal: 11,
          backgroundColor: pdfColors.primaryDark,
          borderBottomWidth: 2,
          borderBottomColor: pdfColors.accent,
        }}
      >
        <Text style={[bold, { fontSize: org.orgName.length > 38 ? 8 : 10, color: "#FFFFFF" }]}>
          {org.orgName}
        </Text>
      </View>
      <View style={{ flex: 1, flexDirection: "row", gap: 11, padding: 11 }}>
        <View style={{ flex: 1, justifyContent: "space-between" }}>
          <View>
            <Text style={[bold, { fontSize: card.name.length > 20 ? 11 : 14, lineHeight: 1.2 }]}>
              {card.name}
            </Text>
            <Text style={[bold, { fontSize: 9, color: pdfColors.primary, marginTop: 3 }]}>
              {card.number}
            </Text>
          </View>
          <Text style={{ fontSize: 6.5, color: pdfColors.muted, lineHeight: 1.35 }}>
            {[
              "Show this card at the door.",
              org.phone ? `Found it? Please call ${org.phone}` : null,
            ]
              .filter(Boolean)
              .join("\n")}
          </Text>
        </View>
        <Svg viewBox={`0 0 ${card.qr.size} ${card.qr.size}`} style={{ width: 96, height: 96 }}>
          <Path d={card.qr.path} fill={pdfColors.ink} />
        </Svg>
      </View>
    </View>
  );
}

/** Member cards at their real size, ten to an A4 page, to cut out. */
export function MemberCardsDocument({ data }: { data: MemberCardsPdfData }) {
  const pages = Array.from({ length: Math.ceil(data.cards.length / PER_PAGE) }, (_, i) =>
    data.cards.slice(i * PER_PAGE, (i + 1) * PER_PAGE),
  );
  return (
    <Document title="Member cards" author={data.org.orgName}>
      {pages.map((cards, i) => (
        <Page
          key={i}
          size="A4"
          style={{ fontFamily: pdfFonts.body, color: pdfColors.ink, paddingTop: 14 }}
        >
          <Text style={{ fontSize: 8, color: pdfColors.muted, textAlign: "center" }}>
            Print at 100% on thick paper and cut along the lines.
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              width: WIDTH * 2,
              marginTop: 8,
              alignSelf: "center",
            }}
          >
            {cards.map((card) => (
              <Card key={card.number} org={data.org} card={card} />
            ))}
          </View>
        </Page>
      ))}
    </Document>
  );
}
