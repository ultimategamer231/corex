import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import type { LetterheadData } from "./letterhead";
import { pdfColors, pdfFonts } from "./theme";

export type IdCardPdfData = {
  org: Pick<LetterheadData, "orgName" | "logoSrc" | "address" | "phone">;
  /** "July 2027" */
  validUntil: string;
  cards: {
    name: string;
    /** "Grade 11 A" */
    className: string;
    studentNumber: string;
    /** A JPG, about 4 by 5. Without one the card keeps a box to glue a photo in. */
    photo?: Buffer;
    emergency: { name: string | null; phone: string } | null;
  }[];
};

const mm = (value: number) => (value * 72) / 25.4;
// The size of a bank card (ISO/IEC 7810 ID-1). Front and back lie side by side, to fold.
const WIDTH = mm(85.6);
const HEIGHT = mm(53.98);
const PER_PAGE = 5;

const small = { fontSize: 6.5, color: pdfColors.muted } as const;
const bold = { fontFamily: pdfFonts.bold } as const;

function Front({
  org,
  card,
  validUntil,
}: { card: IdCardPdfData["cards"][number] } & Omit<IdCardPdfData, "cards">) {
  return (
    <View style={{ width: WIDTH, height: HEIGHT, backgroundColor: "#FFFFFF" }}>
      <View
        style={{
          height: 32,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 11,
          backgroundColor: pdfColors.primaryDark,
          borderBottomWidth: 2,
          borderBottomColor: pdfColors.accent,
        }}
      >
        {/* react-pdf Image, not an HTML img; the name follows as text. */}
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        {org.logoSrc ? <Image style={{ width: 20, height: 20 }} src={org.logoSrc} /> : null}
        <Text style={[bold, { flex: 1, fontSize: 10, color: "#FFFFFF" }]}>{org.orgName}</Text>
      </View>
      <View style={{ flex: 1, flexDirection: "row", gap: 11, padding: 11 }}>
        {card.photo ? (
          // react-pdf Image, not an HTML img; the name follows as text.
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image
            style={{ width: 66, borderRadius: 5, objectFit: "cover" }}
            src={{ data: card.photo, format: "jpg" }}
          />
        ) : (
          <View
            style={{
              width: 66,
              borderRadius: 5,
              backgroundColor: pdfColors.tint,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 7, color: pdfColors.primaryDark }}>Photo</Text>
          </View>
        )}
        <View style={{ flex: 1, justifyContent: "space-between" }}>
          <View>
            <Text style={[bold, { fontSize: card.name.length > 22 ? 11 : 14 }]}>{card.name}</Text>
            <Text style={[bold, { fontSize: 8.5, color: pdfColors.primary, marginTop: 2 }]}>
              Student, {card.className}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View>
              <Text style={small}>Number</Text>
              <Text style={[bold, { fontSize: 8, marginTop: 1 }]}>{card.studentNumber}</Text>
            </View>
            <View>
              <Text style={small}>Valid until</Text>
              <Text style={[bold, { fontSize: 8, marginTop: 1 }]}>{validUntil}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function Back({
  org,
  card,
}: Pick<IdCardPdfData, "org"> & { card: IdCardPdfData["cards"][number] }) {
  return (
    <View
      style={{
        width: WIDTH,
        height: HEIGHT,
        padding: 13,
        justifyContent: "space-between",
        backgroundColor: pdfColors.primaryDark,
        color: "#FFFFFF",
      }}
    >
      {card.emergency ? (
        <View>
          <Text style={[bold, { fontSize: 9 }]}>In an emergency, call</Text>
          <Text style={[bold, { fontSize: 14, marginTop: 5 }]}>{card.emergency.phone}</Text>
          {card.emergency.name ? (
            <Text style={{ fontSize: 8, marginTop: 3 }}>{card.emergency.name}</Text>
          ) : null}
        </View>
      ) : (
        <View />
      )}
      <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-end" }}>
        <Text style={{ flex: 1, fontSize: 7, lineHeight: 1.4 }}>
          {["Found this card? Please return it to", org.orgName, org.address, org.phone]
            .filter(Boolean)
            .join("\n")}
        </Text>
        <View style={{ width: 76, borderTopWidth: 0.75, borderTopColor: "#FFFFFF", paddingTop: 3 }}>
          <Text style={{ fontSize: 6.5 }}>Principal</Text>
        </View>
      </View>
    </View>
  );
}

/** Student ID cards at their real size, five to an A4 page, to cut out and fold. */
export function IdCardDocument({ data }: { data: IdCardPdfData }) {
  const pages = Array.from({ length: Math.ceil(data.cards.length / PER_PAGE) }, (_, i) =>
    data.cards.slice(i * PER_PAGE, (i + 1) * PER_PAGE),
  );
  return (
    <Document title="Student ID cards" author={data.org.orgName}>
      {pages.map((cards, i) => (
        <Page
          key={i}
          size="A4"
          style={{ fontFamily: pdfFonts.body, color: pdfColors.ink, paddingTop: 14 }}
        >
          <Text style={{ fontSize: 8, color: pdfColors.muted, textAlign: "center" }}>
            Print at 100%. Cut along the outside line and fold in the middle.
          </Text>
          {cards.map((card) => (
            <View
              key={card.studentNumber}
              style={{
                flexDirection: "row",
                alignSelf: "center",
                marginTop: 5,
                borderWidth: 0.5,
                borderStyle: "dashed",
                borderColor: pdfColors.muted,
              }}
              wrap={false}
            >
              <Front org={data.org} validUntil={data.validUntil} card={card} />
              <Back org={data.org} card={card} />
            </View>
          ))}
        </Page>
      ))}
    </Document>
  );
}
