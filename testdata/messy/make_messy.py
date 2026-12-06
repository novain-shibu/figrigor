# Makes deliberately messy .xlsx files that copy common lab-spreadsheet habits, with the answer a careful person
# would expect. Python standard library only (the .xlsx format is zipped XML, ECMA-376). All numbers are made up.
import json, os, zipfile
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

def col(j):
    s = ""; j += 1
    while j: j, r = divmod(j - 1, 26); s = chr(65 + r) + s
    return s

def write(path, grid, merges=(), dates=(), formulas=None, errors=(), start=(0, 0), hidden_rows=(), hidden_cols=()):
    """grid: list of rows; cells are None, str, int/float. dates: set of (r, c) holding Excel serials with a date style.
    formulas: {(r, c): formula} (the grid value is the cached result). errors: {(r, c): '#DIV/0!'} written as error cells."""
    formulas = formulas or {}; errors = dict(errors) if isinstance(errors, dict) else {}
    strings, idx = [], {}
    def sidx(s):
        if s not in idx: idx[s] = len(strings); strings.append(s)
        return idx[s]
    r0, c0 = start; rows_xml = []
    for i, row in enumerate(grid):
        cells = []
        for j, v in enumerate(row):
            ref = f"{col(j + c0)}{i + r0 + 1}"; f = formulas.get((i, j))
            fx = f"<f>{escape(f)}</f>" if f else ""
            if (i, j) in errors: cells.append(f'<c r="{ref}" t="e">{fx}<v>{escape(errors[(i, j)])}</v></c>'); continue
            if v is None:
                if f: cells.append(f'<c r="{ref}">{fx}</c>')  # formula saved without its result
                continue
            if isinstance(v, str): cells.append(f'<c r="{ref}" t="s">{fx}<v>{sidx(v)}</v></c>')
            else: cells.append(f'<c r="{ref}"{" s=\"1\"" if (i, j) in dates else ""}>{fx}<v>{repr(float(v)) if isinstance(v, float) else v}</v></c>')
        if cells: rows_xml.append(f'<row r="{i + r0 + 1}"{" hidden=\"1\"" if i in hidden_rows else ""}>{"".join(cells)}</row>')
    cols_xml = "<cols>" + "".join(f'<col min="{j + c0 + 1}" max="{j + c0 + 1}" width="0" hidden="1"/>' for j in hidden_cols) + "</cols>" if hidden_cols else ""
    mx = f'<mergeCells count="{len(merges)}">' + "".join(f'<mergeCell ref="{m}"/>' for m in merges) + "</mergeCells>" if merges else ""
    parts = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<?xml version="1.0" encoding="UTF-8"?><workbook {NS}><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        # style 1 = built-in number format 14 (a short date), as Excel writes for dates
        "xl/styles.xml": f'<?xml version="1.0" encoding="UTF-8"?><styleSheet {NS}><fonts count="1"><font><sz val="11"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>',
        "xl/sharedStrings.xml": f'<?xml version="1.0" encoding="UTF-8"?><sst {NS} count="{len(strings)}" uniqueCount="{len(strings)}">' + "".join(f'<si><t xml:space="preserve">{escape(s)}</t></si>' for s in strings) + "</sst>",
        "xl/worksheets/sheet1.xml": f'<?xml version="1.0" encoding="UTF-8"?><worksheet {NS}>{cols_xml}<sheetData>{"".join(rows_xml)}</sheetData>{mx}</worksheet>',
    }
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, t in parts.items(): z.writestr(n, t)

C = [4.1, 3.8, 4.5, 4.0, 3.6, 4.3]; D = [5.9, 6.4, 5.5, 6.1, 6.8, 5.7]
cases = []
def case(name, habit, grid, expect, **kw):
    fn = f"m{len(cases):02d}.xlsx"; write(os.path.join(HERE, fn), grid, **kw)
    cases.append({"file": fn, "name": name, "habit": habit, **expect})
both = {"groups": {"Control": C, "Drug": D}}
body = [[c, d] for c, d in zip(C, D)]

case("Title row and a blank row above the table", "people label the sheet",
     [["Experiment 3 - glucose, 03 Dec"], [None], ["Control", "Drug"], *body], {**both, "note": "title"})
case("Blank spacer rows inside the data", "grouping rows by plate or day",
     [["Control", "Drug"], *body[:3], [None, None], *body[3:]], both)
case("Merged group header over replicate columns, with a second header row", "replicates under one merged title",
     [["Control", None, None, "Drug", None, None], ["Rep 1", "Rep 2", "Rep 3", "Rep 1", "Rep 2", "Rep 3"], C[:3] + D[:3], C[3:] + D[3:]],
     {"groups": {"Control": [C[0], C[1], C[2], C[3], C[4], C[5]], "Drug": [D[0], D[1], D[2], D[3], D[4], D[5]]}, "note": "header"},
     merges=["A1:C1", "D1:F1"])
case("Units row under the names", "units written once below the header",
     [["Control", "Drug"], ["(mmol/L)", "(mmol/L)"], *body], {**both, "note": "unit"})
case("ND, <LOD and BLQ for values below detection", "assay reports non-detects as text",
     [["Control", "Drug"], [4.1, "ND"], [3.8, 6.4], ["<LOD", 5.5], [4.0, "BLQ"], [3.6, 6.8], [4.3, "n.d."]],
     {"groups": {"Control": [4.1, 3.8, 4.0, 3.6, 4.3], "Drug": [6.4, 5.5, 6.8]}, "warn": "detection"})
case("Units typed inside every cell", "\"5.9 µM\" instead of a number",
     [["Control", "Drug"], *[[f"{c} µM", f"{d} µM"] for c, d in zip(C, D)]], {**both, "note": "µM"})
case("Mean, SD and n rows under the data (formulas)", "summary rows at the bottom of the table",
     [[None, "Control", "Drug"], *[[None, c, d] for c, d in zip(C, D)], ["Mean", 4.05, 6.066666666666666], ["SD", 0.327109, 0.476095], ["n", 6, 6]],
     {**both, "note": "summary"}, formulas={(7, 1): "AVERAGE(B2:B7)", (7, 2): "AVERAGE(C2:C7)", (8, 1): "STDEV(B2:B7)", (8, 2): "STDEV(C2:C7)", (9, 1): "COUNT(B2:B7)", (9, 2): "COUNT(C2:C7)"})
case("A comments column next to the data", "notes typed beside the numbers",
     [["Control", "Drug", "Comments"], [4.1, 5.9, "plate 1"], [3.8, 6.4, None], [4.5, 5.5, "bubble in well?"], [4.0, 6.1, None], [3.6, 6.8, None], [4.3, 5.7, "re-read"]],
     {**both, "note": "Comments"})
case("Animal ID numbers in the first column", "first column numbers each animal",
     [["Mouse ID", "Control", "Drug"], *[[i + 1, c, d] for i, (c, d) in enumerate(zip(C, D))]], {**both, "note": "label"})
case("Formula errors in some cells", "#DIV/0! and #N/A from formulas",
     [["Control", "Drug"], [4.1, 5.9], [3.8, None], [4.5, 5.5], [None, 6.1], [3.6, 6.8], [4.3, 5.7]],
     {"groups": {"Control": [4.1, 3.8, 4.5, 3.6, 4.3], "Drug": [5.9, 5.5, 6.1, 6.8, 5.7]}}, errors={(2, 1): "#DIV/0!", (4, 0): "#N/A"})
case("Decimal commas typed as text", "European keyboard, cells stored as text",
     [["Control", "Drug"], *[[str(c).replace(".", ","), str(d).replace(".", ",")] for c, d in zip(C, D)]], both)
case("A date column", "the day each sample was measured",
     [["Date", "Control", "Drug"], *[[46000 + i, c, d] for i, (c, d) in enumerate(zip(C, D))]], {**both, "note": "date"},
     dates={(i + 1, 0) for i in range(6)})
case("Scientific notation written by hand", "1.2x10^-5 and 1.2×10⁻⁵",
     [["Control", "Drug"], ["4.1x10^-5", "5.9×10⁻⁵"], ["3.8E-05", "6.4e-5"], ["4.5x10-5", "5.5 × 10^-5"]],
     {"groups": {"Control": [4.1e-5, 3.8e-5, 4.5e-5], "Drug": [5.9e-5, 6.4e-5, 5.5e-5]}})
case("Mean ± SD typed instead of the raw values", "summary pasted from a paper",
     [["Control", "Drug"], ["4.05 ± 0.33", "6.07 ± 0.48"]], {"error": "±"})
case("Spaces, non-breaking spaces and numbers stored as text", "copied from a web page or PDF",
     [["  Control ", "Drug "], *[[f" {c} ", f"{d} "] for c, d in zip(C, D)]], both)
case("Two columns with the same name", "two control groups both called Control",
     [["Control", "Control", "Drug"], *[[c, c + 0.2, d] for c, d in zip(C, D)]],
     {"groups": {"Control": C, "Control (2)": [round(c + 0.2, 10) for c in C], "Drug": D}, "note": "same name"})
case("Long format: one column of group names, one of values", "how R and databases store data",
     [["Treatment", "Glucose"], *[["Control", c] for c in C], *[["Drug", d] for d in D]], {**both, "note": "long"})
case("Table starting at C5, with a note far below", "data placed somewhere in the sheet",
     [["Control", "Drug"], *body, [None, None], [None, None], ["Measured on reader 2", None]], {**both, "note": "Measured"}, start=(4, 2))
case("Guard: a clean table with sample names, negative numbers and thousands separators", "nothing should change",
     [["Sample", "Control", "Drug"], ["A1", -1.5, "1,234.5"], ["A2", -2.25, "1,180.0"], ["A3", -0.75, "1,302.25"], ["A4", "-1.0", "1,250"]],
     {"groups": {"Control": [-1.5, -2.25, -0.75, -1.0], "Drug": [1234.5, 1180.0, 1302.25, 1250.0]}, "quiet": ["skipped", "left out", "removed", "turned into"]})
case("Guard: percentages and a group named like a statistic", "nothing should change",
     [["Mean dose", "SD rats", "Total"], ["45%", "50%", "61%"], ["40%", "52%", "66%"], ["47%", "49%", "58%"], ["42%", "55%", "63%"]],
     {"groups": {"Mean dose": [45, 40, 47, 42], "SD rats": [50, 52, 49, 55], "Total": [61, 66, 58, 63]}, "quiet": ["skipped", "left out", "removed", "turned into", "Summary"]})
cases.append({"text": "\n".join(["Exp 4", "WT,KO", "(ng/mL),(ng/mL)", "1.2,ND", "1.4,2.2", "1.1,2.5", "Mean,1.23,2.35"]), "name": "Pasted CSV with a title, units line, ND and a Mean row",
              "habit": "copied from a text file", "groups": {"WT": [1.2, 1.4, 1.1], "KO": [2.2, 2.5]}, "note": "title", "warn": "detection"})
# ---- other tabs: the messy file must give the same numbers as a clean copy of the same data ----
def tsv(rows): return "\n".join("\t".join("" if v is None else (repr(v) if isinstance(v, float) else str(v)) for v in r) for r in rows)
def tabcase(tab, name, habit, messy, clean, expect, **kw):
    fn = f"t{sum(1 for c in cases if c.get('tab')):02d}_{tab}.xlsx"; write(os.path.join(HERE, fn), messy, **kw)
    cases.append({"file": fn, "tab": tab, "name": name, "habit": habit, "clean": tsv(clean), **expect})

nm = [1, 3, 10, 30, 100, 300, 1000, 3000, 10000]
resp = lambda d, k: round(5 + 95 / (1 + (d / 50) ** 1.0) + [1.2, -0.8, 0.5][k] * (1 + d % 7) / 4, 2)
unit = lambda d: f"{d} nM" if d < 1000 else f"{d // 1000} µM"
messy = [["IC50 run 2 (made-up numbers)"], ["Dose", "Rep 1", "Rep 2", "Rep 3"], ["Vehicle", 101.0, 99.5, 100.2]] + \
        [[unit(d)] + [("<LOD" if (d == 10000 and k == 2) else resp(d, k)) for k in range(3)] for d in nm] + [["Mean", 50.0, 50.0, 50.0]]
clean = [["Dose", "Rep 1", "Rep 2", "Rep 3"]] + [[d] + [(None if (d == 10000 and k == 2) else resp(d, k)) for k in range(3)] for d in nm]
tabcase("dose", "Doses written with mixed units, a vehicle row, <LOD and a Mean row", "nM and µM in one column",
        messy, clean, {"note": "converted", "warn": "detection", "also": "Vehicle"})

X = [0, 5, 10, 20, 40, 80]; Y = [0.05, 0.19, 0.36, 0.71, 1.38, 2.62]
tabcase("xy", "Title, units line and a unit in every X cell", "standard curve sheet",
        [["BCA standards, 04 Dec"], ["Protein", "Absorbance"], ["(µg)", "(OD 562)"]] + [[f"{x} µg", y] for x, y in zip(X, Y)] + [["Mean", 25.83, 0.885]],
        [["Protein", "Absorbance"]] + [[x, y] for x, y in zip(X, Y)], {"note": "Title", "warn": "Summary"})

T = [5, 8, 12, 12, 15, 20, 22, 30, 7, 10, 18, 25, 30, 30, 30, 30]; E = [1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0]
G = ["WT"] * 8 + ["KO"] * 8
tabcase("surv", "Events written as dead / alive, days typed after each time, a note line", "survival log kept by hand",
        [["Days", "Status", "Genotype"]] + [[f"{t} d", "dead" if e else "alive", g] for t, e, g in zip(T, E, G)] + [["* mice alive on day 30 were censored", None, None]],
        [["Days", "Status", "Genotype"]] + [[t, e, g] for t, e, g in zip(T, E, G)], {"note": "dead", "also": "only text"})

tabcase("table", "Totals row and column in a count table", "totals typed in for checking",
        [[None, "Responder", "Non-responder", "Total"], ["Drug", 12, 8, 20], ["Placebo", 5, 15, 20], ["Total", 17, 23, 40]],
        [["", "Responder", "Non-responder"], ["Drug", 12, 8], ["Placebo", 5, 15]], {"warn": "Total"})

W1 = [[5.1, 4.8, 5.4], [5.6, 5.0, 5.2]]; W2 = [[6.9, 7.4, 7.1], [7.8, 7.2, 7.5]]
tabcase("two", "Merged headers with a replicate row, and an ND cell", "grouped two-factor sheet",
        [["Sex", "WT", None, None, "KO", None, None], [None, "Rep 1", "Rep 2", "Rep 3", "Rep 1", "Rep 2", "Rep 3"],
         ["Male"] + W1[0] + W2[0], ["Female"] + W1[1] + W2[1][:2] + ["ND"]],
        [["Sex", "WT", "", "", "KO", "", ""], ["Male"] + W1[0] + W2[0], ["Female"] + W1[1] + W2[1][:2] + [None]],
        {"note": "Second header", "warn": "detection"}, merges=["B1:D1", "E1:G1"])

RM = [["M1", "Vehicle", 10.2, 10.8, 11.1], ["M2", "Vehicle", 9.8, 10.1, 10.9], ["M3", "Vehicle", 10.5, 11.0, 11.4], ["M4", "Drug", 10.1, 12.6, 14.8], ["M5", "Drug", 9.9, 12.1, 14.2], ["M6", "Drug", 10.4, 13.0, 15.1]]
tabcase("two", "Repeated measures with a title and per-group Mean rows", "time course sheet",
        [["Body weight, cohort B"], ["ID", "Group", "0 h", "24 h", "48 h"]] + RM[:3] + [["Mean", "Vehicle", 10.17, 10.63, 11.13]] + RM[3:] + [["Mean", "Drug", 10.13, 12.57, 14.7]],
        [["ID", "Group", "0 h", "24 h", "48 h"]] + RM, {"note": "Title", "warn": "Summary"})

tabcase("many", "Units line under the names and Mean / SD rows per group", "cytokine panel export",
        [["Group", "IL-6", "TNF", "IL-10"], [None, "(pg/mL)", "(pg/mL)", "(pg/mL)"],
         ["Control", 12.1, 30.5, 8.2], ["Control", 10.4, 28.1, 9.0], ["Control", 13.0, 33.2, 7.5], ["Control", 11.6, 29.9, 8.8],
         ["Mean", 11.78, 30.43, 8.38], ["Treated", 25.2, 31.0, 12.4], ["Treated", 28.9, 29.4, 13.1], ["Treated", 22.7, 34.1, 11.0], ["Treated", 26.4, 30.2, 12.9], ["SD", 2.6, 2.0, 0.9]],
        [["Group", "IL-6", "TNF", "IL-10"], ["Control", 12.1, 30.5, 8.2], ["Control", 10.4, 28.1, 9.0], ["Control", 13.0, 33.2, 7.5], ["Control", 11.6, 29.9, 8.8],
         ["Treated", 25.2, 31.0, 12.4], ["Treated", 28.9, 29.4, 13.1], ["Treated", 22.7, 34.1, 11.0], ["Treated", 26.4, 30.2, 12.9]],
        {"note": "Units line", "warn": "Summary"})

SP = [(c, e, round(v, 1)) for e, base in [("Exp 1", 10), ("Exp 2", 13), ("Exp 3", 11)] for c, add in [("Control", 0), ("Drug", 4)] for v in [base + add - 1.2, base + add, base + add + 0.9, base + add + 1.6]]
tabcase("super", "Title line and the unit typed after every value", "cell sizes from an imaging export",
        [["Cell area, 3 experiments"], ["Condition", "Experiment", "Area"]] + [[c, e, f"{v} µm"] for c, e, v in SP],
        [["Condition", "Experiment", "Area"]] + [[c, e, v] for c, e, v in SP], {"note": "Unit", "also": "Title"})

tabcase("xy", "Mean ± SD typed instead of the raw values", "summary pasted from a paper",
        [["Dose", "Response"], [1, "4.1 ± 0.3"], [2, "5.0 ± 0.4"], [3, "6.2 ± 0.2"]], [["Dose", "Response"]], {"error": "±"})

# hidden rows / columns and formulas saved without results (2026-12-06, from an outside review)
case("A hidden row holding an excluded sample", "biologists hide excluded samples instead of deleting them",
     [["Control", "Drug"], *body[:3], [9.9, 1.0], *body[3:]],
     {"groups": {"Control": C[:3] + [9.9] + C[3:], "Drug": D[:3] + [1.0] + D[3:]}, "warn": "hidden", "click": "xldrophid", "groups_after": both["groups"]},
     hidden_rows=(4,))
case("A hidden column", "a column hidden to tidy the view",
     [["Control", "Excluded", "Drug"], *[[c, 0.5, d] for c, d in zip(C, D)]],
     {"groups": {"Control": C, "Excluded": [0.5] * 6, "Drug": D}, "warn": "hidden", "click": "xldrophid", "groups_after": both["groups"]},
     hidden_cols=(1,))
case("A formula saved without its result", "files written by scripts or some web apps do not calculate formulas",
     [["Control", "Drug"], *body[:5], [C[5], None]],
     {"groups": {"Control": C, "Drug": D[:5]}, "warn": "without their results"}, formulas={(6, 1): "AVERAGE(B2:B6)"})

json.dump({"_note": "Made-up numbers; each case copies one common lab-spreadsheet habit. 'groups' = what a careful person expects the app to analyse; 'note'/'warn' = a word the app should show; 'quiet' = words it must not show (nothing to clean); 'error' = the app should refuse and say why.",
           "cases": cases}, open(os.path.join(HERE, "messy_cases.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(cases), "cases")
