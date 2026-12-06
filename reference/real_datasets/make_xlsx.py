# Same real datasets saved as .xlsx (numbers stored as numbers), to test the open-file path end to end.
import json, os, openpyxl
d = json.load(open("./real_cases.json", encoding="utf-8"))
os.makedirs("./realxlsx", exist_ok=True)
def conv(c):
    try:
        v = float(c); return int(v) if v.is_integer() and "." not in c and "e" not in c.lower() else v
    except ValueError:
        return c if c != "" else None
for i, c in enumerate(d["cases"]):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Data"
    for line in c["text"].split("\n"): ws.append([conv(x) for x in line.split("\t")])
    wb.save(f"./realxlsx/case{i:02d}.xlsx")
print("xlsx", len(d["cases"]))
