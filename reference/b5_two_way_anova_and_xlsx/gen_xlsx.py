# Real .xlsx files written by three independent libraries, with the exact cell contents we expect to read back.
import json, os, math
out = "./xlsx"; os.makedirs(out, exist_ok=True)
expect = {}

def grid_to_text(rows):  # rows: list of lists of python values -> strings the reader should produce
    def cell(v):
        if v is None: return ""
        if isinstance(v, bool): return "TRUE" if v else "FALSE"
        if isinstance(v, (int, float)): return repr(float(v)) if not float(v).is_integer() else str(int(v))
        return str(v).replace("\t", " ").replace("\r\n", " ").replace("\n", " ")
    return [[cell(v) for v in r] for r in rows]

data1 = [["Group", "Control", "Drug A", "Drug B"],
         ["rep1", 1.5, 2.25, 3.125],
         ["rep2", 0.1, -4, 1e-7],
         ["rep3", 123456789.123, None, 6.02e23],
         ["note", "µg/ml ✓ 日本", True, False]]

# 1. openpyxl, two sheets, a gap, a far cell
import openpyxl
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Data one"
for r in data1: ws.append(r)
ws2 = wb.create_sheet("Second")
ws2["A1"] = "x"; ws2["C1"] = "y"; ws2["A3"] = 3; ws2["C3"] = 0.30000000000000004; ws2["AB12"] = "far"
wb.save(f"{out}/openpyxl.xlsx")
sec = [[None] * 28 for _ in range(12)]; sec[0][0] = "x"; sec[0][2] = "y"; sec[2][0] = 3; sec[2][2] = 0.3;  # openpyxl writes 15 significant digits, so 0.30000000000000004 is stored as 0.3
 sec[11][27] = "far"
expect["openpyxl.xlsx"] = {"sheets": ["Data one", "Second"], "data": {"Data one": grid_to_text(data1), "Second": grid_to_text(sec)}}

# 2. hand-built per ECMA-376: inline strings, formula string results, rich text + phonetic runs, booleans, error, stored (uncompressed) part, x: prefixed sheet
import zipfile
X = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
parts = {
 "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
 "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 "xl/workbook.xml": f'<?xml version="1.0"?><workbook {X}><sheets><sheet name="Later" sheetId="2" r:id="rId9"/><sheet name="Results &amp; more" sheetId="1" r:id="rId3"/></sheets></workbook>',
 "xl/_rels/workbook.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="x" Target="worksheets/sheetA.xml"/><Relationship Id="rId9" Type="x" Target="/xl/worksheets/zz.xml"/><Relationship Id="rId4" Type="x" Target="sharedStrings.xml"/></Relationships>',
 "xl/sharedStrings.xml": f'<?xml version="1.0"?><sst {X} count="3" uniqueCount="3"><si><t>Dose</t></si><si><r><t>Res</t></r><r><rPr><b/></rPr><t xml:space="preserve">ponse </t></r><rPh sb="0" eb="1"><t>IGNORED</t></rPh></si><si><t>tab	here</t></si></sst>',
 "xl/worksheets/sheetA.xml": f'<?xml version="1.0"?><worksheet {X}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Double</t></is></c></row><row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>10.5</v></c><c r="C2"><f>B2*2</f><v>21</v></c></row><row r="3"><c><v>2</v></c><c><v>20.25</v></c><c t="str"><f>"x"&amp;"y"</f><v>xy</v></c></row><row r="5"><c r="A5" t="b"><v>1</v></c><c r="B5" t="e"><v>#DIV/0!</v></c><c r="C5" t="s"><v>2</v></c></row></sheetData></worksheet>',
 "xl/worksheets/zz.xml": '<?xml version="1.0"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="2"><x:c r="B2"><x:v>-3.5E-3</x:v></x:c></x:row></x:sheetData></x:worksheet>',
}
with zipfile.ZipFile(f"{out}/handmade.xlsx", "w") as zf:
    for n, t in parts.items():
        zf.writestr(n, t, compress_type=zipfile.ZIP_STORED if n.endswith("zz.xml") else zipfile.ZIP_DEFLATED)
rowsA = [["Dose", "Response ", "Double"], [1, 10.5, 21], [2, 20.25, "xy"], [None, None, None], [True, None, "tab here"]]
expect["handmade.xlsx"] = {"sheets": ["Later", "Results & more"], "data": {"Results & more": grid_to_text(rowsA), "Later": [["", ""], ["", "-0.0035"]]}}
try:
    import xlsxwriter
    wb = xlsxwriter.Workbook(f"{out}/xlsxwriter.xlsx"); ws = wb.add_worksheet("Results")
    rows2 = [["Dose", "Response", "Double"], [1, 10.5, None], [2, 20.25, None], [3, 33, None]]
    for i, r in enumerate(rows2):
        for j, v in enumerate(r):
            if v is not None: ws.write(i, j, v)
    for i in range(1, 4):
        ws.write_formula(i, 2, f"=B{i+1}*2", None, rows2[i][1] * 2); rows2[i][2] = rows2[i][1] * 2
    wb.close()
    expect["xlsxwriter.xlsx"] = {"sheets": ["Results"], "data": {"Results": grid_to_text(rows2)}}
except ImportError:
    print("xlsxwriter not installed here; skipped")

# 3. pandas (openpyxl engine) with index and NaN
import pandas as pd
df = pd.DataFrame({"WT": [1.0, 2.0, float("nan")], "KO": [4.5, 5.5, 6.5]}, index=["a", "b", "c"])
df.to_excel(f"{out}/pandas.xlsx", sheet_name="Sheet1")
rows3 = [[None, "WT", "KO"], ["a", 1.0, 4.5], ["b", 2.0, 5.5], ["c", None, 6.5]]
expect["pandas.xlsx"] = {"sheets": ["Sheet1"], "data": {"Sheet1": grid_to_text(rows3)}}

json.dump(expect, open("./xlsx_expect.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("xlsx files:", sorted(os.listdir(out)))
