// A report as an Excel file: real numbers and days, the look of the currency, the headings
// kept in sight. Text is written as text, so nothing in a name can run as a formula.
import { zip } from "@corex/core/xlsx";
import { currencyInfo } from "@corex/core/money-any";
import type { Column, Row, Sheet, Value } from "./sheet";

const escape = (text: string) =>
  text
    // Signs a file of this kind may not hold.

    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const columnName = (index: number): string =>
  index < 26
    ? String.fromCharCode(65 + index)
    : columnName(Math.floor(index / 26) - 1) + String.fromCharCode(65 + (index % 26));

/** Days are counted from 30 December 1899. */
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000) + 25_569;

/** 125050 cents as "1250.50": written out, because a floating number is not exact. */
function major(minor: number, decimals: number): string {
  const digits = String(Math.abs(minor)).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const rest = decimals > 0 ? `.${digits.slice(-decimals)}` : "";
  return `${minor < 0 ? "-" : ""}${whole}${rest}`;
}

type Look = Row["look"] | "title" | "about" | "columns" | "columnsRight";

/** Every style is made once, when it is first used. */
class Styles {
  private readonly formats: string[] = [];
  private readonly styles: string[] = [];
  constructor() {
    this.of("line", null);
  }
  of(look: Look, format: string | null): number {
    if (format && !this.formats.includes(format)) this.formats.push(format);
    const number = format ? 164 + this.formats.indexOf(format) : 0;
    const font = { title: 2, about: 3, columns: 1, columnsRight: 1, line: 0 }[look as string] ?? 1;
    const border = { columns: 1, columnsRight: 1, sum: 2, result: 3 }[look as string] ?? 0;
    const align =
      look === "columnsRight"
        ? '<alignment horizontal="right" wrapText="1"/>'
        : look === "columns"
          ? '<alignment wrapText="1"/>'
          : "";
    const xf = `<xf numFmtId="${number}" fontId="${font}" fillId="0" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"${align ? ` applyAlignment="1">${align}</xf>` : "/>"}`;
    if (!this.styles.includes(xf)) this.styles.push(xf);
    return this.styles.indexOf(xf);
  }
  xml(): string {
    const font = (extra: string, size: number, color = "FF191B38") =>
      `<font>${extra}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/></font>`;
    const border = (top: string, bottom: string) =>
      `<border><left/><right/>${top ? `<top style="${top}"><color rgb="FF191B38"/></top>` : "<top/>"}${bottom ? `<bottom style="${bottom}"><color rgb="FF191B38"/></bottom>` : "<bottom/>"}<diagonal/></border>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${this.formats.length}">${this.formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escape(f)}"/>`).join("")}</numFmts><fonts count="4">${font("", 11)}${font("<b/>", 11)}${font("<b/>", 15)}${font("", 11, "FF555A7C")}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="4">${border("", "")}${border("", "thin")}${border("thin", "")}${border("thin", "double")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.styles.length}">${this.styles.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

function moneyFormat(currency: string | undefined, own: string): string {
  const code = currency ?? own;
  const { decimals } = currencyInfo(code);
  const number = `#,##0${decimals > 0 ? `.${"0".repeat(decimals)}` : ""}`;
  return currency && currency !== own
    ? `"${code} "${number};"${code} "-${number}`
    : `${number};-${number}`;
}

const WIDTH: Record<Column["kind"], number> = {
  text: 34,
  money: 17,
  count: 11,
  share: 11,
  day: 13,
};

export function reportExcel(sheet: Sheet, business: string): Buffer {
  const styles = new Styles();
  const text = (ref: string, value: string, look: Look) =>
    `<c r="${ref}" s="${styles.of(look, null)}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  const cell = (ref: string, value: Value | undefined, look: Look): string => {
    const number = (v: string | number, format: string) =>
      `<c r="${ref}" s="${styles.of(look, format)}"><v>${v}</v></c>`;
    if (value === null || value === undefined)
      return look === "line" || look === "head"
        ? ""
        : `<c r="${ref}" s="${styles.of(look, null)}"/>`;
    if (typeof value === "string") return text(ref, value, look);
    if ("minor" in value)
      return number(
        major(value.minor, currencyInfo(value.currency ?? sheet.currency).decimals),
        moneyFormat(value.currency, sheet.currency),
      );
    if ("day" in value) return number(dayNumber(value.day), "d mmm yyyy");
    if ("percent" in value) return number(Math.round(value.percent * 10) / 1000, "0.0%");
    return number(value.count, Number.isInteger(value.count) ? "#,##0" : "#,##0.####");
  };
  const lines: string[] = [];
  const add = (cells: (ref: string, i: number) => string, count: number) => {
    const r = lines.length + 1;
    lines.push(
      `<row r="${r}">${Array.from({ length: count }, (_x, i) => cells(`${columnName(i)}${r}`, i)).join("")}</row>`,
    );
  };
  const row = (r: Row) => add((ref, i) => cell(ref, r.cells[i], r.look), sheet.columns.length);

  add((ref) => text(ref, business, "about"), 1);
  add((ref) => text(ref, sheet.title, "title"), 1);
  add((ref) => text(ref, [sheet.when, sheet.how].join(", "), "about"), 1);
  add(() => "", 0);
  add((ref, i) => {
    const column = sheet.columns[i];
    const right = column && column.kind !== "text" && column.kind !== "day";
    return text(ref, column?.label ?? "", right ? "columnsRight" : "columns");
  }, sheet.columns.length);
  const top = lines.length;
  sheet.rows.forEach(row);
  const last = lines.length;
  if (sheet.rows.length > 0) sheet.foot.forEach(row);
  if (sheet.extra) {
    add(() => "", 0);
    add((ref) => text(ref, sheet.extra?.title ?? "", "head"), 1);
    for (const [label, minor, strong] of sheet.extra.rows)
      row({ look: strong ? "sum" : "line", cells: [label, { minor }] });
  }
  if (sheet.note) {
    add(() => "", 0);
    add((ref) => text(ref, sheet.note ?? "", "about"), 1);
  }

  const end = columnName(sheet.columns.length - 1);
  // A list can be sorted and filtered in Excel as it is.
  const filter = sheet.list && last > top ? `<autoFilter ref="A${top}:${end}${last}"/>` : "";
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 && c.kind === "text" ? 40 : WIDTH[c.kind]}" customWidth="1"/>`).join("")}</cols><sheetData>${lines.join("")}</sheetData>${filter}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.columns.length > 5 ? "landscape" : "portrait"}" fitToHeight="0"/></worksheet>`;

  // A name for the sheet that Excel accepts.
  const name = escape(
    sheet.title
      .replace(/[\\/?*[\]:']/g, " ")
      .trim()
      .slice(0, 31),
  );
  const part = (path: string, type: string) =>
    `<Override PartName="${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  const names = filter
    ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${name}'!$A$${top}:$${end}$${last}</definedName></definedNames>`
    : "";
  const relation = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const start = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    [
      "[Content_Types].xml",
      `${start}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part("/xl/workbook.xml", "sheet.main")}${part("/xl/worksheets/sheet1.xml", "worksheet")}${part("/xl/styles.xml", "styles")}</Types>`,
    ],
    [
      "_rels/.rels",
      `${start}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${start}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${relation}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets>${names}</workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${start}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relation}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", styles.xml()],
    ["xl/worksheets/sheet1.xml", xml],
  ]);
}
