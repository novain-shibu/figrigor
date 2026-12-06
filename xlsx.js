// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Excel .xlsx reader, written from the open Office Open XML standard (ECMA-376). Runs in the browser: the file
// never leaves the computer. An .xlsx file is a zip archive of XML parts; we read the zip directory ourselves and
// inflate each part with the browser's built-in DecompressionStream.
const XLSX = (() => {
  const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  function zipEntries(buf) {
    const b = new Uint8Array(buf); let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("This is not an .xlsx file (no zip directory found). Old .xls files: open in Excel or LibreOffice and save as .xlsx.");
    const count = u16(b, e + 10); let p = u32(b, e + 16); const out = {}, dec = new TextDecoder();
    if (p === 0xffffffff) throw new Error("This file is too large (zip64), please save a smaller copy.");
    for (let k = 0; k < count; k++) {
      if (u32(b, p) !== 0x02014b50) throw new Error("Damaged zip directory.");
      const method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), lho = u32(b, p + 42);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      const start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      out[name] = { method, data: b.subarray(start, start + csize) };
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  async function inflate(entry) {
    if (entry.method === 0) return new TextDecoder().decode(entry.data);
    if (entry.method !== 8) throw new Error("Unsupported compression in this file.");
    // a tiny file can unpack to gigabytes ("zip bomb"): stop past 100 MB per part so the tab cannot freeze
    let ds; try { ds = new DecompressionStream("deflate-raw"); } catch (e) { throw new Error("This browser is too old to open .xlsx files (it needs Chrome or Edge 103+, Firefox 113+ or Safari 16.4+). Update it, or copy the cells in Excel and paste them here."); }
    const rd = new Blob([entry.data]).stream().pipeThrough(ds).getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length;
      if (n > 100e6) { rd.cancel(); throw new Error("This file unpacks to more than 100 MB, far larger than a lab data table; it was not opened. Copy the table you need into a new file."); }
      parts.push(value); }
    return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  }
  const xml = t => new DOMParser().parseFromString(t, "application/xml");
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS("*", tag));
  const kids = (node, tag) => Array.from(node.children).filter(c => c.localName === tag);
  function colIndex(ref) { let n = 0; for (const ch of ref.replace(/[0-9$]/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
  const clean = s => s.replace(/\r\n|\r|\n|\t/g, " ");
  function siText(si) { // text of a shared/inline string, skipping phonetic hints
    const ts = all(si, "t").filter(t => !(t.parentNode && (t.parentNode.localName === "rPh" || (t.parentNode.parentNode && t.parentNode.parentNode.localName === "rPh"))));
    return ts.map(t => t.textContent).join("");
  }
  async function read(buf) {
    const z = zipEntries(buf), part = async n => (z[n] ? inflate(z[n]) : null);
    const wbText = await part("xl/workbook.xml");
    if (!wbText) throw new Error("This zip file is not an Excel workbook.");
    const rels = {}, relText = await part("xl/_rels/workbook.xml.rels");
    if (relText) all(xml(relText), "Relationship").forEach(r => { let t = r.getAttribute("Target"); t = t.startsWith("/") ? t.slice(1) : "xl/" + t; rels[r.getAttribute("Id")] = t.replace(/\/[^/]+\/\.\.\//g, "/"); });
    const ssText = await part("xl/sharedStrings.xml"), shared = ssText ? all(xml(ssText), "si").map(siText) : [];
    // dates: Excel stores a date as a day count with a date number format; read the formats so dates show as dates
    const stText = await part("xl/styles.xml"), isDate = [], fmts = {};
    const date1904 = /date1904="(1|true)"/.test(wbText);
    if (stText) { const st = xml(stText);
      all(st, "numFmt").forEach(f => { fmts[f.getAttribute("numFmtId")] = f.getAttribute("formatCode") || ""; });
      const xfs = all(st, "cellXfs")[0];
      if (xfs) kids(xfs, "xf").forEach((x, k) => { const id = +(x.getAttribute("numFmtId") || 0), code = (fmts[id] || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
        isDate[k] = (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || (id >= 164 && /[dy]/i.test(code)); }); }
    const toDate = x => { const ms = Math.round((x + (date1904 ? 1462 : 0)) * 864e5) + Date.UTC(1899, 11, 30), d = new Date(ms).toISOString();
      return x % 1 ? d.slice(0, 16).replace("T", " ") : d.slice(0, 10); };
    const sheets = [];
    for (const [i, sh] of all(xml(wbText), "sheet").entries()) {
      const rid = sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || sh.getAttribute("r:id");
      const path = rels[rid] || `xl/worksheets/sheet${i + 1}.xml`, txt = await part(path);
      if (txt == null) continue;
      const rows = [], notes = { errors: 0, noValue: 0 }, hiddenRows = new Set(), hiddenCols = new Set(), doc = xml(txt); let width = 0, rowNo = -1;
      // hidden or filtered-out rows and columns: read (as Excel's own formulas do), but reported so the user can choose
      for (const col of all(doc, "col")) if (/^(1|true)$/.test(col.getAttribute("hidden") || "")) for (let k = +col.getAttribute("min"); k <= +col.getAttribute("max") && k <= 16384; k++) hiddenCols.add(k - 1);
      for (const row of all(doc, "row")) {
        rowNo = row.getAttribute("r") ? +row.getAttribute("r") - 1 : rowNo + 1;
        if (/^(1|true)$/.test(row.getAttribute("hidden") || "")) hiddenRows.add(rowNo);
        const cells = []; let colNo = -1;
        for (const c of kids(row, "c")) {
          colNo = c.getAttribute("r") ? colIndex(c.getAttribute("r")) : colNo + 1;
          const t = c.getAttribute("t") || "n", v = kids(c, "v")[0], vt = v ? v.textContent : "";
          if (!v && kids(c, "f").length) notes.noValue++; // a formula saved without its result (some programs do not compute formulas)
          let s = "";
          if (t === "s") s = shared[+vt] ?? "";
          else if (t === "inlineStr") { const is = kids(c, "is")[0]; s = is ? siText(is) : ""; }
          else if (t === "b") s = vt === "1" ? "TRUE" : vt === "0" ? "FALSE" : "";
          else if (t === "e") { notes.errors++; s = ""; }
          else if (t === "str") s = vt;
          else if (vt !== "") { const x = Number(vt); s = Number.isFinite(x) ? (isDate[+(c.getAttribute("s") || 0)] && x >= 1 ? toDate(x) : String(x)) : vt; }
          s = clean(s);
          if (s !== "") { cells[colNo] = s; width = Math.max(width, colNo + 1); }
        }
        if (cells.length) rows[rowNo] = cells;
      }
      const grid = [];
      for (let r = 0; r < rows.length; r++) { const src = rows[r] || []; grid.push(Array.from({ length: width }, (_, k) => src[k] ?? "")); }
      const used = (set, isRow) => [...set].filter(k => isRow ? (grid[k] || []).some(x => x !== "") : grid.some(r => (r[k] ?? "") !== "")).sort((a, b) => a - b);
      sheets.push({ name: sh.getAttribute("name"), rows: grid, errors: notes.errors, noValue: notes.noValue, hiddenRows: used(hiddenRows, true), hiddenCols: used(hiddenCols, false) });
    }
    if (!sheets.length) throw new Error("No sheets found in this workbook.");
    return { sheets };
  }
  const toTSV = rows => rows.map(r => r.join("\t")).join("\n");
  return { read, toTSV, colIndex };
})();
