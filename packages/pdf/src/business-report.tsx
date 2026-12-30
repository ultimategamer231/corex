// A report of Accounting & Finance on paper: profit and loss, balance sheet, lists. The app hands
// over every word and figure already written (apps/finance/lib/report/paper.ts).
import {
  Document,
  type DocumentProps,
  Image,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { loadPaperFonts, PAPER_FAMILIES, type PaperFonts } from "./business-paper";
import { darkEnough } from "./paper-colors";

export type ReportPaper = {
  title: string;
  about: string;
  seller: { name: string; lines: string[] };
  /** The picture itself, as a data address. */
  logo: string | null;
  color: string;
  columns: { label: string; numeric: boolean; /** Share of the width. */ width: number }[];
  rows: { look: "head" | "line" | "sum" | "result"; cells: string[] }[];
  foot: string[][];
  /** Said instead of an empty table. */
  none: string;
  extra: { title: string; rows: { label: string; value: string; strong: boolean }[] } | null;
  note: string | null;
  madeOn: string;
  page: (page: number, pages: number) => string;
};

const INK = "#191b38";
const MUTED = "#555a7c";
const LINE = "#d5d9e8";
const SIDE = 40;

const s = StyleSheet.create({
  // No line height on what stands on every page (see business-paper.tsx).
  page: {
    fontFamily: PAPER_FAMILIES,
    fontSize: 9,
    color: INK,
    paddingTop: 34,
    paddingBottom: 52,
    paddingHorizontal: SIDE,
  },
  strong: { fontWeight: 600 },
  muted: { color: MUTED },
  row: { flexDirection: "row" },
  foot: {
    position: "absolute",
    bottom: 24,
    left: SIDE,
    right: SIDE,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: MUTED,
  },
});

/** So many rows are laid out together, about seven pages. */
const PART = 300;

/** Wide tables lie on their side. */
const lies = (data: ReportPaper) => data.columns.reduce((sum, c) => sum + c.width, 0) > 9.5;

export function ReportPaperDocument({ data }: { data: ReportPaper }) {
  const cell = (i: number) => ({
    flexGrow: data.columns[i]?.width ?? 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingLeft: i === 0 ? 0 : 7,
    textAlign: data.columns[i]?.numeric ? ("right" as const) : ("left" as const),
  });
  const cells = (row: string[], strong: boolean) =>
    row.map((text, i) => (
      <Text key={i} style={[cell(i), strong ? s.strong : {}]}>
        {text}
      </Text>
    ));
  const looks = {
    head: { paddingTop: 11, paddingBottom: 3 },
    line: { paddingVertical: 4, borderBottomWidth: 0.5, borderColor: LINE },
    sum: { paddingVertical: 5, borderTopWidth: 0.8, borderColor: MUTED, marginTop: -0.5 },
    result: {
      paddingVertical: 6,
      marginTop: 5,
      borderTopWidth: 1,
      borderBottomWidth: 2,
      borderColor: INK,
    },
  };
  // Every page lays out all that is still to come, so one long list takes minutes. A new part starts
  // on a page of its own.
  const parts: ReportPaper["rows"][] = [];
  for (let i = 0; i === 0 || i < data.rows.length; i += PART)
    parts.push(data.rows.slice(i, i + PART));
  return (
    <Document title={data.title} author={data.seller.name}>
      {parts.map((part, p) => (
        <Page key={p} size="A4" orientation={lies(data) ? "landscape" : "portrait"} style={s.page}>
          {p === 0 ? (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 20,
                marginBottom: 16,
              }}
            >
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>
                <Text
                  style={[
                    s.strong,
                    {
                      fontSize: 19,
                      lineHeight: 1.15,
                      color: darkEnough(data.color),
                      marginBottom: 4,
                    },
                  ]}
                >
                  {data.title}
                </Text>
                <Text style={s.muted}>{data.about}</Text>
              </View>
              <View style={{ alignItems: "flex-end", maxWidth: "42%" }}>
                {data.logo ? (
                  // The name of the business stands under it.
                  // eslint-disable-next-line jsx-a11y/alt-text
                  <Image
                    style={{ maxWidth: 120, maxHeight: 40, objectFit: "contain", marginBottom: 4 }}
                    src={data.logo}
                  />
                ) : null}
                <Text style={[s.strong, { fontSize: 10.5, textAlign: "right" }]}>
                  {data.seller.name}
                </Text>
                {data.seller.lines.map((line, i) => (
                  <Text key={i} style={[s.muted, { fontSize: 8, textAlign: "right" }]}>
                    {line}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
          {data.rows.length === 0 ? (
            <Text>{data.none}</Text>
          ) : (
            <>
              <View
                style={[s.row, { borderBottomWidth: 1, borderColor: INK, paddingBottom: 5 }]}
                fixed
              >
                {data.columns.map((c, i) => (
                  <Text key={i} style={[cell(i), s.strong, { fontSize: 8, color: MUTED }]}>
                    {c.label}
                  </Text>
                ))}
              </View>
              {part.map((row, r) => (
                <View
                  key={r}
                  style={[s.row, looks[row.look]]}
                  wrap={false}
                  // A heading never stands alone at the end of a page.
                  {...(row.look === "head" ? { minPresenceAhead: 40 } : {})}
                >
                  {cells(row.cells, row.look !== "line")}
                </View>
              ))}
            </>
          )}
          {p === parts.length - 1 ? (
            <>
              {data.rows.length === 0 ? null : (
                <>
                  {data.foot.map((row, r) => (
                    <View key={r} style={[s.row, looks[r === 0 ? "result" : "sum"]]} wrap={false}>
                      {cells(row, true)}
                    </View>
                  ))}
                </>
              )}
              {data.extra ? (
                <View wrap={false} style={{ marginTop: 22, width: "72%" }}>
                  <Text style={[s.strong, { fontSize: 10.5, marginBottom: 5 }]}>
                    {data.extra.title}
                  </Text>
                  {data.extra.rows.map((row, i) => (
                    <View
                      key={i}
                      style={[
                        s.row,
                        {
                          justifyContent: "space-between",
                          paddingVertical: 3.5,
                          borderBottomWidth: 0.5,
                          borderColor: LINE,
                        },
                        row.strong ? s.strong : {},
                      ]}
                    >
                      <Text>{row.label}</Text>
                      <Text>{row.value}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {data.note ? <Text style={[s.muted, { marginTop: 14 }]}>{data.note}</Text> : null}
            </>
          ) : null}
          <View style={s.foot} fixed>
            <Text>{[data.seller.name, data.title, data.madeOn].join("  ·  ")}</Text>
            <Text render={({ pageNumber, totalPages }) => data.page(pageNumber, totalPages)} />
          </View>
        </Page>
      ))}
    </Document>
  );
}

/** Renders a report. `fonts` are files on the server. */
export async function renderBusinessReport(data: ReportPaper, fonts: PaperFonts): Promise<Buffer> {
  await loadPaperFonts(fonts);
  return renderToBuffer(ReportPaperDocument({ data }) as ReactElement<DocumentProps>);
}
