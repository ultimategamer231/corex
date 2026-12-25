"""Makes the font files in public/fonts (docs/tools-plan.md, section 2).

Runs on a developer's computer only, when the letters change:
  pip install fonttools brotli uharfbuzz
  npm pack the three packages below, unpack them into one folder, then
  python scripts/make-fonts.py <folder with the packages>

Every file is one weight, without hints and layout tables. The drawing engine places each
letter itself, so the preview and the PDF can never differ. The space between pairs such as
"To" is written into a plain "kern" table that the engine reads. Subsets may not carry
a reserved name (SIL Open Font License), so they are called Corex Sans, Display and Serif.
"""

import io
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._k_e_r_n import KernTable_format_0
from fontTools.varLib import instancer

BASIC = [
    *range(0x20, 0x7F), *range(0xA0, 0x100),
    0x152, 0x153, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E,
    0x2022, 0x2026, 0x2032, 0x2033, 0x20AC, 0x2116, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212,
]  # fmt: skip
# Letters of Liberian and other languages in Latin script, with loose accents.
MORE = [*range(0x100, 0x250), *range(0x250, 0x2B0), 0x2BC, *range(0x300, 0x370), *range(0x1E00, 0x1F00)]
FAMILIES = {
    "sans": ("Corex Sans", "inter/files/inter-{}-wght-normal.woff2", [400, 600, 700], True),
    "display": ("Corex Display", "plus-jakarta-sans/files/plus-jakarta-sans-{}-wght-normal.woff2", [700, 800], False),
    "serif": ("Corex Serif", "source-serif-4/files/source-serif-4-{}-wght-normal.woff2", [400, 700], False),
}  # fmt: skip
VERSION = 1
# Digits of one width, for amounts under each other, stand at this code and the nine after it.
EVEN = 0xE030
PAIRS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;-/'\u2019\u201c\u201d()&"


def pairs(font: TTFont) -> dict[tuple[str, str], int]:
    """How much closer two letters stand than their widths say, as the designer meant it."""
    file = io.BytesIO()
    font.flavor = None
    font.save(file)
    shaper = hb.Font(hb.Face(file.getvalue()))
    names = font.getGlyphOrder()

    def shape(text: str, kern: bool) -> tuple[int, list[str]]:
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(shaper, buffer, {"kern": kern, "liga": False, "calt": False, "clig": False})
        return sum(p.x_advance for p in buffer.glyph_positions), [names[i.codepoint] for i in buffer.glyph_infos]

    smallest = font["head"].unitsPerEm / 100
    found = {}
    for left in PAIRS:
        for right in PAIRS:
            width, glyphs = shape(left + right, True)
            change = width - shape(left + right, False)[0]
            if abs(change) >= smallest and len(glyphs) == 2:
                found[(glyphs[0], glyphs[1])] = change
    return found



def even_digits(font: TTFont) -> None:
    chars = font.getBestCmap()
    even = {}
    for record in font["GSUB"].table.FeatureList.FeatureRecord:
        if record.FeatureTag != "tnum":
            continue
        for index in record.Feature.LookupListIndex:
            for table in font["GSUB"].table.LookupList.Lookup[index].SubTable:
                even.update(getattr(getattr(table, "ExtSubTable", table), "mapping", {}))
    for digit in range(10):
        plain = chars[0x30 + digit]
        for table in font["cmap"].tables:
            if table.format in (4, 12):
                table.cmap[EVEN + digit] = even.get(plain, plain)


def make(source: Path, weight: int, letters: list[int], name: str, out: Path) -> None:
    font = TTFont(source)
    font = instancer.instantiateVariableFont(font, {"wght": weight}, inplace=False)
    kern = {}
    if letters is BASIC:
        kern = pairs(font)
        even_digits(font)
        letters = [*letters, *range(EVEN, EVEN + 10)]
    options = subset.Options(
        hinting=False, layout_features=[], notdef_outline=True, glyph_names=False,
        name_IDs=[], legacy_kern=False, desubroutinize=True,
        drop_tables=["GSUB", "GPOS", "GDEF", "DSIG", "STAT", "HVAR", "MVAR", "avar", "gasp", "kern"],
    )  # fmt: skip
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=letters)
    subsetter.subset(font)
    kept = set(font.getGlyphOrder())
    kern = {pair: value for pair, value in kern.items() if set(pair) <= kept}
    if kern:
        table = KernTable_format_0()
        table.version, table.coverage, table.apple, table.tupleIndex = 0, 1, False, None
        table.kernTable = kern
        font["kern"] = newTable("kern")
        font["kern"].version = 0
        font["kern"].kernTables = [table]
    font["name"].names = []
    for name_id, text in ((1, name), (2, "Regular"), (4, f"{name} {weight}"), (6, f"{name.replace(' ', '')}-{weight}")):
        font["name"].setName(text, name_id, 3, 1, 0x409)
    font.flavor = None
    font.save(out)
    print(out.name, out.stat().st_size, len(font.getGlyphOrder()), len(kern))


def main() -> None:
    source = Path(sys.argv[1])
    target = Path(__file__).parent.parent / "public" / "fonts"
    for key, (name, pattern, weights, more) in FAMILIES.items():
        for weight in weights:
            make(source / pattern.format("latin"), weight, BASIC, name, target / f"{key}-{weight}.v{VERSION}.ttf")
            if more:
                make(source / pattern.format("latin-ext"), weight, MORE, name, target / f"{key}-{weight}-more.v{VERSION}.ttf")


main()
