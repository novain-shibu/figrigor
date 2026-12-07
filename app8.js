// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Data tools: an editable table view for every tab's data box, and transforms for Compare groups
// (% of control, fold change, subtract control, log, average technical replicates). All local; nothing is sent.

// ---------- shared grid helpers ----------
function gridFromText(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  if (!lines.length) return [[""]];
  const sep = detectSep(lines.filter(l => l.trim() !== ""));
  return lines.map(l => splitLine(l, sep));
}
function gridToText(rows) {
  const w = Math.max(1, ...rows.map(r => r.length));
  return rows.map(r => Array.from({ length: w }, (_, j) => String(r[j] ?? "").replace(/[\t\n]/g, " ")).join("\t").replace(/\t+$/, "")).join("\n");
}
const fmtCell = v => String(Number(v.toPrecision(10)));

// ---------- editable table view ----------
const GRID_MAX = 4000; // cells; bigger tables stay in text view so the page stays fast
function addGridView(boxId) {
  const ta = $(boxId); if (!ta || ta.dataset.grid) return; ta.dataset.grid = "1";
  const bar = document.createElement("div"); bar.className = "row gridbar";
  bar.innerHTML = `<button data-act="toggle">Edit as table</button><span class="gridtools hidden">
    <button data-act="addrow">+ Row</button><button data-act="addcol">+ Column</button>
    <button data-act="delrow" title="Delete the row of the selected cell">− Row</button><button data-act="delcol" title="Delete the column of the selected cell">− Column</button>
    <button data-act="undo" title="Undo the last table edit">Undo</button></span><span class="hint gridnote" style="margin:0"></span>`;
  const wrap = document.createElement("div"); wrap.className = "gridwrap hidden";
  ta.parentNode.insertBefore(bar, ta); ta.parentNode.insertBefore(wrap, ta.nextSibling);
  let rows = null, cur = [0, 0], history = [], timer = null;
  const tools = bar.querySelector(".gridtools"), note = bar.querySelector(".gridnote"), tog = bar.querySelector('[data-act="toggle"]');
  const rerunSoon = () => { clearTimeout(timer); timer = setTimeout(() => { if (DATA_BOX[mode] === boxId) MODES[mode][2](); }, 350); };
  const commit = (rerunNow) => { ta.value = gridToText(rows); if (rerunNow) rerunSoon(); };
  const snapshot = () => { history.push(JSON.stringify(rows)); if (history.length > 50) history.shift(); };
  function render(focus) {
    const w = Math.max(1, ...rows.map(r => r.length)), colName = j => { let s = ""; j++; while (j) { s = String.fromCharCode(65 + (j - 1) % 26) + s; j = Math.floor((j - 1) / 26); } return s; };
    const h = [`<table class="grid"><tr><th></th>${Array.from({ length: w }, (_, j) => `<th>${colName(j)}</th>`).join("")}</tr>`];
    rows.forEach((r, i) => h.push(`<tr><th>${i === 0 ? "names" : i}</th>${Array.from({ length: w }, (_, j) => `<td><input data-i="${i}" data-j="${j}" value="${esc(r[j] ?? "")}" aria-label="Row ${i === 0 ? "of names" : i}, column ${colName(j)}"${i === 0 ? ' class="ghead"' : ""}></td>`).join("")}</tr>`));
    wrap.innerHTML = h.join("") + "</table>";
    if (focus) { const el = wrap.querySelector(`input[data-i="${focus[0]}"][data-j="${focus[1]}"]`); if (el) el.focus(); }
  }
  function open() {
    rows = gridFromText(ta.value); const cells = rows.reduce((a, r) => a + r.length, 0);
    if (cells > GRID_MAX) { note.textContent = `This table has ${cells} cells; it stays in text view so the page stays fast.`; return; }
    history = []; note.textContent = "First row = names. Paste a block from Excel into any cell."; render();
    ta.classList.add("hidden"); wrap.classList.remove("hidden"); tools.classList.remove("hidden"); tog.textContent = "Edit as text";
  }
  function close() { ta.classList.remove("hidden"); wrap.classList.add("hidden"); tools.classList.add("hidden"); tog.textContent = "Edit as table"; note.textContent = ""; }
  bar.onclick = ev => {
    const a = ev.target.dataset && ev.target.dataset.act; if (!a) return;
    if (a === "toggle") return wrap.classList.contains("hidden") ? open() : close();
    const w = Math.max(1, ...rows.map(r => r.length));
    if (a === "undo") { if (!history.length) return; rows = JSON.parse(history.pop()); render(); return commit(true); }
    snapshot();
    if (a === "addrow") rows.push(Array(w).fill(""));
    if (a === "addcol") rows.forEach((r, i) => { while (r.length < w) r.push(""); r.push(i === 0 ? `Group ${w + 1}` : ""); });
    if (a === "delrow" && rows.length > 1) rows.splice(cur[0], 1);
    if (a === "delcol" && w > 1) rows.forEach(r => r.splice(cur[1], 1));
    render(); commit(true);
  };
  let editing = null; // snapshot once per cell edit, at its first keystroke
  wrap.addEventListener("focusin", e => { const t = e.target; if (t.dataset.i !== undefined) { cur = [+t.dataset.i, +t.dataset.j]; editing = null; } });
  wrap.addEventListener("input", e => { const t = e.target; const i = +t.dataset.i, j = +t.dataset.j;
    if (editing !== i + "," + j) { const was = rows.map(r => r.slice()); was[i][j] = t.defaultValue; history.push(JSON.stringify(was)); editing = i + "," + j; } while (rows[i].length <= j) rows[i].push(""); rows[i][j] = t.value; commit(true); });
  wrap.addEventListener("keydown", e => {
    const t = e.target; if (t.dataset.i === undefined) return; const i = +t.dataset.i, j = +t.dataset.j;
    const go = (a, b) => { const el = wrap.querySelector(`input[data-i="${a}"][data-j="${b}"]`); if (el) { el.focus(); el.select(); } return !!el; };
    if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); if (!go(i + 1, j) && e.key === "Enter") { snapshot(); rows.push(Array(Math.max(...rows.map(r => r.length))).fill("")); render([i + 1, j]); commit(false); } }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(i - 1, j); }
  });
  wrap.addEventListener("paste", e => {
    const t = e.target; if (t.dataset.i === undefined) return; const txt = (e.clipboardData || window.clipboardData).getData("text");
    if (!/[\t\n]/.test(txt.trim())) return; e.preventDefault(); snapshot();
    const block = gridFromText(txt), i0 = +t.dataset.i, j0 = +t.dataset.j;
    block.forEach((r, a) => r.forEach((v, b) => { while (rows.length <= i0 + a) rows.push([]); const row = rows[i0 + a]; while (row.length <= j0 + b) row.push(""); row[j0 + b] = v; }));
    render([i0, j0]); commit(true);
  });
  // when the text changes from elsewhere (example, file, share link), refresh an open table
  const refresh = () => { if (!wrap.classList.contains("hidden") && document.activeElement && !wrap.contains(document.activeElement)) { rows = gridFromText(ta.value); render(); } };
  ta.addEventListener("input", refresh);
  return { refresh };
}
const GRIDS = {};
for (const id of Object.values(DATA_BOX)) GRIDS[id] = addGridView(id);
// examples, files and share links set .value without an input event: refresh open tables after every run
for (const k of Object.keys(MODES)) { const f = MODES[k][2]; MODES[k][2] = function () { const r = f.apply(this, arguments); const g = GRIDS[DATA_BOX[k]]; if (g) g.refresh(); return r; }; }

// ---------- transforms (Compare groups) ----------
// Returns { rows, desc } or { error }. Works on the raw table so row labels and replicate sub-columns are kept.
function transformGroups(text, op, control, n) {
  const rows = gridFromText(text); if (rows.length < 2) return { error: "Paste data first." };
  const w = Math.max(...rows.map(r => r.length)), body = rows.slice(1);
  const labelCol = body.filter(r => r[0] && toNumber(r[0]) === undefined).length >= Math.max(1, body.length / 2) && w > 1 ? 1 : 0;
  const owner = []; let last = -1; // column -> group name (empty header continues the previous group)
  for (let j = labelCol; j < w; j++) { const h = (rows[0][j] || "").trim(); if (h || last < 0) last = j; owner[j] = (rows[0][last] || "").trim() || `Group ${j + 1 - labelCol}`; }
  const vals = j => body.map(r => toNumber(r[j] ?? "")).filter(v => typeof v === "number");
  const out = rows.map(r => r.slice()); let skipped = 0;
  if (op === "avg") {
    if (!(n >= 2)) return { error: "Say how many technical replicates to average (2 or more)." };
    const res = [rows[0].slice()], nb = Math.ceil(body.length / n);
    for (let b = 0; b < nb; b++) { const blk = body.slice(b * n, b * n + n), r = [];
      for (let j = 0; j < w; j++) { if (j < labelCol) { r.push(blk[0][j] ?? ""); continue; } const v = blk.map(x => toNumber(x[j] ?? "")).filter(x => typeof x === "number"); r.push(v.length ? fmtCell(v.reduce((a, c) => a + c, 0) / v.length) : ""); }
      res.push(r); }
    return { rows: res, desc: `technical replicates were averaged in consecutive sets of ${n} (each average counts as one value)` };
  }
  let ref = null;
  if (["pct", "fold", "sub"].includes(op)) {
    const cv = []; for (let j = labelCol; j < w; j++) if (owner[j] === control) cv.push(...vals(j));
    if (!cv.length) return { error: `No numbers found for the control group "${control}".` };
    ref = cv.reduce((a, c) => a + c, 0) / cv.length;
    if ((op === "pct" || op === "fold") && ref === 0) return { error: "The control mean is 0, so values cannot be expressed relative to it." };
  }
  const f = { pct: v => 100 * v / ref, fold: v => v / ref, sub: v => v - ref, log10: v => (v > 0 ? Math.log10(v) : NaN), ln: v => (v > 0 ? Math.log(v) : NaN) }[op];
  for (let i = 1; i < out.length; i++) for (let j = labelCol; j < w; j++) {
    const v = toNumber(out[i][j] ?? ""); if (typeof v !== "number") continue; const y = f(v);
    if (Number.isFinite(y)) out[i][j] = fmtCell(y); else { out[i][j] = ""; skipped++; }
  }
  const desc = { pct: `values were expressed as a percentage of the mean of the ${control} group (${fmtCell(ref)})`, fold: `values were expressed as fold change relative to the mean of the ${control} group (${fmtCell(ref)})`,
    sub: `the mean of the ${control} group (${fmtCell(ref)}) was subtracted from every value`, log10: "values were log10-transformed", ln: "values were natural-log-transformed" }[op];
  return { rows: out, desc, skipped };
}
(function () {
  const anchor = $("parsed"); if (!anchor) return;
  const d = document.createElement("details"); d.id = "transform"; d.style.margin = "6px 0";
  d.innerHTML = `<summary>Transform data: % of control, fold change, log, average technical replicates</summary>
    <div class="row" style="margin-top:6px;gap:8px;flex-wrap:wrap">
      <select id="trop" aria-label="Transform"><option value="pct">% of control mean</option><option value="fold">Fold change vs control mean</option><option value="sub">Subtract control mean</option>
        <option value="log10">log10</option><option value="ln">Natural log (ln)</option><option value="avg">Average technical replicates</option></select>
      <span id="trctlw"><label for="trctl" style="display:inline;margin:0;font-weight:400">Control</label> <select id="trctl"></select></span>
      <span id="trnw" class="hidden"><label for="trn" style="display:inline;margin:0;font-weight:400">Values per sample</label> <input id="trn" type="number" min="2" value="3" style="width:4em"></span>
      <button id="trapply">Apply</button><button id="trundo" disabled>Undo</button></div>
    <p class="hint" id="trnote">Changes the numbers in the box above (you can undo). The control group itself becomes mean 100% and keeps its spread. The step is added to the methods text.</p>`;
  anchor.parentNode.insertBefore(d, anchor.nextSibling);
  const hidden = document.createElement("input"); hidden.type = "hidden"; hidden.id = "dtrans"; d.appendChild(hidden);
  let undo = [];
  const fillCtl = () => { const g = parse($("data").value); const names = g.groups ? g.groups.map(x => x.name) : []; const keep = $("trctl").value;
    $("trctl").innerHTML = names.map(nm => `<option${nm === keep ? " selected" : ""}>${esc(nm)}</option>`).join(""); };
  const showOpts = () => { const op = $("trop").value; $("trctlw").classList.toggle("hidden", !["pct", "fold", "sub"].includes(op)); $("trnw").classList.toggle("hidden", op !== "avg"); };
  d.addEventListener("toggle", () => { if (d.open) fillCtl(); });
  // refill after every analysis too, so the list is never empty when the box was opened before the data arrived
  new MutationObserver(() => { if (d.open && document.activeElement !== $("trctl")) fillCtl(); }).observe($("result"), { childList: true });
  $("trctl").style.minWidth = "9em"; $("trop").onchange = showOpts; $("trctl").onfocus = fillCtl;
  $("trapply").onclick = () => {
    const r = transformGroups($("data").value, $("trop").value, $("trctl").value, +$("trn").value);
    if (r.error) { $("trnote").textContent = "⚠ " + r.error; return; }
    undo.push([$("data").value, $("dtrans").value]); $("trundo").disabled = false;
    $("data").value = gridToText(r.rows); $("dtrans").value = ($("dtrans").value ? $("dtrans").value + "; then " : "") + r.desc;
    $("trnote").textContent = `Done: ${r.desc}.` + (r.skipped ? ` ${r.skipped} value(s) of zero or below were left empty (no logarithm).` : "");
    MODES.groups[2](); fillCtl();
  };
  $("trundo").onclick = () => { const u = undo.pop(); if (!u) return; [$("data").value, $("dtrans").value] = u; $("trundo").disabled = !undo.length; $("trnote").textContent = "Undone."; MODES.groups[2](); fillCtl(); };
  // typing new data by hand means the transform note no longer applies
  $("data").addEventListener("input", () => { $("dtrans").value = ""; undo = []; $("trundo").disabled = true; });
  const ex = $("example"); if (ex) ex.addEventListener("click", () => { $("dtrans").value = ""; undo = []; $("trundo").disabled = true; }, true);
  // methods text: state the transform
  const m = $("methods");
  const stamp = () => { const t = $("dtrans").value; if (mode !== "groups" || !t || m.textContent.includes("Before analysis,")) return; m.textContent = `Before analysis, ${t}. ` + m.textContent; };
  new MutationObserver(stamp).observe(m, { childList: true, characterData: true, subtree: true });
})();

// ---------- copy any results table to Excel / Word ----------
(function () {
  const res = $("result"); if (!res) return;
  // a group name from someone else's link could start with "=" and run as a formula when pasted into a spreadsheet:
  // such text gets a leading apostrophe, which spreadsheets read as "this is text" (numbers like -1.5 are left alone)
  const safe = x => /^[=@\t\r]/.test(x) || (/^[+\-]/.test(x) && /[=(!|]/.test(x)) ? "'" + x : x;
  const tsv = t => [...t.rows].map(r => [...r.cells].map(c => safe(c.innerText.replace(/\s+/g, " ").trim())).join("\t")).join("\n");
  async function copyTable(t, btn) {
    const tc = t.cloneNode(true); tc.querySelectorAll("td, th").forEach(c => { const x = c.textContent.trim(), y = safe(x); if (y !== x) c.textContent = y; });
    const text = tsv(t), html = `<table border="1" style="border-collapse:collapse">${tc.innerHTML}</table>`;
    // rich copy (table + text) first; some browsers refuse it but allow plain text, which Excel still splits into columns
    const rich = () => window.ClipboardItem ? navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]) : Promise.reject();
    try {
      await rich().catch(() => navigator.clipboard.writeText(text));
      btn.textContent = "Copied";
    } catch (e) { // clipboard blocked (e.g. some file:// pages): select the table so the user can copy it
      const r = document.createRange(); r.selectNode(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const ua = navigator.userAgent, mac = /Mac/.test(navigator.platform || ua), touch = navigator.maxTouchPoints > 1;
      btn.textContent = /iPhone|iPad|iPod|Android/.test(ua) || (mac && touch) ? "Selected: tap Copy" : mac ? "Selected: press ⌘C" : "Selected: press Ctrl+C";
    }
    setTimeout(() => (btn.textContent = "Copy"), 2500);
  }
  const add = () => res.querySelectorAll("table:not(.fmt)").forEach(t => {
    if (t.previousElementSibling && t.previousElementSibling.classList.contains("tcopy")) return;
    const b = document.createElement("button"); b.className = "tcopy"; b.textContent = "Copy"; b.title = "Copy this table; paste into Excel, Word or Google Sheets";
    b.onclick = () => copyTable(t, b); t.parentNode.insertBefore(b, t);
  });
  new MutationObserver(add).observe(res, { childList: true, subtree: true });
})();

// ---------- "leave the out-of-range cells out" button under that refusal ----------
(function () {
  const res = $("result"); if (!res) return;
  new MutationObserver(() => {
    const w = [...res.querySelectorAll("p.warn")].find(p => p.textContent.includes(LIMIT_MARK) && !p.querySelector("button"));
    if (!w) return;
    const b = document.createElement("button"); b.textContent = "Leave them out and analyse"; b.style.marginLeft = "8px";
    b.onclick = () => { (cleanGrid.refused || []).forEach(t => LIMIT_OK.add(t)); cleanGrid.refused = new Set(); MODES[mode][2](); };
    w.appendChild(document.createElement("br")); w.appendChild(b);
  }).observe(res, { childList: true, subtree: true });
})();
