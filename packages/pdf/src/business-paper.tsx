// The documents of Accounting & Finance: invoice, quote, credit note, receipt and statement.
// The app hands over every word and figure already written (apps/finance/lib/paper.ts); the same
// page on the screen is apps/finance/components/selling/paper-sheet.tsx.
import {
  Document,
  type DocumentProps,
  Font,
  Image,
  Page,
  Path,
  renderToBuffer,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { darkEnough, inkOn } from "./paper-colors";

export type PaperTable = {
  title?: string;
  columns: { label: string; numeric?: boolean; /** Share of the width. */ width: number }[];
  rows: { cells: string[]; /** Smaller, under the first cell. */ note?: string | null }[];
  foot?: string[];
};

export type BusinessPaper = {
  size: "A4" | "A5";
  /** What it is called: "Invoice". */
  title: string;
  number: string | null;
  /** "Cancelled", "Paid": beside the number, with the reason. */
  stamp: { text: string; wrong: boolean; reason?: string | null } | null;
  layout: "classic" | "band" | "plain";
  color: string;
  /** The picture itself, as a data address. */
  logo: string | null;
  seller: { name: string; lines: string[] };
  buyer: { label: string; name: string; lines: string[] };
  facts: [label: string, value: string][];
  tables: PaperTable[];
  totals: { label: string; value: string; strong?: boolean }[];
  /** The one figure that counts. */
  box: { label: string; value: string } | null;
  pay: { title: string; ways: { title: string; lines: string[] }[]; reference: string } | null;
  /** The number and code of a tax office. */
  mark: { title: string; lines: string[]; code: { size: number; path: string } | null } | null;
  words: string[];
  /** At the bottom of every page. */
  foot: string;
  page: (page: number, pages: number) => string;
};

const INK = "#191b38";
const MUTED = "#555a7c";
const LINE = "#d5d9e8";
/** The second one draws the letters the first one does not have. */
const FAMILIES = ["Paper", "Paper more"];
export const PAPER_FAMILIES = FAMILIES;

const s = StyleSheet.create({
  // No line height here: the renderer applies it twice to what stands on every page, and then
  // the footer and the table headings are gone.
  page: { fontFamily: FAMILIES, fontSize: 9.5, color: INK, paddingBottom: 56 },
  strong: { fontWeight: 600 },
  muted: { color: MUTED },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 24 },
  logo: { maxWidth: 150, maxHeight: 54, objectFit: "contain", objectPosition: "left" },
  title: { fontWeight: 600, fontSize: 24, lineHeight: 1.1 },
  label: { fontSize: 8.5, color: MUTED },
  head: { flexDirection: "row", borderBottomWidth: 1, borderColor: INK, paddingBottom: 5 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: LINE, paddingVertical: 6.5 },
  foot: {
    position: "absolute",
    bottom: 26,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: MUTED,
  },
});

function Heading({ data, on }: { data: BusinessPaper; on?: string }) {
  const color = on ?? (data.layout === "plain" ? INK : darkEnough(data.color));
  return (
    <View
      style={{ alignItems: data.layout === "plain" ? "flex-start" : "flex-end", flexShrink: 0 }}
    >
      <Text style={[s.title, { color }, data.size === "A5" ? { fontSize: 19 } : {}]}>
        {data.title}
      </Text>
      {data.number ? (
        <Text style={[s.strong, { fontSize: 11, marginTop: 5 }, on ? { color: on } : {}]}>
          {data.number}
        </Text>
      ) : null}
    </View>
  );
}

function Seller({ data, on }: { data: BusinessPaper; on?: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center", flexShrink: 1 }}>
      {data.logo ? (
        <View style={on ? { backgroundColor: "#ffffff", padding: 5, borderRadius: 4 } : {}}>
          {/* A picture in a PDF has no alternative text; the name stands beside it. */}
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image style={s.logo} src={data.logo} />
        </View>
      ) : null}
      <View style={{ flexShrink: 1 }}>
        <Text style={[s.strong, { fontSize: 13, lineHeight: 1.25 }, on ? { color: on } : {}]}>
          {data.seller.name}
        </Text>
        {data.seller.lines.map((line, i) => (
          <Text key={i} style={{ fontSize: 8.5, color: on ?? MUTED }}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Top({ data, side }: { data: BusinessPaper; side: number }) {
  if (data.layout === "band") {
    const on = inkOn(data.color);
    return (
      <View
        style={[
          s.between,
          {
            backgroundColor: data.color,
            paddingHorizontal: side,
            paddingTop: 30,
            paddingBottom: 22,
            marginBottom: 24,
            alignItems: "center",
          },
        ]}
      >
        <Seller data={data} on={on} />
        <Heading data={data} on={on} />
      </View>
    );
  }
  if (data.layout === "plain")
    return (
      <View style={{ paddingHorizontal: side, paddingTop: 36 }}>
        <Seller data={data} />
        <View style={{ borderTopWidth: 1, borderColor: INK, marginTop: 14, marginBottom: 14 }} />
        <Heading data={data} />
        <View style={{ height: 14 }} />
      </View>
    );
  return (
    <View
      style={[
        s.between,
        { paddingHorizontal: side, paddingTop: 38, marginBottom: 26, alignItems: "flex-start" },
      ]}
    >
      <Seller data={data} />
      <Heading data={data} />
    </View>
  );
}

function Table({ table }: { table: PaperTable }) {
  const cell = (i: number) => ({
    flexGrow: table.columns[i]?.width ?? 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingLeft: i === 0 ? 0 : 8,
    textAlign: table.columns[i]?.numeric ? ("right" as const) : ("left" as const),
  });
  return (
    <View style={{ marginTop: 20 }}>
      {table.title ? (
        <Text style={[s.strong, { marginBottom: 8, fontSize: 11 }]}>{table.title}</Text>
      ) : null}
      <View style={s.head} fixed>
        {table.columns.map((c, i) => (
          <Text key={i} style={[cell(i), s.strong, { fontSize: 8.5, color: MUTED }]}>
            {c.label}
          </Text>
        ))}
      </View>
      {table.rows.map((row, r) => (
        <View key={r} style={s.row} wrap={false}>
          {row.cells.map((text, i) => (
            <View key={i} style={cell(i)}>
              <Text>{text}</Text>
              {i === 0 && row.note ? (
                <Text style={{ fontSize: 8.5, color: MUTED }}>{row.note}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ))}
      {table.foot ? (
        <View
          style={[
            s.row,
            { borderBottomWidth: 0, borderTopWidth: 1, borderColor: INK, marginTop: -0.5 },
          ]}
        >
          {table.foot.map((text, i) => (
            <Text key={i} style={[cell(i), s.strong]}>
              {text}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function BusinessPaperDocument({ data }: { data: BusinessPaper }) {
  const side = data.size === "A5" ? 30 : 44;
  const plain = data.layout === "plain";
  const name = [data.title, data.number].filter(Boolean).join(" ");
  return (
    <Document title={name} author={data.seller.name}>
      <Page size={data.size} style={s.page}>
        <Top data={data} side={side} />
        <View style={{ paddingHorizontal: side }}>
          {data.stamp ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: data.stamp.wrong ? "#7d1136" : INK,
                borderRadius: 3,
                paddingVertical: 5,
                paddingHorizontal: 9,
                marginBottom: 14,
                alignSelf: "flex-start",
              }}
            >
              <Text style={[s.strong, { color: data.stamp.wrong ? "#7d1136" : INK }]}>
                {[data.stamp.text, data.stamp.reason].filter(Boolean).join(": ")}
              </Text>
            </View>
          ) : null}
          <View style={s.between}>
            <View style={{ flexShrink: 1, flexGrow: 1, flexBasis: 0 }}>
              <Text style={s.label}>{data.buyer.label}</Text>
              <Text style={[s.strong, { fontSize: 11 }]}>{data.buyer.name}</Text>
              {data.buyer.lines.map((line, i) => (
                <Text key={i} style={s.muted}>
                  {line}
                </Text>
              ))}
            </View>
            <View style={{ flexShrink: 1, flexGrow: 1, flexBasis: 0, gap: 3 }}>
              {data.facts.map(([label, value]) => (
                <View key={label} style={s.between}>
                  <Text style={s.muted}>{label}</Text>
                  <Text style={{ flexShrink: 1, textAlign: "right" }}>{value}</Text>
                </View>
              ))}
            </View>
          </View>
          {data.tables.map((table, i) => (
            <Table key={i} table={table} />
          ))}
          <View wrap={false} style={{ marginTop: 10, alignItems: "flex-end" }}>
            <View style={{ width: data.size === "A5" ? "68%" : "50%", gap: 4 }}>
              {data.totals.map((line, i) => (
                <View key={i} style={[s.between, line.strong ? s.strong : {}]}>
                  <Text style={line.strong ? {} : s.muted}>{line.label}</Text>
                  <Text>{line.value}</Text>
                </View>
              ))}
              {data.box ? (
                <View
                  style={[
                    s.between,
                    {
                      marginTop: 6,
                      alignItems: "center",
                      paddingVertical: 9,
                      paddingHorizontal: 12,
                      borderRadius: 4,
                    },
                    plain
                      ? { borderWidth: 1.2, borderColor: INK }
                      : { backgroundColor: data.color, color: inkOn(data.color) },
                  ]}
                >
                  <Text style={s.strong}>{data.box.label}</Text>
                  <Text style={[s.strong, { fontSize: 15, lineHeight: 1.2 }]}>
                    {data.box.value}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {data.pay ? (
            <View
              wrap={false}
              style={{
                marginTop: 24,
                paddingTop: 14,
                borderTopWidth: 1,
                borderStyle: "dashed",
                borderColor: MUTED,
              }}
            >
              <Text style={[s.strong, { fontSize: 11 }]}>{data.pay.title}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
                {data.pay.ways.map((way, i) => (
                  <View key={i} style={{ width: "33.3%", paddingRight: 14, paddingBottom: 6 }}>
                    <Text style={s.strong}>{way.title}</Text>
                    {way.lines.map((line, n) => (
                      <Text key={n} style={s.muted}>
                        {line}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
              <Text style={{ marginTop: 2 }}>{data.pay.reference}</Text>
            </View>
          ) : null}
          {data.mark ? (
            <View
              wrap={false}
              style={{ marginTop: 18, flexDirection: "row", gap: 12, alignItems: "center" }}
            >
              {data.mark.code ? (
                <Svg
                  viewBox={`0 0 ${data.mark.code.size} ${data.mark.code.size}`}
                  style={{ width: 62, height: 62 }}
                >
                  <Path d={data.mark.code.path} fill="#000000" />
                </Svg>
              ) : null}
              <View>
                <Text style={s.strong}>{data.mark.title}</Text>
                {data.mark.lines.map((line, i) => (
                  <Text key={i} style={s.muted}>
                    {line}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
          {data.words.length > 0 ? (
            <View style={{ marginTop: 18, gap: 5 }}>
              {data.words.map((text, i) => (
                <Text key={i} style={i === 0 ? {} : s.muted}>
                  {text}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
        <View style={[s.foot, { left: side, right: side }]} fixed>
          <Text>{data.foot}</Text>
          <Text render={({ pageNumber, totalPages }) => data.page(pageNumber, totalPages)} />
        </View>
      </Page>
    </Document>
  );
}

/** The files of both fonts, regular and semibold. */
export type PaperFonts = { regular: string; strong: string }[];
type LoadedFont = {
  characterSet: number[];
  glyphForCodePoint: (codePoint: number) => unknown;
};
let ready: Promise<void> | null = null;

async function loadFonts(files: PaperFonts) {
  // Whole words only. Setting it here reaches no other product: each app has its own server.
  Font.registerHyphenationCallback((word) => [word]);
  for (const [i, { regular, strong }] of files.entries()) {
    const fontFamily = FAMILIES[i] ?? "";
    const fonts = [
      { src: regular, fontWeight: 400 },
      { src: strong, fontWeight: 600 },
    ];
    Font.register({ family: fontFamily, fonts });
    for (const { fontWeight } of fonts) {
      await Font.load({ fontFamily, fontWeight });
      // The font remembers each letter from its first use. An "Ọ" is drawn with an "O", and a
      // font that meets the "O" that way first leaves it out of every later document. So it
      // learns all its letters here, before the first page.
      const font = Font.getFont({ fontFamily, fontWeight })?.data as unknown as
        LoadedFont | undefined;
      for (const letter of font?.characterSet ?? []) font?.glyphForCodePoint(letter);
    }
  }
}

/** Before the first document or report; once is enough. */
export async function loadPaperFonts(fonts: PaperFonts): Promise<void> {
  ready ??= loadFonts(fonts).catch((error: unknown) => {
    // Tried again with the next document.
    ready = null;
    throw error;
  });
  await ready;
}

/** Renders a document of Accounting & Finance. `fonts` are files on the server. */
export async function renderBusinessPaper(data: BusinessPaper, fonts: PaperFonts): Promise<Buffer> {
  await loadPaperFonts(fonts);
  return renderToBuffer(BusinessPaperDocument({ data }) as ReactElement<DocumentProps>);
}
