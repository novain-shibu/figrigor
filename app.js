// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// UI for figrigor, the free lab graphs and statistics app. Everything runs locally; nothing is sent anywhere.
const $ = id => document.getElementById(id);
const EXAMPLE = "Control\tDrug A\tDrug B\n4.1\t5.9\t7.2\n3.8\t6.4\t6.8\n4.5\t5.5\t7.9\n4.0\t6.1\t7.4\n3.6\t6.8\t8.1\n4.3\t5.7\t";

// ---------- smart paste: Excel, Sheets, CSV (comma/semicolon), other programs' copied tables ----------
const MISSING = /^(|na|n\/a|nan|null|-|—|–|\.|#n\/a|#div\/0!|#value!|#ref!|#num!|#name\?|#null!)$/i;
function toNumber(cell) { // returns number, null (missing) or undefined (not a number)
  let s = String(cell).trim().replace(/[\u00a0\u2009\u202f]/g, "");
  if (MISSING.test(s)) return null;
  s = s.replace(/^\u2212|(?<=e)\u2212/gi, "-").replace(/%$/, "");
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");          // 1,234.5
  else if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // 1.234,5
  else if (/^[-+]?\d*,\d+$/.test(s)) s = s.replace(",", ".");                       // 3,14
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, ch => "0123456789-+"["⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺".indexOf(ch)]);
  const sci = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))\s*[x×*·]\s*10\s*(?:\^|\*\*)?\s*([-+]?\d+)$/i);
  if (sci) s = sci[1] + "e" + sci[2];
  const v = Number(s); return s !== "" && Number.isFinite(v) ? v : undefined;
}
function detectSep(lines) {
  const top = lines.slice(0, 5).join("\n");
  if (top.includes("\t")) return "\t";
  if (top.includes(";")) return ";";
  // commas, unless every line with a comma is a single decimal-comma number ("3,14"); look past a title line ("Exp 4")
  if (lines.slice(0, 5).some(l => l.includes(",") && toNumber(l) === undefined)) return ",";
  return /\s{2,}|\s/;
}
function splitLine(l, sep) { // quote-aware for comma/semicolon files ("1,234.5" stays one cell)
  if (typeof sep !== "string" || !l.includes('"')) return l.split(sep).map(c => c.trim());
  const out = []; let cur = "", q = false;
  for (let i = 0; i < l.length; i++) { const ch = l[i];
    if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === sep && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; }
  out.push(cur.trim()); return out;
}
// Words labs type for values outside the assay's range. They are not numbers and are left out, but never silently:
// leaving them out biases the group (non-detects make it look higher), so the app says how many and suggests what to do.
const BELOW = /^(nd|n\.d\.?|n\/d|bdl|bld|bql|blq|lod|loq|bloq|<\s*(lod|loq|lloq|dl|ql)|below (detection|the detection limit|lod|loq)|not detected|undetected|<\s*[-+]?\d[\d.,]*(e[-+]?\d+)?)$/i;
const ABOVE = /^(>\s*[-+]?\d[\d.,]*(e[-+]?\d+)?|>\s*uloq|uloq|over|overflow|above (range|detection|the limit|uloq)|tntc|too numerous( to count)?|saturated|sat)$/i;
const SUMMARY = /^(mean|means|average|avg|sd|s\.d\.|stdev|st\.?\s*dev\.?|std\.?\s*dev\.?|std|sem|s\.e\.m\.|se|s\.e\.|n|count|median|cv|%\s*cv|cv\s*%|sum|total|min|max|minimum|maximum|range|variance|var|geomean|geometric mean)\s*:?$/i;
const UNITISH = /^[\(\[].*[\)\]]$|^[µμunpmkd]?(m|M|g|L|l|mol|s|h|min|%|°C|U|IU|Da|cells|AU|RFU|RLU|OD)(\s*\/\s*[µμunpmkd]?[a-zA-Z]+)?$/;
// Cells outside the assay's range ("ND", "<LOD", "OVER") cannot simply be dropped: that biases the result, and "ND" can
// mean "not detected" or "not determined". The app stops and asks; the user may leave them out knowingly, per data set.
const LIMIT_OK = new Set(), LIMIT_MARK = "outside the measurable range";
let LIMIT_ALL = false; // the messy-spreadsheet check turns this on to test the leave-out path
const PM = /\d\s*(±|\+\/-|\+-)\s*\d/;
// ---------- cleaning a pasted or opened table (shared by every tab) ----------
// Real lab sheets carry titles, notes, units, summary rows and "ND" cells. Each step below changes only what is
// clearly not a measurement, and says what it changed: notes = what was tidied, warns = what can change the answer.
const MOLAR = { pM: 1e-12, nM: 1e-9, "µM": 1e-6, "μM": 1e-6, uM: 1e-6, mM: 1e-3, M: 1 };
function cleanGrid(text, limits = "blank") {
  const lines = text.replace(/\r/g, "").split("\n").filter(l => l.trim() !== "");
  const notes = [], warns = [];
  if (!lines.length) return { rows: [], notes, warns, width: 0 };
  // very large tables would freeze the page (every value is drawn as a point): stop with a clear message instead
  if (lines.length > 20000) return { error: `This table has ${lines.length.toLocaleString("en")} rows; figrigor handles up to 20,000. For bigger data (e.g. whole-transcriptome tables), filter to the rows you need first, or use R.` };
  const sep = detectSep(lines); let cells = lines.map(l => splitLine(l, sep));
  if (cells.reduce((s, r) => s + r.length, 0) > 200000) return { error: `This table has more than 200,000 cells; figrigor handles up to 200,000. Filter to the rows and columns you need first, or use R.` };
  const width = Math.max(...cells.map(r => r.length));
  cells = cells.map(r => Array.from({ length: width }, (_, k) => String(r[k] ?? "").trim()));
  const filled = r => r.filter(c => c !== "").length, isNum = c => c !== "" && typeof toNumber(c) === "number";
  const q = s => `“${s.length > 40 ? s.slice(0, 40) + "…" : s}”`, lim = c => BELOW.test(c) || ABOVE.test(c);
  // mean ± SD cells are summaries, not data: refuse rather than guess
  const pm = cells.flat().find(c => PM.test(c));
  if (pm) return { error: `Cells like ${q(pm)} are summaries (mean ± SD or SEM). Tests need the individual measurements: paste the raw values, one per cell.` };
  // a title line above the table (one text cell over a wider table)
  while (cells.length > 2 && width > 1 && filled(cells[0]) === 1 && !isNum(cells[0].find(c => c)) && filled(cells[1]) >= 2) { notes.push(`Title line ${q(cells[0].find(c => c))} above the table was skipped.`); cells.shift(); }
  // lines with a single text cell inside or under the table (notes, "Plate 2")
  if (width > 1) cells = cells.filter((r, i) => { if (i === 0 || filled(r) !== 1) return true; const c = r.find(x => x); if (isNum(c) || lim(c) || MISSING.test(c)) return true; notes.push(`Line ${q(c)} has only text and was skipped.`); return false; });
  // summary rows (Mean, SD, SEM, n, Total...) typed under the data: counting them as measurements would be wrong
  const summ = [];
  cells = cells.filter((r, i) => { if (i === 0) return true; const k = r.findIndex(c => c !== ""); if (k < 0 || !SUMMARY.test(r[k]) || !r.slice(k + 1).some(isNum)) return true; summ.push(r[k]); return false; });
  if (summ.length) warns.push(`Summary rows (${summ.map(q).join(", ")}) under the data were left out: only the individual measurements are analysed.`);
  // a second header line (replicate names) or a units line under the names
  const hasHead = cells.length && cells[0].some(c => c !== "" && !isNum(c));
  for (let k = 0; k < 2 && hasHead && cells.length > 2 && filled(cells[1]) && !cells[1].some(isNum) && !cells[1].some(lim) && !cells[1].some(c => /^[-+]?[.]?[0-9]/.test(c)) && cells.slice(2).some(r => r.some(isNum)) &&
    cells[1].filter(Boolean).length >= Math.max(2, cells.slice(2).reduce((m, r) => Math.max(m, r.filter(x => x && !isNum(x) && !lim(x) && !MISSING.test(x)).length), 0) + 1); k++) {
    const t = cells.splice(1, 1)[0].filter(Boolean);
    notes.push(t.every(c => UNITISH.test(c)) ? `Units line ${q(t[0])} under the column names was skipped.` : `Second header line (${t.slice(0, 3).map(q).join(", ")}${t.length > 3 ? "…" : ""}) was skipped.`);
  }
  // a unit typed into the cells ("5.2 µM"): keep the number; mixed concentration units (nM and µM) are converted
  for (let c = 0; c < width; c++) {
    const us = []; let ok = true;
    for (let r = 1; r < cells.length; r++) { const v = cells[r][c]; if (v === "" || toNumber(v) !== undefined || !/\d/.test(v)) continue;
      const m = v.match(/^([-+]?(?:\d[\d.,]*|\.\d+)(?:[eE][-+]?\d+)?)\s*([a-zA-Zµμ°%][^\s\d]*(?:\s*\/\s*[^\s]+)?)$/);
      if (!m || lim(v) || typeof toNumber(m[1]) !== "number") { ok = false; break; } us.push(m[2]); }
    if (!ok || !us.length) continue;
    const kinds = [...new Set(us)], col = q(cells[0][c] || `column ${c + 1}`);
    if (kinds.length === 1) {
      for (let r = 1; r < cells.length; r++) { const v = cells[r][c]; if (v !== "" && toNumber(v) === undefined) cells[r][c] = v.slice(0, v.length - kinds[0].length).trim(); }
      notes.push(`Unit ${q(kinds[0])} was removed from the numbers in ${col}.`);
    } else if (kinds.every(u => MOLAR[u])) {
      const to = kinds.reduce((a, b) => (MOLAR[a] <= MOLAR[b] ? a : b));
      for (let r = 1; r < cells.length; r++) { const v = cells[r][c]; if (v === "") continue; const m = v.match(/^(.*?)\s*([a-zA-Zµμ]+)$/);
        if (m && MOLAR[m[2]]) cells[r][c] = String(Number((toNumber(m[1]) * MOLAR[m[2]] / MOLAR[to]).toPrecision(12))); }
      notes.push(`Concentrations in ${col} were written in ${kinds.map(q).join(", ")}; all were converted to ${q(to)}.`);
    }
  }
  // values outside the assay's range ("ND", "<LOD", "OVER"): stop and ask, unless the user chose to leave them out for this data
  { let lo = 0, hi = 0; const words = new Set();
    for (let r = 1; r < cells.length; r++) for (let c = 0; c < width; c++) { const v = cells[r][c];
      if (BELOW.test(v)) { lo++; words.add(v); } else if (ABOVE.test(v)) { hi++; words.add(v); } }
    if ((lo || hi) && !LIMIT_ALL && !LIMIT_OK.has(text)) { (cleanGrid.refused = cleanGrid.refused || new Set()).add(text);
      return { error: `${lo + hi} cell(s) are ${LIMIT_MARK} (${[...words].slice(0, 4).map(q).join(", ")}): ${lo ? lo + " below the detection limit" : ""}${lo && hi ? ", " : ""}${hi ? hi + " above the measurable range" : ""}. ` +
        `Leaving them out would make results look ${lo && !hi ? "higher and less variable" : hi && !lo ? "lower" : "different"} than they are, so figrigor does not do it silently. ` +
        `Either replace them with a number you choose (for example the detection limit, or half of it) and say so in your methods, or press the button below to leave them out and report that you did.` }; } }
  if (limits === "blank") {
    let lo = 0, hi = 0; const words = new Set();
    for (let r = 1; r < cells.length; r++) for (let c = 0; c < width; c++) { const v = cells[r][c];
      if (BELOW.test(v)) { lo++; words.add(v); cells[r][c] = ""; } else if (ABOVE.test(v)) { hi++; words.add(v); cells[r][c] = ""; } }
    if (lo) warns.push(`${lo} value(s) below the detection limit (${[...words].filter(w => BELOW.test(w)).slice(0, 4).map(q).join(", ")}) were left out. This makes results look higher and less variable than they are; if they matter, replace them with a value such as the detection limit (or half of it) and state that in your methods.`);
    if (hi) warns.push(`${hi} value(s) above the measurable range (${[...words].filter(w => ABOVE.test(w)).slice(0, 4).map(q).join(", ")}) were left out. This makes results look lower than they are; dilute and re-measure if you can.`);
  }
  return { rows: cells, notes, warns, width };
}
function parse(text) {
  const G = cleanGrid(text, "keep"); if (G.error) return { error: G.error };
  if (!G.rows.length) return { error: "Paste a table: one column per group." };
  let cells = G.rows; const notes = G.notes, warns = G.warns, width = G.width;
  const isNum = c => c !== "" && toNumber(c) !== undefined && toNumber(c) !== null;
  const q = s => `“${s.length > 40 ? s.slice(0, 40) + "…" : s}”`;
  // header row? if every non-empty cell of row 1 is a number, there is no header
  let head = cells[0], body = cells.slice(1);
  if (head.filter(c => c !== "").every(c => toNumber(c) !== undefined)) { head = Array.from({ length: width }, () => ""); body = cells; notes.push("No column names found; columns were named for you."); }
  // long format (a column of group names next to a column of values): turn into one column per group
  if (width === 2 && body.length >= 4) {
    const a = body.map(r => r[0]), b = body.map(r => r[1]), lv = [...new Set(a.filter(Boolean))];
    if (a.every(x => x && toNumber(x) === undefined) && b.filter(isNum).length >= body.length * 0.8 && lv.length >= 2 && lv.length <= body.length / 2) {
      const cols = lv.map(l => body.filter(r => r[0] === l).map(r => r[1])), h = Math.max(...cols.map(c => c.length));
      notes.push(`Long format (${q(head[0] || "groups")} names the group, ${q(head[1] || "values")} holds the values) was turned into one column per group.`);
      head = lv; body = Array.from({ length: h }, (_, i) => cols.map(c => c[i] ?? ""));
      return finish(head, body, lv.length);
    }
  }
  return finish(head, body, width);

  function finish(head, body, width) {
    // row-label column? first column mostly text in the data rows, or an ID column of whole numbers ("Mouse ID", "No.")
    let firstData = 0, rowLabels = null;
    const h0 = (head[0] || "").trim(), firstColText = body.filter(r => r[0] !== "" && toNumber(r[0]) === undefined).length;
    const idCol = /\b(id|no\.?|nr\.?|number|#|animal|mouse|mice|rat|subject|patient|sample|well|donor|case)\b/i.test(h0) && body.every(r => r[0] === "" || Number.isInteger(toNumber(r[0])));
    if (body.length && width > 1 && (firstColText >= Math.max(1, body.length / 2) || idCol)) { firstData = 1; rowLabels = body.map(r => r[0] || "");
      notes.push(`First column${h0 ? " " + q(h0) : ""} read as row labels (${rowLabels.filter(Boolean).slice(0, 3).join(", ")}...).`); }
    // columns that hold only text (comments, notes): left out, with a note
    const textCol = c => body.some(r => r[c] !== "") && body.every(r => r[c] === "" || (toNumber(r[c]) === undefined && !BELOW.test(r[c]) && !ABOVE.test(r[c])));
    const skip = new Set();
    for (let c = firstData; c < width; c++) if (textCol(c)) { skip.add(c); notes.push(`Column ${q(head[c] || `column ${c + 1}`)} has no numbers and was left out.`); }
    // columns with an empty header right after a named one are replicate sub-columns of that group
    const colGroup = [], names = [], seen = {}; let last = -1;
    for (let c = firstData; c < width; c++) {
      if (skip.has(c)) { colGroup[c] = -1; continue; }
      const h = (head[c] || "").trim();
      if (h === "" && last >= 0 && head.slice(firstData).some(x => x && x.trim())) { colGroup[c] = last; names[last].sub++; }
      else {
        let nm = h || `Group ${names.length + 1}`;
        if (seen[nm]) { const was = nm; nm = `${was} (${++seen[was]})`; notes.push(`Two columns have the same name ${q(was)}; the later one is shown as ${q(nm)}. Rename them if they are different groups, or put the values in one column if they are the same group.`); }
        else seen[nm] = 1;
        names.push({ name: nm, sub: 1 }); last = names.length - 1; colGroup[c] = last;
      }
    }
    const rows = body.length, bad = [], low = names.map(() => 0), high = names.map(() => 0), words = new Set();
    const vals = names.map(() => []), byRow = names.map(() => new Array(rows).fill(null));
    body.forEach((r, ri) => { for (let c = firstData; c < width; c++) {
      const g = colGroup[c]; if (g < 0) continue; const cell = r[c];
      if (BELOW.test(cell)) { low[g]++; words.add(cell); continue; }
      if (ABOVE.test(cell)) { high[g]++; words.add(cell); continue; }
      const v = toNumber(cell);
      if (v === undefined) { bad.push(`row ${ri + 2}, column "${names[g].name}": "${cell}"`); continue; }
      if (v === null) continue;
      vals[g].push(v); if (names[g].sub === 1) byRow[g][ri] = v;
    } });
    const cnt = a => names.map((n, i) => a[i] ? `${n.name} ${a[i]}` : "").filter(Boolean).join(", ");
    if (low.some(Boolean)) warns.push(`Values below the detection limit (${[...words].filter(w => BELOW.test(w)).slice(0, 4).map(q).join(", ")}: ${cnt(low)}) were left out. This makes those groups look higher and less variable than they are. If they matter, replace them with a value such as the detection limit (or half of it) and state that in your methods, or use a rank test.`);
    if (high.some(Boolean)) warns.push(`Values above the measurable range (${[...words].filter(w => ABOVE.test(w)).slice(0, 4).map(q).join(", ")}: ${cnt(high)}) were left out. This makes those groups look lower than they are; dilute and re-measure if you can.`);
    const pooled = names.filter(n => n.sub > 1);
    if (pooled.length) notes.push(`${pooled.map(n => `"${n.name}"`).join(", ")}: ${pooled[0].sub} sub-columns with no names were read as replicates of the same group.`);
    const groups = names.map((n, i) => ({ name: n.name, values: vals[i], byRow: byRow[i], sub: n.sub })).filter(g => g.values.length);
    if (!groups.length) return { error: "No numbers found. Put one group per column, with group names in the first row." };
    return { groups, bad, notes, warns, rowLabels, pooled: pooled.length > 0 };
  }
}

const fmt = (v, d = 4) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0)) ? v.toExponential(d - 1) : Number(v.toPrecision(d)).toString();
function fmtP(p) {
  if (p < 0.0001) return "P < 0.0001";
  return "P = " + p.toFixed(4);
}
function stars(p) { return p < 0.0001 ? "****" : p < 0.001 ? "***" : p < 0.01 ? "**" : p < 0.05 ? "*" : "ns"; }

function chooseTest(groups) {
  return groups.length === 2 ? "welch" : "anova";
}

// ---------- chart (SVG) ----------
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || Math.abs(hi) || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || 10 * mag;
  const start = Math.floor(lo / step) * step, out = [];
  // the last tick is at or above hi, so an axis that ends on a tick never cuts off the highest value (0-8 for data to 7.9)
  for (let v = start; ; v += step) { out.push(Number(v.toPrecision(12))); if (v >= hi - step * 1e-9 || out.length > 1000) break; }
  return out;
}
// The user's Y-axis range and tick step from the graph editor (blank = automatic). Returns [lo, hi, ticks].
function userY(lo, hi, ticks) {
  const o = graphOpts(); if (o.ymin === null && o.ymax === null && !(o.ystep > 0)) return [lo, hi, ticks];
  const a = o.ymin !== null ? o.ymin : lo, b = o.ymax !== null ? o.ymax : hi; if (!(b > a)) return [lo, hi, ticks];
  let t = [];
  if (o.ystep > 0 && (b - a) / o.ystep <= 40) { for (let v = Math.ceil(a / o.ystep - 1e-9) * o.ystep; v <= b + o.ystep * 1e-9; v += o.ystep) t.push(Number(v.toPrecision(12))); }
  else t = niceTicks(a, b).filter(v => v >= a - 1e-9 * (b - a) && v <= b + 1e-9 * (b - a));
  return [a, b, t];
}
// When the user fixes the axis range, data outside it is cut at the plot edge (as in other graphing programs).
const userRange = () => { const o = graphOpts(); return o.ymin !== null || o.ymax !== null; };
function clipOpen(x1, y1, x2, y2) {
  if (!userRange()) return ""; const id = "pc" + Math.random().toString(36).slice(2, 9);
  return `<clipPath id="${id}"><rect x="${x1 - 6}" y="${y1 - 6}" width="${x2 - x1 + 12}" height="${y2 - y1 + 12}"/></clipPath><g clip-path="url(#${id})">`;
}
const clipClose = () => (userRange() ? "</g>" : "");
// Log-axis tick label for 10^e: plain numbers where short, else 10 with a superscript.
function logLabel(e) {
  if (e >= 0 && e <= 4) return String(10 ** e); if (e < 0 && e >= -3) return (10 ** e).toFixed(-e);
  const SUP = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  return "10" + String(e).split("").map(ch => SUP[ch] || ch).join("");
}
// ---------- graph options (the graph editor) ----------
const PALETTES = {
  okabe: ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#000000"], // colour-blind safe (Okabe & Ito)
  classic: ["#2457c5", "#c5452f", "#2f8f4e", "#8a4fbf", "#c58a1f", "#2a8a9a", "#555555"],
  grey: ["#222222", "#777777", "#aaaaaa", "#444444", "#999999", "#cccccc", "#666666"]
};
function graphOpts() {
  const v = id => ($(id) ? $(id).value : ""), num = (id, d) => { const x = toNumber(v(id)); return typeof x === "number" ? x : d; };
  const nn = id => { const s = String(v(id)).trim(); if (!s) return null; const x = toNumber(s); return typeof x === "number" && Number.isFinite(x) ? x : null; };
  let gedit = {}; try { gedit = JSON.parse(v("gedit") || "{}") || {}; } catch (e) { }
  return { style: v("gstyle") || "dots", title: v("gtitle"), ytitle: v("gytitle"), xtitle: v("gxtitle"), palette: v("gpal") || "okabe", color: v("gcolor") || "#0072B2",
    widthMM: v("gwidth") === "screen" ? 0 : num("gwidth", 0), fontPt: num("gfont", 8), point: num("gpoint", 3.6),
    yZero: $("gzero") ? $("gzero").checked : true, pshow: v("gpshow") || "stars", aspect: num("gaspect", 0.68),
    ymin: nn("gymin"), ymax: nn("gymax"), ystep: num("gystep", 0), ylog: $("gylog") ? $("gylog").checked : false, gedit };
}
function drawChart(groups, barKind, showPoints, comparisons, o = graphOpts()) {
  const W = 560, H = Math.round(W * Math.min(1.5, Math.max(0.4, o.aspect)));
  // font size in drawing units: true point size at the chosen physical width; 13 units on screen
  const fs = o.widthMM ? o.fontPt * 0.3528 * W / o.widthMM : 13;
  const levels = [], placed = [];
  if (o.pshow !== "none") for (const c of [...comparisons].sort((a, b) => (a.j - a.i) - (b.j - b.i)).slice(0, 8)) {
    let lv = 0; while ((levels[lv] || []).some(q => !(q.j < c.i || c.j < q.i))) lv++;
    (levels[lv] = levels[lv] || []).push(c); placed.push({ ...c, lv });
  }
  const ytl = o.ytitle || "Value"; // like the other tabs: an axis always has a title (edit it under Edit graph)
  const L = fs * 3.9 + fs * 1.5, R = 12, T = 12 + (o.title ? fs * 1.8 : 0) + fs * 1.75 * levels.length, B = fs * 2.9 + fs * 1.1;
  const d = groups.map(g => Stats.describe(g.values)), box = o.style === "box";
  const bars = d.map((x, i) => {
    if (box || barKind === "iqr") { const v = groups[i].values, q1 = Stats.quantile6(v, 0.25), q3 = Stats.quantile6(v, 0.75), iqr = q3 - q1;
      const inside = v.filter(z => z >= q1 - 1.5 * iqr && z <= q3 + 1.5 * iqr);
      return { c: x.median, lo: q1, hi: q3, wlo: Math.min(...inside), whi: Math.max(...inside), out: v.filter(z => z < q1 - 1.5 * iqr || z > q3 + 1.5 * iqr) }; }
    const h = barKind === "sd" ? x.sd : barKind === "sem" ? x.sem : x.ci95[1] - x.mean;
    return Number.isFinite(h) ? { c: x.mean, lo: x.mean - h, hi: x.mean + h } : { c: x.mean, lo: x.mean, hi: x.mean };
  });
  const isBar = o.style === "bar" || o.style === "barpts";
  const all = groups.flatMap(g => g.values).concat(bars.flatMap(b => [b.lo, b.hi, b.wlo ?? b.lo, b.whi ?? b.hi]));
  let lo, hi, ticks;
  if (o.ylog) { // log10 axis: ticks at powers of ten; zero/negative values sit on the bottom edge (run() warns)
    const pos = all.filter(v => v > 0); lo = pos.length ? Math.floor(Math.log10(Math.min(...pos))) : 0; hi = pos.length ? Math.ceil(Math.log10(Math.max(...pos))) : 1; if (hi <= lo) hi = lo + 1;
    if (o.ymin > 0) lo = Math.log10(o.ymin); if (o.ymax > 0 && Math.log10(o.ymax) > lo) hi = Math.log10(o.ymax);
    ticks = []; for (let e = Math.ceil(lo - 1e-9); e <= hi + 1e-9; e++) ticks.push(e);
  } else {
    lo = Math.min(...all); hi = Math.max(...all);
    if (o.yZero || isBar) { lo = Math.min(0, lo); hi = Math.max(0, hi); } else { const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad; }
    ticks = niceTicks(lo, hi).filter(t => o.yZero || isBar || (t >= lo - 1e-12 && t <= hi + 1e-12));
    if (o.yZero || isBar) { lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]); }
    [lo, hi, ticks] = userY(lo, hi, ticks);
  }
  const y = v => { if (o.ylog) { if (!(v > 0)) return H - B; v = Math.log10(v); } return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
  const bw = (W - L - R) / groups.length, cx = i => L + bw * (i + 0.5);
  const col = i => (o.colors && o.colors[i]) || (o.palette === "mono" ? o.color : PALETTES[o.palette][i % PALETTES[o.palette].length]);
  const sz = o.widthMM ? `${o.widthMM}mm` : W, szH = o.widthMM ? `${(o.widthMM * H / W).toFixed(2)}mm` : H;
  const P = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${sz}" height="${szH}" font-family="Arial, Helvetica, sans-serif" font-size="${fs.toFixed(2)}">`];
  P.push(`<rect width="${W}" height="${H}" fill="#fff"/>`);
  if (o.title) P.push(`<text data-edit="title" x="${(L + W - R) / 2}" y="${12 + fs}" text-anchor="middle" font-weight="bold">${esc(o.title)}</text>`);
  const yTop = T, xAxisY = o.ylog ? H - B : y(Math.max(lo, Math.min(0, hi)));
  P.push(`<line x1="${L}" y1="${yTop}" x2="${L}" y2="${H - B}" stroke="#000" stroke-width="1.2"/>`);
  P.push(`<line x1="${L}" y1="${xAxisY}" x2="${W - R}" y2="${xAxisY}" stroke="#000" stroke-width="1.2"/>`);
  for (const t of ticks) { const tv = o.ylog ? 10 ** t : t; P.push(`<line x1="${L - 5}" y1="${y(tv)}" x2="${L}" y2="${y(tv)}" stroke="#000"/><text x="${L - 8}" y="${y(tv) + fs * 0.33}" text-anchor="end">${o.ylog ? logLabel(t) : t}</text>`); }
  if (o.ylog) for (const t of ticks) for (let m = 2; m <= 9; m++) { const v = 10 ** t * m; if (Math.log10(v) < hi) P.push(`<line x1="${L - 3}" y1="${y(v)}" x2="${L}" y2="${y(v)}" stroke="#000" stroke-width="0.6"/>`); }
  P.push(`<text data-edit="ytitle" transform="translate(${fs * 1.1} ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(ytl)}</text>`);
  P.push(clipOpen(L, T, W - R, H - B)); const labels = [];
  const ba = o.style === "before" && o.matched;
  if (o.matched && (showPoints || ba) && o.style !== "bar") for (const r of o.matched) P.push(`<polyline fill="none" stroke="${ba ? "#555" : "#9aa0a6"}" stroke-width="${ba ? 1.4 : 1}" stroke-opacity="0.8" points="${r.map((v, i) => `${cx(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`);
  groups.forEach((g, i) => {
    const c = col(i), b = bars[i], w = Math.min(bw * 0.32, 60);
    if (isBar) P.push(`<rect x="${cx(i) - w}" y="${Math.min(y(b.c), y(0))}" width="${2 * w}" height="${Math.abs(y(0) - y(b.c))}" fill="${c}" fill-opacity="0.35" stroke="#000" stroke-width="1.2"/>`);
    if (box) {
      P.push(`<rect x="${cx(i) - w}" y="${y(b.hi)}" width="${2 * w}" height="${y(b.lo) - y(b.hi)}" fill="${c}" fill-opacity="0.25" stroke="#000" stroke-width="1.2"/>`);
      P.push(`<line x1="${cx(i) - w}" y1="${y(b.c)}" x2="${cx(i) + w}" y2="${y(b.c)}" stroke="#000" stroke-width="2"/>`);
      for (const [a, e] of [[b.hi, b.whi], [b.lo, b.wlo]]) P.push(`<line x1="${cx(i)}" y1="${y(a)}" x2="${cx(i)}" y2="${y(e)}" stroke="#000" stroke-width="1.2"/><line x1="${cx(i) - w / 2}" y1="${y(e)}" x2="${cx(i) + w / 2}" y2="${y(e)}" stroke="#000" stroke-width="1.2"/>`);
      if (!showPoints) b.out.forEach(v => P.push(`<circle cx="${cx(i)}" cy="${y(v)}" r="${o.point}" fill="none" stroke="#000"/>`));
    }
    if ((showPoints || ba) && o.style !== "bar") {
      const sorted = g.values.slice().sort((a, b2) => a - b2), sp = Math.min(o.point * 1.9, bw / 14);
      sorted.forEach((v, k) => P.push(`<circle cx="${o.matched ? cx(i) : cx(i) + ((k % 5) - 2) * sp}" cy="${y(v)}" r="${o.point}" fill="${c}" fill-opacity="${isBar || box ? 0.9 : 0.8}"${isBar || box ? ' stroke="#000" stroke-width="0.5"' : ""}/>`));
    }
    if (!box && !ba) {
      if (!isBar) P.push(`<line x1="${cx(i) - w}" y1="${y(b.c)}" x2="${cx(i) + w}" y2="${y(b.c)}" stroke="#000" stroke-width="2"/>`);
      if (b.hi > b.lo) { const top = isBar ? [b.c >= 0 ? b.hi : b.lo] : [b.lo, b.hi];
        P.push(`<line x1="${cx(i)}" y1="${y(isBar ? b.c : b.lo)}" x2="${cx(i)}" y2="${y(isBar ? top[0] : b.hi)}" stroke="#000" stroke-width="1.4"/>`);
        for (const e of top) P.push(`<line x1="${cx(i) - w / 2}" y1="${y(e)}" x2="${cx(i) + w / 2}" y2="${y(e)}" stroke="#000" stroke-width="1.4"/>`); }
    }
    labels.push(`<text data-edit="group" data-name="${esc(g.orig ?? g.name)}" x="${cx(i)}" y="${H - B + fs * 1.5}" text-anchor="middle">${esc(g.name)}</text>`);
  });
  P.push(clipClose(), ...labels);
  placed.forEach(cmp => {
    const ly = T - 8 - fs * 1.75 * cmp.lv, x1 = cx(cmp.i) + 3, x2 = cx(cmp.j) - 3, lab = o.pshow === "exact" ? fmtP(cmp.p) : stars(cmp.p);
    P.push(`<path d="M${x1} ${ly + fs * 0.55} V${ly} H${x2} V${ly + fs * 0.55}" fill="none" stroke="#000"/><text x="${(x1 + x2) / 2}" y="${ly - 3}" text-anchor="middle"${o.pshow === "exact" ? ` font-size="${(fs * 0.85).toFixed(2)}"` : ""}>${lab}</text>`);
  });
  P.push("</svg>");
  return P.join("");
}
function legendText(barKind, o = graphOpts()) {
  if (o.style === "box") return "Box: median and quartiles; whiskers: values within 1.5 × IQR of the box (Tukey).";
  if (o.style === "before") return "Each line joins the values of one subject.";
  return ({ sd: "Mean ± SD", sem: "Mean ± SEM", ci: "Mean ± 95% CI", iqr: "Median with interquartile range" }[barKind]) + (o.style === "bar" ? " (bars)" : "") + ".";
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

// ---------- mistake checks (first ones) ----------
function checks(groups, test) {
  const w = [];
  groups.forEach(g => { if (g.values.length < 3) w.push(`"${g.name}" has only ${g.values.length} value(s); tests need at least 3 per group to mean much.`); });
  if ((test === "welch" || test === "student" || test === "paired") && groups.length > 2)
    w.push(`You have ${groups.length} groups. Running many t-tests between them inflates false positives; use one-way ANOVA with Tukey comparisons instead.`);
  if (test === "student" && groups.length === 2) {
    const [a, b] = groups.map(g => Stats.describe(g.values).sd);
    if (Math.max(a, b) / Math.min(a, b) > 2) w.push("The two groups' spreads differ more than 2x; the classic t-test assumes equal spread. Welch's t-test does not.");
  }
  return w;
}

// ---------- reviewer mode: what a careful journal reviewer would check ----------
function madOutliers(v) { // modified z-score > 3.5 (Iglewicz & Hoaglin 1993)
  if (v.length < 8) return []; // too jumpy below 8 values
  const med = Stats.quantile6(v, 0.5), mad = Stats.quantile6(v.map(x => Math.abs(x - med)), 0.5);
  return mad > 0 ? v.filter(x => Math.abs(0.6745 * (x - med) / mad) > 3.5) : [];
}
function reviewerCheck(groups, test, parsed, bars, points, warns) {
  const ok = [], flag = [...warns];
  const ns = groups.map(g => g.values.length), minN = Math.min(...ns);
  if (minN >= 3) ok.push(`Sample size: every group has at least 3 values (smallest n = ${minN}).`);
  if (minN >= 3 && minN < 5) flag.push(`Smallest group has n = ${minN}: only large differences can be detected. Say how n was chosen.`);
  const paired = MATCHED.includes(test);
  if (!paired && groups.length === 2 && ["welch", "student", "mw"].includes(test) && !parsed.pooled) {
    const [A, B] = groups;
    if (A.values.length !== B.values.length) ok.push("Design: the groups have different sizes, so they are not paired; an unpaired test fits.");
    else {
      const both = A.byRow.map((v, k) => v !== null && B.byRow[k] !== null && B.byRow[k] !== undefined ? [v, B.byRow[k]] : null).filter(Boolean);
      const r = both.length >= 4 ? Stats.pearson(both.map(x => x[0]), both.map(x => x[1])).r : 0;
      if (r > 0.7) flag.push(`The two columns move together row by row (r = ${fmt(r, 2)})${parsed.rowLabels ? " and rows have labels" : ""}. If each row is the same subject, animal or experiment, a paired test is the right choice and is usually more powerful.`);
      else ok.push("Design: rows do not look paired; if they are the same subjects, choose a paired test.");
    }
  }
  if (paired) ok.push("Design: paired test used, so each subject is compared with itself.");
  if (groups.length > 2 && ["anova", "kw", "rmanova", "friedman"].includes(test)) ok.push(`Multiple comparisons: P values are adjusted (${{ anova: "Tukey", kw: "Dunn, Bonferroni", rmanova: "Holm", friedman: "Holm" }[test]}), so testing many pairs does not inflate false positives.`);
  const out = groups.map(g => [g.name, madOutliers(g.values)]).filter(([, o]) => o.length);
  if (out.length) flag.push(`Possible outliers: ${out.map(([n, o]) => `${n}: ${o.map(x => fmt(x)).join(", ")}`).join("; ")}. Check them for typing or measurement errors; never delete a value just because it is far away, and report any you remove.`);
  else if (minN >= 8) ok.push("Outliers: no value is far from its group's median (robust check).");
  if (parsed.pooled) flag.push("Replicate sub-columns were pooled into one group. If they are repeated measurements of the same sample (technical replicates), average them first: treating them as independent subjects makes P values too small (pseudo-replication).");
  if (bars === "sem") flag.push("Error bars show SEM, which shows how precisely the mean is known, not how spread out the data are. Say \"mean ± SEM\" in the legend; SD or 95% CI are often clearer.");
  else ok.push(`Error bars: ${BAR_TEXT[bars]}; state this in the figure legend.`);
  if (!points && minN <= 20) flag.push("With small groups, show every data point; many journals now require it.");
  else if (points) ok.push("Every data point is shown on the graph.");
  ok.push("Exact P values and effect sizes (differences with 95% CI) are reported, not just stars.");
  return `<details class="review" open><summary><b>Reviewer check</b>: ${flag.length ? `<span class="warn">${flag.length} thing(s) to look at</span>` : "nothing flagged"}, ${ok.length} passed</summary>
    <ul>${flag.map(x => `<li class="warn">⚠ ${esc(x)}</li>`).join("")}${ok.map(x => `<li class="ok">✓ ${esc(x)}</li>`).join("")}</ul></details>`;
}

// ---------- R code that reproduces the numbers ----------
const rq = s => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const rvec = v => "c(" + v.map(x => String(x)).join(", ") + ")";
function rGroups(groups, test) {
  const L = ["# Reproduces the numbers shown above (R 4.x, base R only unless noted)"];
  if (test === "paired" || test === "wilcoxon") {
    const [A, B] = groups, keep = A.byRow.map((v, k) => v !== null && B.byRow[k] !== null && B.byRow[k] !== undefined);
    L.push(`a <- ${rvec(A.byRow.filter((_, k) => keep[k]))}  # ${A.name}`, `b <- ${rvec(B.byRow.filter((_, k) => keep[k]))}  # ${B.name}`);
    L.push(test === "paired" ? "t.test(b, a, paired = TRUE)" : "wilcox.test(b, a, paired = TRUE)");
  } else if (test === "rmanova" || test === "friedman") {
    let rows = []; try { rows = matchedRows(groups, []); } catch (e) { }
    L.push(`Y <- matrix(c(${rows.flat().join(", ")}), ncol = ${groups.length}, byrow = TRUE)  # rows = subjects`, `colnames(Y) <- c(${groups.map(g => rq(g.name)).join(", ")})`,
      "g <- factor(rep(colnames(Y), each = nrow(Y)), levels = colnames(Y)); subj <- factor(rep(seq_len(nrow(Y)), ncol(Y)))");
    if (test === "rmanova") L.push("summary(aov(as.vector(Y) ~ g + Error(subj / g)))      # F and P (sphericity assumed)",
      ...(groups.length >= 3 ? ["anova(lm(Y ~ 1), X = ~1, test = \"Spherical\")         # Greenhouse-Geisser (G-G) and Huynh-Feldt (H-F) P", "mauchly.test(lm(Y ~ 1), X = ~1)                       # Mauchly's test of sphericity"] : []),
      "pairwise.t.test(as.vector(Y), g, paired = TRUE, p.adjust.method = \"holm\")");
    else L.push("friedman.test(Y)", "pairwise.wilcox.test(as.vector(Y), g, paired = TRUE, p.adjust.method = \"holm\")");
  } else if (test === "anova" || test === "kw") {
    groups.forEach((g, i) => L.push(`g${i + 1} <- ${rvec(g.values)}  # ${g.name}`));
    L.push(`y <- c(${groups.map((_, i) => "g" + (i + 1)).join(", ")})`, `group <- factor(rep(c(${groups.map(g => rq(g.name)).join(", ")}), c(${groups.map(g => g.values.length).join(", ")})), levels = c(${groups.map(g => rq(g.name)).join(", ")}))`);
    if (test === "anova") L.push("fit <- aov(y ~ group)", "summary(fit)", "TukeyHSD(fit)");
    else L.push("kruskal.test(y, group)", "# Dunn's test (Bonferroni), needs one package: install.packages(\"dunn.test\")", "# dunn.test::dunn.test(y, group, method = \"bonferroni\", altp = TRUE)");
  } else {
    const [A, B] = groups;
    L.push(`a <- ${rvec(A.values)}  # ${A.name}`, `b <- ${rvec(B.values)}  # ${B.name}`);
    L.push({ welch: "t.test(b, a)", student: "t.test(b, a, var.equal = TRUE)", mw: "wilcox.test(b, a)  # R prints W; the app shows U = the smaller of W and n1*n2 - W (same test, same P)" }[test]);
  }
  return L.join("\n");
}

// ---------- group comparison ----------
const TEST_NAMES = { welch: "Unpaired t-test (Welch)", student: "Unpaired t-test", paired: "Paired t-test",
  mw: "Mann-Whitney test", wilcoxon: "Wilcoxon matched-pairs signed rank test", anova: "One-way ANOVA", kw: "Kruskal-Wallis test",
  rmanova: "Repeated measures one-way ANOVA", friedman: "Friedman test" };
const BAR_TEXT = { sd: "mean ± SD", sem: "mean ± SEM", ci: "mean ± 95% confidence interval", iqr: "median with interquartile range (quartiles by the (n+1)p rule)" };
const RANK_TESTS = ["mw", "wilcoxon", "kw", "friedman"];
const MATCHED = ["paired", "wilcoxon", "rmanova", "friedman"];
function matchedRows(groups, warns) { // rows where every column has a value (complete subjects)
  const ok = groups.every(g => g.sub === 1);
  if (!ok) throw new Error("Matched tests need one column per condition (no replicate sub-columns).");
  const n = Math.max(...groups.map(g => g.byRow.length)), rows = [];
  for (let k = 0; k < n; k++) { const r = groups.map(g => g.byRow[k]); if (r.every(v => v !== null && v !== undefined)) rows.push(r); }
  const dropped = Math.max(...groups.map(g => g.values.length)) - rows.length;
  if (dropped > 0) warns.push(`${dropped} row(s) with a missing value were left out (${rows.length} complete subjects used).`);
  return rows;
}
let barsTouched = false; // once the user picks error bars, we stop choosing for them
let lastSVG = "";
function clearOut() { lastSVG = ""; $("chart").innerHTML = ""; $("rcode").textContent = ""; $("methods").textContent = ""; $("figlegend").textContent = ""; } // no stale results next to an error
function pairedValues(A, B, warns, label) {
  const keep = A.byRow.map((v, k) => v !== null && B.byRow[k] !== null && B.byRow[k] !== undefined);
  const av = A.byRow.filter((_, k) => keep[k]), bv = B.byRow.filter((_, k) => keep[k]);
  const dropped = Math.max(A.values.length, B.values.length) - av.length;
  if (dropped) warns.push(`${dropped} row(s) with a missing value were left out of the ${label} (${av.length} complete pairs used).`);
  return [av, bv];
}
function normalityWarnings(groups, test) {
  if (!["welch", "student", "paired", "anova", "rmanova"].includes(test)) return [];
  const w = [], sw = v => { try { return Stats.shapiroWilk(v); } catch (e) { return null; } };
  const hint = test === "anova" ? "Kruskal-Wallis" : test === "rmanova" ? "Friedman" : test === "paired" ? "Wilcoxon signed rank" : "Mann-Whitney";
  if (test === "paired" || test === "rmanova") {
    let rows; try { rows = matchedRows(groups.slice(0, test === "paired" ? 2 : groups.length), []); } catch (e) { return []; }
    let v; if (test === "paired") v = rows.map(r => r[1] - r[0]);
    else { const g = Stats.mean(rows.flat()), cm = rows[0].map((_, j) => Stats.mean(rows.map(r => r[j]))); v = rows.flatMap(r => { const rm = Stats.mean(r); return r.map((x, j) => x - rm - cm[j] + g); }); }
    const r = v.length >= 3 ? sw(v) : null;
    if (r && r.p < 0.05) w.push(`The ${test === "paired" ? "differences between pairs" : "residuals"} do not look normally distributed (Shapiro-Wilk ${fmtP(r.p)}). Consider the ${hint} test, or check for outliers.`);
    return w;
  }
  for (const g of groups) { const r = g.values.length >= 3 ? sw(g.values) : null;
    if (r && r.p < 0.05) w.push(`"${g.name}" does not look normally distributed (Shapiro-Wilk ${fmtP(r.p)}). Consider the ${hint} test, or check for outliers.`); }
  if (groups.every(g => g.values.length < 8)) w.push("With fewer than 8 values per group, a normality test has little power: a non-significant result does not prove the data are normal.");
  return w;
}
function methodsText(groups, test, barKind) {
  const ns = groups.map(g => g.values.length), nText = new Set(ns).size === 1 ? `n = ${ns[0]} per group` : `n = ${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]} per group`;
  const how = {
    welch: "Two groups were compared with an unpaired two-tailed t-test with Welch's correction (not assuming equal variances).",
    student: "Two groups were compared with an unpaired two-tailed Student's t-test.",
    paired: "Paired measurements were compared with a two-tailed paired t-test.",
    mw: "Two groups were compared with the two-tailed Mann-Whitney test.",
    wilcoxon: "Paired measurements were compared with the two-tailed Wilcoxon matched-pairs signed rank test.",
    anova: "Groups were compared by one-way ANOVA followed by Tukey's multiple comparisons test.",
    kw: "Groups were compared with the Kruskal-Wallis test followed by Dunn's multiple comparisons test (Bonferroni-adjusted).",
    rmanova: "Matched measurements were compared by repeated measures one-way ANOVA with the Greenhouse-Geisser correction, followed by paired t-tests with Holm's correction for multiple comparisons.",
    friedman: "Matched measurements were compared with the Friedman test followed by Wilcoxon signed rank tests with Holm's correction for multiple comparisons." }[test];
  return `Data are shown as ${BAR_TEXT[barKind]} with individual values (${nText}). ${how} P < 0.05 was considered statistically significant. ` +
    `Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
}
function run() {
  const parsed = parse($("data").value), res = $("result");
  if (parsed.error) { clearOut(); $("parsed").textContent = ""; res.innerHTML = `<p class="warn">${esc(parsed.error)}</p>`; return; }
  const groups = parsed.groups;
  $("parsed").textContent = groups.map(g => `${g.name}: n=${g.values.length}`).join(" · ") + (parsed.bad.length ? ` · skipped ${parsed.bad.length} non-number cell(s)` : "") + (parsed.notes.length ? " · " + parsed.notes.join(" ") : "");
  if (groups.length < 2) { clearOut(); res.innerHTML = `<p class="warn">Need at least two groups (columns).</p>`; return; }
  let test = $("test").value; const chosen = test === "auto"; if (chosen) test = chooseTest(groups);
  if (!barsTouched) $("bars").value = RANK_TESTS.includes(test) ? "iqr" : "sd";
  const html = [], warns = checks(groups, test).concat(normalityWarnings(groups, test), (parsed.warns || []), parsed.bad.slice(0, 3).map(b => `Not a number, skipped: ${b}`));
  let comparisons = [], used = groups;
  try {
    html.push("<table><tr><th>Group</th><th>n</th><th>Mean</th><th>SD</th><th>SEM</th><th>Median</th><th>95% CI of mean</th></tr>");
    for (const g of groups) { const d = Stats.describe(g.values);
      html.push(`<tr><td>${esc(g.name)}</td><td>${d.n}</td><td>${fmt(d.mean)}</td><td>${fmt(d.sd)}</td><td>${fmt(d.sem)}</td><td>${fmt(d.median)}</td><td>${fmt(d.ci95[0])} to ${fmt(d.ci95[1])}</td></tr>`); }
    html.push("</table>");
    if ((test === "rmanova" || test === "friedman") && groups.length < 3) { warns.push("Repeated measures tests need 3 or more columns; with two, the paired test was used."); test = test === "rmanova" ? "paired" : "wilcoxon"; }
    if (test === "rmanova" || test === "friedman") {
      const rows = matchedRows(groups, warns), names = groups.map(g => g.name);
      if (rows.length < 3) throw new Error("need at least 3 subjects with a value in every column");
      if (test === "rmanova") {
        const a = Stats.rmAnova(rows), msS = a.ssSubjects / (a.n - 1), fS = msS / a.msError, pS = Stats.fUpper(fS, a.n - 1, a.df2);
        const pMain = a.epsilonGG !== undefined ? a.pGG : a.p;
        html.unshift(`<h2>Repeated measures one-way ANOVA${chosen ? "" : ""}</h2><div class="plain">${pMain < 0.05 ? "The conditions differ" : "No evidence that the conditions differ"} (F(${a.df1}, ${a.df2}) = ${fmt(a.F)}, ${fmtP(pMain)}${a.epsilonGG !== undefined ? `, Greenhouse-Geisser corrected, ε = ${fmt(a.epsilonGG, 3)}` : ""}; ${a.n} subjects).</div>`);
        html.push(`<table><tr><th>Source</th><th>SS</th><th>df</th><th>MS</th><th>F</th><th>P</th><th>% of total</th></tr>
          <tr><td>Conditions (treatment)</td><td>${fmt(a.ssTreat)}</td><td>${a.df1}</td><td>${fmt(a.msTreat)}</td><td>${fmt(a.F)}</td><td>${fmtP(a.p)} (sphericity assumed)</td><td>${fmt(a.pctTreat, 3)}%</td></tr>
          <tr><td>Subjects (matching)</td><td>${fmt(a.ssSubjects)}</td><td>${a.n - 1}</td><td>${fmt(msS)}</td><td>${fmt(fS)}</td><td>${fmtP(pS)}</td><td>${fmt(a.pctSubjects, 3)}%</td></tr>
          <tr><td>Residual</td><td>${fmt(a.ssError)}</td><td>${a.df2}</td><td>${fmt(a.msError)}</td><td></td><td></td><td></td></tr></table>`);
        if (a.epsilonGG !== undefined) html.push(`<table><tr><th>Sphericity</th><th>Value</th><th>P for conditions</th></tr>
          <tr><td>Greenhouse-Geisser ε</td><td>${fmt(a.epsilonGG, 4)}</td><td>${fmtP(a.pGG)}</td></tr>
          <tr><td>Huynh-Feldt ε</td><td>${fmt(a.epsilonHF, 4)}${a.epsilonHF > 1 ? " (used as 1)" : ""}</td><td>${fmtP(a.pHF)}</td></tr>
          <tr><td>Mauchly's test of sphericity</td><td>W = ${fmt(a.mauchly.W, 4)}</td><td>${fmtP(a.mauchly.p)}</td></tr></table>
          <p class="hint">Repeated measures ANOVA assumes the differences between every pair of conditions are equally variable (sphericity). The Greenhouse-Geisser correction protects against this not being true, so its P is the one reported above. ε = 1 means perfect sphericity.</p>`);
        html.push(`<p class="hint">Matching: ${pS < 0.05 ? "effective" : "not clearly effective"} (subjects differ consistently, ${fmtP(pS)}). ${pS < 0.05 ? "Pairing the measurements removed real between-subject variation." : "If the measurements are not really matched, an ordinary one-way ANOVA may be more appropriate."}</p>`);
      } else {
        const f = Stats.friedman(rows);
        html.unshift(`<h2>Friedman test</h2><div class="plain">${f.p < 0.05 ? "The conditions differ" : "No evidence that the conditions differ"} (Friedman statistic = ${fmt(f.Q)}, df = ${f.df}, ${fmtP(f.p)}; ${rows.length} subjects).</div>`);
      }
      const pw = Stats.pairwisePaired(rows, test === "rmanova" ? "t" : "w");
      if (test === "friedman" && rows.length < 6) warns.push(`With ${rows.length} subjects, the smallest P a Wilcoxon signed rank test can give is ${fmt(2 / 2 ** rows.length, 3)}, so no pair can reach P < 0.05 even when every subject changes the same way. Use more subjects, or the repeated measures ANOVA if the data are roughly normal.`);
      html.push(`<h2 style='margin-top:12px'>Multiple comparisons (${test === "rmanova" ? "paired t-tests" : "Wilcoxon signed rank tests"}, Holm-adjusted)</h2><table><tr><th>Comparison</th><th>Mean of differences</th><th>Unadjusted P</th><th>Adjusted P</th><th></th></tr>`);
      for (const c of pw.pairs) html.push(`<tr><td>${esc(names[c.j])} vs ${esc(names[c.i])}</td><td>${fmt(c.diff)}</td><td>${fmtP(c.pRaw).replace("P = ", "").replace("P ", "")}</td><td>${fmtP(c.p).replace("P = ", "").replace("P ", "")}</td><td>${stars(c.p)}</td></tr>`);
      html.push("</table>");
      comparisons = pw.pairs.filter(c => c.p < 0.05).map(c => ({ i: c.i, j: c.j, p: c.p }));
    } else if (test === "anova" || test === "kw") {
      if (test === "anova") {
        const t = Stats.tukeyHSD(groups.map(g => g.values)), a = t.anova;
        html.unshift(`<h2>One-way ANOVA${chosen ? " (chosen because you have " + groups.length + " groups)" : ""}</h2>
          <div class="plain">${a.p < 0.05 ? "At least one group mean differs from the others" : "No evidence that the group means differ"} (F(${a.dfb}, ${a.dfw}) = ${fmt(a.F)}, ${fmtP(a.p)}).</div>`);
        html.push("<h2 style='margin-top:12px'>Tukey multiple comparisons</h2><table><tr><th>Comparison</th><th>Mean diff.</th><th>95% CI</th><th>Adjusted P</th><th></th></tr>");
        for (const p of t.pairs) html.push(`<tr><td>${esc(groups[p.j].name)} vs ${esc(groups[p.i].name)}</td><td>${fmt(p.diff)}</td><td>${fmt(p.lwr)} to ${fmt(p.upr)}</td><td>${fmtP(p.p).replace("P = ", "").replace("P ", "")}</td><td>${stars(p.p)}</td></tr>`);
        html.push("</table>");
        comparisons = t.pairs.filter(p => p.p < 0.05);
      } else {
        const k = Stats.kruskalWallis(groups.map(g => g.values));
        html.unshift(`<h2>Kruskal-Wallis test</h2><div class="plain">${k.p < 0.05 ? "At least one group differs from the others" : "No evidence that the groups differ"} (H = ${fmt(k.H)}, df = ${k.df}, ${fmtP(k.p)}).</div>`);
        const dn = Stats.dunn(groups.map(g => g.values));
        html.push("<h2 style='margin-top:12px'>Dunn's multiple comparisons</h2><table><tr><th>Comparison</th><th>Mean rank diff.</th><th>z</th><th>Adjusted P</th><th></th></tr>");
        for (const p of dn.pairs) html.push(`<tr><td>${esc(groups[p.j].name)} vs ${esc(groups[p.i].name)}</td><td>${fmt(p.diffMeanRank)}</td><td>${fmt(p.z)}</td><td>${fmtP(p.p).replace("P = ", "").replace("P ", "")}</td><td>${stars(p.p)}</td></tr>`);
        html.push("</table><p class='hint'>P values adjusted for the number of comparisons (Bonferroni).</p>");
        comparisons = dn.pairs.filter(p => p.p < 0.05);
      }
    } else {
      if (groups.length > 2) warns.unshift("Only the first two columns were compared.");
      const [A, B] = groups; let av = A.values, bv = B.values; used = [A, B];
      if (test === "paired" || test === "wilcoxon") [av, bv] = pairedValues(A, B, warns, test === "paired" ? "paired test" : "Wilcoxon test");
      let plain, r;
      if (test === "mw" || test === "wilcoxon") {
        r = test === "mw" ? Stats.mannWhitney(bv, av) : Stats.wilcoxonSigned(bv, av);
        const stat = test === "mw" ? `U = ${fmt(Math.min(r.U, av.length * bv.length - r.U))}` : `sum of positive ranks = ${fmt(r.V)}`;
        plain = `${r.p < 0.05 ? "The groups differ significantly" : "No statistically significant difference"} (${stat}, ${fmtP(r.p)}; ${r.exact ? "exact P" : "normal approximation"}). Medians: ${esc(A.name)} ${fmt(Stats.describe(av).median)}, ${esc(B.name)} ${fmt(Stats.describe(bv).median)}.`;
      } else {
        const fn = { welch: Stats.tTestWelch, student: Stats.tTestStudent, paired: Stats.tTestPaired }[test];
        r = fn(bv, av);
        plain = `${r.p < 0.05 ? "The difference is statistically significant" : "No statistically significant difference"}: ${esc(B.name)} minus ${esc(A.name)} = ${fmt(r.diff)} (95% CI ${fmt(r.ci95[0])} to ${fmt(r.ci95[1])}), t(${fmt(r.df, 4)}) = ${fmt(r.t)}, ${fmtP(r.p)}.`;
      }
      html.unshift(`<h2>${TEST_NAMES[test]}${chosen ? " (chosen: 2 groups, Welch does not assume equal spread)" : ""}</h2><div class="plain">${plain}</div>`);
      comparisons = [{ i: 0, j: 1, p: r.p }];
    }
  } catch (e) { warns.push("Could not compute: " + e.message); }
  if (graphOpts().ylog && used.some(g => g.values.some(v => v <= 0))) warns.push("Log axis: zero and negative values cannot be placed on a log scale; they are drawn on the bottom edge. Use a linear axis, or transform the data first.");
  html.push(reviewerCheck(used, test, parsed, $("bars").value, $("points").checked, warns));
  res.innerHTML = html.join("");
  $("methods").textContent = methodsText(used, test, $("bars").value);
  $("rcode").textContent = rGroups(used, test);
  let matched = null; if (MATCHED.includes(test) || $("gstyle").value === "before") { try { matched = matchedRows(used, []); } catch (e) { } }
  if ($("gstyle").value === "before" && !matched) $("result").insertAdjacentHTML("beforeend", `<p class="warn">⚠ A before-after graph needs one column per condition with the same subjects in the same rows.</p>`);
  const ge = applyGroupEdits(used, comparisons, matched);
  lastSVG = drawChart(ge.groups, $("bars").value, $("points").checked, ge.comparisons, { ...graphOpts(), matched: ge.matched, colors: ge.colors });
  groupEditor(used, comparisons);
  $("figlegend").textContent = "Figure legend: " + legendText($("bars").value) + (comparisons.length ? " " + (graphOpts().pshow === "stars" ? "* P < 0.05, ** P < 0.01, *** P < 0.001, **** P < 0.0001." : "") : "");
  $("chart").innerHTML = lastSVG;
}

// ---------- per-group edits from the graph editor: order, colour, label, which brackets show ----------
// Stored in the hidden #gedit field as JSON keyed by the original column name, so share links and saved projects keep them.
const cmpKey = (a, b) => [a, b].sort().join(" | ");
function setGedit(fn) { const e = graphOpts().gedit; fn(e); $("gedit").value = JSON.stringify(e); }
function applyGroupEdits(groups, cmps, matched) {
  const e = graphOpts().gedit, names = groups.map(g => g.name), ord = e.order || [];
  const rank = i => { const k = ord.indexOf(names[i]); return k < 0 ? 1e6 + i : k; };
  const order = names.map((_, i) => i).sort((a, b) => rank(a) - rank(b)), inv = [];
  order.forEach((orig, pos) => (inv[orig] = pos));
  const hide = e.hide || [];
  return {
    order,
    groups: order.map(i => ({ ...groups[i], orig: names[i], name: (e.rename || {})[names[i]] || names[i] })),
    colors: order.map(i => { const c = (e.color || {})[names[i]]; return typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c) ? c : null; }),
    comparisons: cmps.filter(c => !hide.includes(cmpKey(names[c.i], names[c.j]))).map(c => { const a = inv[c.i], b = inv[c.j]; return { ...c, i: Math.min(a, b), j: Math.max(a, b) }; }),
    matched: matched && matched.map(r => order.map(i => r[i]))
  };
}
function groupEditor(groups, cmps) {
  const box = $("ggroups"); if (!box) return;
  const ge = applyGroupEdits(groups, cmps, null), e = graphOpts().gedit, o = graphOpts();
  const pal = i => ge.colors[i] || (o.palette === "mono" ? o.color : PALETTES[o.palette][i % PALETTES[o.palette].length]);
  const rows = ge.groups.map((g, i) => `<div class="row gerow"><input type="color" data-gc="${esc(g.orig)}" value="${pal(i)}" title="Colour of ${esc(g.orig)}">
    <input data-gr="${esc(g.orig)}" value="${esc(g.name)}" aria-label="Label for ${esc(g.orig)}" style="flex:1;min-width:6em">
    <button data-gm="-1" data-g="${esc(g.orig)}" title="Move left"${i ? "" : " disabled"}>←</button><button data-gm="1" data-g="${esc(g.orig)}" title="Move right"${i < ge.groups.length - 1 ? "" : " disabled"}>→</button></div>`);
  const names = groups.map(g => g.name), hide = e.hide || [];
  const brk = cmps.length ? `<div style="margin-top:6px"><b style="font-size:13px">Brackets shown</b> ${cmps.map(c => { const k = cmpKey(names[c.i], names[c.j]); return `<label class="row" style="display:inline-flex;font-weight:400;margin:0 10px 0 0"><input type="checkbox" data-gb="${esc(k)}"${hide.includes(k) ? "" : " checked"}> ${esc(names[c.j])} vs ${esc(names[c.i])} (${stars(c.p)})</label>`; }).join("")}</div>` : "";
  box.innerHTML = `<label style="margin-top:8px">Groups: order, colour and label <button id="greset" style="font-size:12px;padding:1px 8px">Reset</button></label>${rows.join("")}${brk}`;
  box.querySelectorAll("[data-gc]").forEach(el => (el.onchange = () => { setGedit(x => { x.color = x.color || {}; x.color[el.dataset.gc] = el.value; }); rerun(); }));
  box.querySelectorAll("[data-gr]").forEach(el => (el.onchange = () => { setGedit(x => { x.rename = x.rename || {}; if (el.value.trim() && el.value !== el.dataset.gr) x.rename[el.dataset.gr] = el.value; else delete x.rename[el.dataset.gr]; }); rerun(); }));
  box.querySelectorAll("[data-gm]").forEach(el => (el.onclick = () => { const cur = ge.groups.map(g => g.orig), i = cur.indexOf(el.dataset.g), j = i + +el.dataset.gm;
    [cur[i], cur[j]] = [cur[j], cur[i]]; setGedit(x => { x.order = cur; }); rerun(); }));
  box.querySelectorAll("[data-gb]").forEach(el => (el.onchange = () => { setGedit(x => { x.hide = (x.hide || []).filter(k => k !== el.dataset.gb); if (!el.checked) x.hide.push(el.dataset.gb); }); rerun(); }));
  $("greset").onclick = () => { $("gedit").value = "{}"; rerun(); };
}
// Click a label on any graph to edit it.
$("chart").addEventListener("click", ev => {
  const t = ev.target.closest && ev.target.closest("[data-edit]"); if (!t) return;
  const k = t.dataset.edit, v = prompt(k === "group" ? `Label for "${t.dataset.name}" (empty = original)` : "Edit text (empty = automatic)", t.textContent); if (v === null) return;
  if (k === "group") setGedit(x => { x.rename = x.rename || {}; if (v.trim() && v !== t.dataset.name) x.rename[t.dataset.name] = v; else delete x.rename[t.dataset.name]; });
  else $({ ytitle: "gytitle", xtitle: "gxtitle", title: "gtitle" }[k]).value = v;
  rerun();
});

// ---------- dose-response ----------
const DEXAMPLE = "Dose (M)\tRep 1\tRep 2\tRep 3\n1e-10\t98.2\t101.5\t99.0\n3e-10\t97.1\t95.8\t99.6\n1e-9\t93.0\t90.2\t95.1\n3e-9\t81.4\t84.9\t78.8\n" +
  "1e-8\t62.3\t58.7\t65.0\n3e-8\t38.9\t42.1\t35.6\n1e-7\t20.4\t17.8\t23.1\n3e-7\t9.7\t11.2\t8.1\n1e-6\t4.9\t6.3\t3.8\n0\t100.4\t99.1\t";
function parseDose(text, useLog) {
  const G = cleanGrid(text); if (G.error) return { error: G.error };
  const lines = G.rows;
  if (lines.length < 2) return { error: "Need a header row and rows of numbers." };
  const pts = [], rows = [], notes = [...G.notes, ...G.warns], noDose = []; let zero = 0;
  for (const c of lines.slice(1)) {
    const x0 = toNumber(c[0]);
    if (typeof x0 !== "number") { if (c[0] && c.slice(1).some(v => typeof toNumber(v) === "number")) noDose.push(c[0]); continue; }
    if (useLog && x0 <= 0) { zero++; continue; }
    const x = useLog ? Math.log10(x0) : x0, ys = c.slice(1).map(toNumber).filter(v => typeof v === "number");
    if (!ys.length) continue;
    rows.push({ x, ys }); ys.forEach(y => pts.push([x, y]));
  }
  if (zero) notes.push(`${zero} row(s) with dose 0 were left out: log(0) does not exist. Show the control separately or as a plateau.`);
  if (noDose.length) notes.push(`${noDose.length} row(s) without a dose number (${[...new Set(noDose)].slice(0, 3).map(v => `“${v}”`).join(", ")}) were left out of the curve. A vehicle control can be shown separately or entered as the lowest dose's plateau.`);
  return { rows, pts, notes };
}
function readUnknowns(fit, xs, useLog, warns) { // standard-curve interpolation of unknown samples
  const text = $("dunk").value.trim(); if (!text) return {};
  const dil = toNumber($("ddil").value), f = typeof dil === "number" && dil > 0 ? dil : 1, rows = [], points = [];
  const xmin = Math.min(...xs), xmax = Math.max(...xs), conc = x => (useLog ? Math.pow(10, x) : x) * f;
  for (const line of text.split(/\r?\n/).filter(l => l.trim())) {
    const c = line.split(/\t|;|,(?!\d)/).map(v => v.trim()), first = toNumber(c[0]), named = typeof first !== "number";
    const ys = c.slice(named ? 1 : 0).map(toNumber).filter(v => typeof v === "number"); if (!ys.length) continue;
    const name = named ? c[0] : `Sample ${rows.length + 1}`, m = Stats.mean(ys), cv = ys.length > 1 ? 100 * Math.sqrt(Stats.variance(ys)) / Math.abs(m) : NaN;
    const r = Stats.interpolate4pl(fit, m), flags = [];
    if (!Number.isFinite(r.x)) flags.push(`response ${r.reason}: cannot be read off the curve`);
    else { if (r.x < xmin || r.x > xmax) flags.push("outside the range of the standards (extrapolated, not reliable)"); points.push({ x: r.x, y: m }); }
    if (cv > 20) flags.push(`replicates differ by ${fmt(cv, 2)}% (CV)`);
    rows.push(`<tr><td>${esc(name)}</td><td>${ys.length}</td><td>${fmt(m)}</td><td>${Number.isFinite(cv) ? fmt(cv, 3) + "%" : ""}</td><td><b>${Number.isFinite(r.x) ? fmt(conc(r.x)) : "—"}</b></td><td>${flags.length ? "⚠ " + esc(flags.join("; ")) : "✓ within standards"}</td></tr>`);
  }
  if (!rows.length) return {};
  const nOut = rows.filter(r => r.includes("⚠")).length; if (nOut) warns.push(`${nOut} unknown sample(s) are flagged in the standard-curve table: re-measure noisy replicates, and dilute or concentrate samples that fall outside the standards.`);
  return { points, html: `<h2 style="margin-top:12px">Unknown samples read off the curve</h2><table><tr><th>Sample</th><th>Replicates</th><th>Mean response</th><th>CV</th><th>Concentration${f !== 1 ? ` (× ${fmt(f)} dilution)` : ""}</th><th>Check</th></tr>${rows.join("")}</table>
    <p class="hint">Concentration = the dose at which the fitted curve gives the sample's mean response, in the units of your standards. Only values between the lowest and highest standard are reliable.</p>` };
}
function drawDose(rows, fit, kind, useLog, unk = [], sec = null) {
  const W = 560, H = 380, L = 64, R = sec ? 160 : 20, T = 20, B = 56;
  const xs = rows.map(r => r.x).concat(sec ? sec.rows.map(r => r.x) : []), ys = rows.flatMap(r => r.ys).concat(sec ? sec.rows.flatMap(r => r.ys) : []);
  let xlo = Math.min(...xs), xhi = Math.max(...xs); const pad = (xhi - xlo) * 0.05 || 0.5; xlo -= pad; xhi += pad;
  const curve = []; for (let i = 0; i <= 200; i++) { const x = xlo + (xhi - xlo) * i / 200; curve.push([x, fit ? Stats.model4pl([fit.bottom, fit.top, fit.logEC50, fit.hill], x) : NaN]); }
  const curve2 = []; if (sec && sec.fit) for (let i = 0; i <= 200; i++) { const x = xlo + (xhi - xlo) * i / 200; curve2.push([x, Stats.model4pl([sec.fit.bottom, sec.fit.top, sec.fit.logEC50, sec.fit.hill], x)]); }
  const cy = curve.concat(curve2);
  let ylo = Math.min(0, ...ys, ...cy.map(c => c[1]).filter(Number.isFinite)), yhi = Math.max(...ys, ...cy.map(c => c[1]).filter(Number.isFinite));
  let yt = niceTicks(ylo, yhi); ylo = Math.min(ylo, yt[0]); yhi = Math.max(yhi, yt[yt.length - 1]); [ylo, yhi, yt] = userY(ylo, yhi, yt);
  const X = x => L + (W - L - R) * (x - xlo) / (xhi - xlo), Y = y => T + (H - T - B) * (1 - (y - ylo) / (yhi - ylo));
  const P = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif" font-size="13"><rect width="${W}" height="${H}" fill="#fff"/>`];
  P.push(`<line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#000" stroke-width="1.2"/><line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#000" stroke-width="1.2"/>`);
  for (const t of yt) P.push(`<line x1="${L - 5}" y1="${Y(t)}" x2="${L}" y2="${Y(t)}" stroke="#000"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`);
  const SUP = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  const xt = useLog ? Array.from({ length: Math.floor(xhi) - Math.ceil(xlo) + 1 }, (_, i) => Math.ceil(xlo) + i) : niceTicks(xlo, xhi);
  for (const t of xt) { const lab = useLog ? "10" + String(t).split("").map(ch => SUP[ch] || ch).join("") : t;
    P.push(`<line x1="${X(t)}" y1="${H - B}" x2="${X(t)}" y2="${H - B + 5}" stroke="#000"/><text x="${X(t)}" y="${H - B + 20}" text-anchor="middle">${lab}</text>`); }
  P.push(clipOpen(L, T, W - R, H - B));
  if (fit) P.push(`<polyline fill="none" stroke="#2457c5" stroke-width="2" points="${curve.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}"/>`);
  for (const r of rows) {
    if (kind === "all") r.ys.forEach(y => P.push(`<circle cx="${X(r.x)}" cy="${Y(y)}" r="3.4" fill="#222" fill-opacity="0.75"/>`));
    else { const d = Stats.describe(r.ys.length > 1 ? r.ys : [r.ys[0], r.ys[0]]), h = r.ys.length > 1 ? (kind === "sd" ? d.sd : d.sem) : 0;
      if (h > 0) P.push(`<line x1="${X(r.x)}" y1="${Y(d.mean - h)}" x2="${X(r.x)}" y2="${Y(d.mean + h)}" stroke="#000"/><line x1="${X(r.x) - 4}" y1="${Y(d.mean - h)}" x2="${X(r.x) + 4}" y2="${Y(d.mean - h)}" stroke="#000"/><line x1="${X(r.x) - 4}" y1="${Y(d.mean + h)}" x2="${X(r.x) + 4}" y2="${Y(d.mean + h)}" stroke="#000"/>`);
      P.push(`<circle cx="${X(r.x)}" cy="${Y(d.mean)}" r="4" fill="#222"/>`); }
  }
  if (sec) { const c2 = "#D55E00";
    if (sec.fit) P.push(`<polyline fill="none" stroke="${c2}" stroke-width="2" points="${curve2.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}"/>`);
    for (const r of sec.rows) { if (kind === "all") r.ys.forEach(y => P.push(`<rect x="${X(r.x) - 3.2}" y="${Y(y) - 3.2}" width="6.4" height="6.4" fill="${c2}" fill-opacity="0.8"/>`));
      else { const dd = Stats.describe(r.ys.length > 1 ? r.ys : [r.ys[0], r.ys[0]]), h = r.ys.length > 1 ? (kind === "sd" ? dd.sd : dd.sem) : 0;
        if (h > 0) P.push(`<path d="M${X(r.x)} ${Y(dd.mean - h)} V${Y(dd.mean + h)} M${X(r.x) - 4} ${Y(dd.mean - h)} h8 M${X(r.x) - 4} ${Y(dd.mean + h)} h8" stroke="${c2}" fill="none"/>`);
        P.push(`<rect x="${X(r.x) - 4}" y="${Y(dd.mean) - 4}" width="8" height="8" fill="${c2}"/>`); } }
    sec.legend = true; }
  for (const u of unk) if (u.x >= xlo && u.x <= xhi) P.push(`<path d="M${X(u.x)} ${Y(u.y) - 6} l6 6 l-6 6 l-6 -6 z" fill="#fff" stroke="#c0392b" stroke-width="1.8"/><line x1="${X(u.x)}" y1="${Y(u.y) + 6}" x2="${X(u.x)}" y2="${H - B}" stroke="#c0392b" stroke-dasharray="3 3" stroke-opacity="0.6"/>`);
  P.push(clipClose());
  if (sec) P.push(`<line x1="${W - R + 10}" y1="${T + 12}" x2="${W - R + 30}" y2="${T + 12}" stroke="#2457c5" stroke-width="2.5"/><circle cx="${W - R + 20}" cy="${T + 12}" r="3.4" fill="#222"/><text x="${W - R + 36}" y="${T + 16}">${esc(sec.names[0])}</text>
    <line x1="${W - R + 10}" y1="${T + 32}" x2="${W - R + 30}" y2="${T + 32}" stroke="#D55E00" stroke-width="2.5"/><rect x="${W - R + 16.8}" y="${T + 28.8}" width="6.4" height="6.4" fill="#D55E00"/><text x="${W - R + 36}" y="${T + 36}">${esc(sec.names[1])}</text>`);
  P.push(`<text data-edit="xtitle" x="${(L + W - R) / 2}" y="${H - 12}" text-anchor="middle" fill="#444">${esc(graphOpts().xtitle || (useLog ? "Dose (log scale)" : "X"))}</text></svg>`);
  return P.join("");
}
function runDose() {
  const useLog = $("dlog").checked, d = parseDose($("ddata").value, useLog), res = $("result");
  if (d.error) { clearOut(); res.innerHTML = `<p class="warn">${esc(d.error)}</p>`; return; }
  $("dparsed").textContent = `${d.rows.length} doses, ${d.pts.length} points`;
  const warns = [...d.notes]; let fit = null, unknowns = {}; const html = [];
  if (d.rows.length < 5) warns.push("A 4-parameter curve needs at least 5 different doses to be meaningful.");
  try {
    fit = Stats.fit4pl(d.pts.map(p => p[0]), d.pts.map(p => p[1]));
    const ys = d.pts.map(p => p[1]), my = Stats.mean(ys), sst = ys.reduce((s, y) => s + (y - my) ** 2, 0), r2 = 1 - fit.ssr / sst;
    const ec = v => fmt(Math.pow(10, v));
    html.push(`<h2>Dose-response curve: 4-parameter logistic fit</h2>
      <div class="plain">Half-maximal dose (EC50/IC50) = <b>${ec(fit.logEC50)}</b> (95% CI ${ec(fit.logEC50_ci95[0])} to ${ec(fit.logEC50_ci95[1])})${useLog ? "" : ", assuming X is log10 of the dose"}. Hill slope ${fmt(fit.hill)}; R² = ${fmt(r2)}.</div>
      <table><tr><th>Parameter</th><th>Best fit</th><th>Std. error</th><th>95% CI</th></tr>
      ${[["Bottom", "bottom"], ["Top", "top"], ["LogEC50", "logEC50"], ["Hill slope", "hill"]].map(([n, k]) => `<tr><td>${n}</td><td>${fmt(fit[k])}</td><td>${fmt(fit[k + "_se"])}</td><td>${fmt(fit[k + "_ci95"][0])} to ${fmt(fit[k + "_ci95"][1])}</td></tr>`).join("")}
      <tr><td>Degrees of freedom</td><td>${fit.df}</td><td></td><td></td></tr><tr><td>Sum of squares</td><td>${fmt(fit.ssr)}</td><td></td><td></td></tr></table>`);
    const xs = d.rows.map(r => r.x);
    unknowns = readUnknowns(fit, xs, useLog, warns);
    if (unknowns.html) html.push(unknowns.html);
    if (fit.logEC50 < Math.min(...xs) || fit.logEC50 > Math.max(...xs)) warns.push("The EC50 lies outside the doses you tested; its value is an extrapolation and not reliable.");
    if (fit.logEC50_ci95[1] - fit.logEC50_ci95[0] > 2) warns.push("The EC50 confidence interval spans more than 100-fold: the data do not pin it down. More doses around the middle of the curve would help.");
  } catch (e) { warns.push("The curve could not be fitted: " + e.message); }
  let sec = null, cmp = null;
  if ($("dcmp") && $("dcmp").value.trim() && fit) {
    const d2 = parseDose($("dcmp").value, useLog), nm = [$("dname1").value.trim() || "Curve A", $("dname2").value.trim() || "Curve B"];
    if (d2.error) warns.push("Second curve: " + d2.error);
    else { sec = { rows: d2.rows, fit: null, names: nm, pts: d2.pts };
      try { cmp = Stats.compare4pl(d.pts.map(p => p[0]), d.pts.map(p => p[1]), d2.pts.map(p => p[0]), d2.pts.map(p => p[1])); sec.fit = cmp.fit2;
        const e = cmp.ec50, ec = v => fmt(Math.pow(10, v)), ratio = Math.pow(10, e.logRatio);
        html.push(`<h2 style="margin-top:12px">Comparing two curves: ${esc(nm[0])} vs ${esc(nm[1])}</h2>
          <div class="plain">${e.p < 0.05 ? "The EC50 differs between the curves" : "No evidence that the EC50 differs"}: ${esc(nm[1])} / ${esc(nm[0])} EC50 ratio = ${fmt(ratio)} (EC50 ${ec(cmp.fit1.logEC50)} vs ${ec(cmp.fit2.logEC50)}); F(1, ${e.df2}) = ${fmt(e.F)}, ${fmtP(e.p)}.</div>
          <table><tr><th>Question (extra sum-of-squares F test)</th><th>Simpler model</th><th>F</th><th>DFn, DFd</th><th>P</th></tr>
          <tr><td>Is LogEC50 the same for both curves?</td><td>one shared LogEC50 (shared value ${fmt(e.sharedLogEC50)})</td><td>${fmt(e.F)}</td><td>${e.df1}, ${e.df2}</td><td>${fmtP(e.p)}</td></tr>
          <tr><td>Does one curve fit both data sets?</td><td>all four parameters shared</td><td>${fmt(cmp.whole.F)}</td><td>${cmp.whole.df1}, ${cmp.whole.df2}</td><td>${fmtP(cmp.whole.p)}</td></tr></table>
          <table style="margin-top:8px"><tr><th>Parameter</th><th>${esc(nm[0])}</th><th>${esc(nm[1])}</th></tr>
          ${[["Bottom", "bottom"], ["Top", "top"], ["LogEC50", "logEC50"], ["Hill slope", "hill"]].map(([n, k]) => `<tr><td>${n}</td><td>${fmt(cmp.fit1[k])}</td><td>${fmt(cmp.fit2[k])}</td></tr>`).join("")}
          <tr><td>EC50</td><td>${ec(cmp.fit1.logEC50)}</td><td>${ec(cmp.fit2.logEC50)}</td></tr></table>
          <p class="hint">The F test asks whether forcing the curves to share a parameter makes the fit worse than chance would explain. Both curves are fitted to every replicate value.</p>`);
      } catch (err) { warns.push("The two curves could not be compared: " + err.message); }
    }
  }
  if (warns.length) html.push(`<div class="warn" style="margin-top:10px">${warns.map(w => "⚠ " + esc(w)).join("<br>")}</div>`);
  res.innerHTML = html.join("");
  $("rcode").textContent = ["# Reproduces the 4PL fit above (base R)", `x <- ${rvec(d.pts.map(p => p[0]))}  # ${useLog ? "log10(dose)" : "X"}`, `y <- ${rvec(d.pts.map(p => p[1]))}`,
    fit ? `fit <- nls(y ~ b + (t - b) / (1 + 10^((l - x) * h)), start = list(b = ${fmt(fit.bottom, 6)}, t = ${fmt(fit.top, 6)}, l = ${fmt(fit.logEC50, 6)}, h = ${fmt(fit.hill, 6)}))` : "# fit failed", "summary(fit)", "10^coef(fit)[\"l\"]  # EC50", ...(unknowns.points && unknowns.points.length ? ["# Standard curve: dose at which the curve reaches response y (mean of the replicates)", "cf <- coef(fit); dose_at <- function(y) cf[[\"l\"]] - log10((cf[[\"t\"]] - cf[[\"b\"]]) / (y - cf[[\"b\"]]) - 1) / cf[[\"h\"]]", `${$("dlog").checked ? "10^" : ""}dose_at(c(${unknowns.points.map(u => u.y).join(", ")}))${(toNumber($("ddil").value) || 1) !== 1 ? ` * ${toNumber($("ddil").value)}  # dilution` : ""}`] : [])].join("\n");
  $("methods").textContent = `Dose-response data were fitted with a four-parameter logistic model, Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) x HillSlope)), with X = log10(dose), by least squares on all replicate values. EC50 values are reported with 95% confidence intervals. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
  if (cmp) { const x2 = sec.pts.map(p => p[0]), y2 = sec.pts.map(p => p[1]);
    $("rcode").textContent += ["", "", "# Compare with the second curve (extra sum-of-squares F test)", `x2 <- ${rvec(x2)}`, `y2 <- ${rvec(y2)}`,
      `fit2 <- nls(y2 ~ b + (t - b) / (1 + 10^((l - x2) * h)), start = list(b = ${fmt(cmp.fit2.bottom, 6)}, t = ${fmt(cmp.fit2.top, 6)}, l = ${fmt(cmp.fit2.logEC50, 6)}, h = ${fmt(cmp.fit2.hill, 6)}))`,
      "X <- c(x, x2); Y <- c(y, y2); k <- rep(1:2, c(length(x), length(x2)))",
      `sep <- nls(Y ~ b[k] + (t[k] - b[k]) / (1 + 10^((l[k] - X) * h[k])), start = list(b = c(${fmt(cmp.fit1.bottom, 6)}, ${fmt(cmp.fit2.bottom, 6)}), t = c(${fmt(cmp.fit1.top, 6)}, ${fmt(cmp.fit2.top, 6)}), l = c(${fmt(cmp.fit1.logEC50, 6)}, ${fmt(cmp.fit2.logEC50, 6)}), h = c(${fmt(cmp.fit1.hill, 6)}, ${fmt(cmp.fit2.hill, 6)})))`,
      `shared <- nls(Y ~ b[k] + (t[k] - b[k]) / (1 + 10^((l - X) * h[k])), start = list(b = c(${fmt(cmp.fit1.bottom, 6)}, ${fmt(cmp.fit2.bottom, 6)}), t = c(${fmt(cmp.fit1.top, 6)}, ${fmt(cmp.fit2.top, 6)}), l = ${fmt(cmp.ec50.sharedLogEC50, 6)}, h = c(${fmt(cmp.fit1.hill, 6)}, ${fmt(cmp.fit2.hill, 6)})))`,
      "anova(shared, sep)  # is LogEC50 the same?",
      "one <- nls(Y ~ b + (t - b) / (1 + 10^((l - X) * h)), start = as.list(coef(fit)))",
      "anova(one, sep)  # does one curve fit both?"].join("\n");
    $("methods").textContent = $("methods").textContent.replace(" Analyses were performed", " The two curves were compared by the extra sum-of-squares F test: separate fits versus fits sharing LogEC50 (and versus one curve for both data sets). Analyses were performed"); }
  lastSVG = drawDose(d.rows, fit, $("dbars").value, useLog, unknowns.points || [], sec && sec.fit ? sec : null);
  showChart();
}

// ---------- wiring ----------
function download(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
$("svg").onclick = () => lastSVG && download("graph.svg", new Blob([lastSVG], { type: "image/svg+xml" }));
$("png").onclick = () => {
  if (!lastSVG) return;
  // physical size: width in mm if set, else screen pixels at 96 per inch; then render at the chosen dpi
  const vb = lastSVG.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/), wAttr = lastSVG.match(/<svg[^>]* width="([\d.]+)(mm)?"/);
  const vw = +vb[1], vh = +vb[2], inches = wAttr[2] ? +wAttr[1] / 25.4 : +wAttr[1] / 96, dpi = +($("gdpi") ? $("gdpi").value : 300);
  const pw = Math.round(inches * dpi), ph = Math.round(pw * vh / vw), img = new Image();
  img.onload = () => { const c = document.createElement("canvas"); c.width = pw; c.height = ph; const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, pw, ph); g.drawImage(img, 0, 0, pw, ph);
    c.toBlob(b => download(`graph_${dpi}dpi.png`, b)); };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(lastSVG);
};
let mode = "groups";
function setMode(m) {
  mode = m; $("panelGroups").classList.toggle("hidden", m !== "groups"); $("panelDose").classList.toggle("hidden", m !== "dose");
  $("tabGroups").classList.toggle("on", m === "groups"); $("tabDose").classList.toggle("on", m === "dose");
  m === "groups" ? run() : runDose();
}
$("tabGroups").onclick = () => setMode("groups"); $("tabDose").onclick = () => setMode("dose");
$("run").onclick = run; $("drun").onclick = runDose;
$("example").onclick = () => { $("data").value = EXAMPLE; run(); };
$("dexample").onclick = () => { $("ddata").value = DEXAMPLE; runDose(); };
["test", "points", "gstyle"].forEach(id => $(id).onchange = run);
const rerun = () => (typeof MODES !== "undefined" ? MODES[mode][2]() : run());
["gpal", "gcolor", "gwidth", "gfont", "gpoint", "gaspect", "gzero", "gpshow", "gymin", "gymax", "gystep", "gylog"].forEach(id => $(id).onchange = rerun);
["gytitle", "gtitle", "gxtitle"].forEach(id => $(id).oninput = rerun);
$("gcolor").oninput = () => { $("gpal").value = "mono"; rerun(); };
$("bars").onchange = () => { barsTouched = true; run(); };
["dlog", "dbars", "dunk", "ddil", "dcmp", "dname1", "dname2"].forEach(id => $(id).onchange = runDose);
const DEXAMPLE2 = "Dose (M)\tRep 1\tRep 2\tRep 3\n1e-10\t99.5\t100.8\t98.7\n3e-10\t98.0\t99.1\t97.2\n1e-9\t96.1\t94.3\t97.9\n3e-9\t92.2\t89.6\t94.8\n" +
  "1e-8\t80.3\t83.7\t78.1\n3e-8\t60.9\t57.4\t64.2\n1e-7\t37.5\t41.0\t34.6\n3e-7\t19.8\t17.1\t22.6\n1e-6\t9.9\t11.6\t8.4\n0\t100.9\t99.4\t";
$("dcmpex").onclick = () => { $("ddata").value = DEXAMPLE; $("dcmp").value = DEXAMPLE2; $("dname1").value = "Drug"; $("dname2").value = "Drug + inhibitor"; runDose(); };
// every tab starts with an empty sheet; examples are one click away ("Load example", or the start screen)
