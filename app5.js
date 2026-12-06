// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Two factors (two-way ANOVA) + opening Excel/CSV files on every tab. Runs locally; nothing is sent anywhere.
const TWO_EXAMPLE = "Sex\tVehicle\t\t\t\tDrug\t\t\t\n" +
  "Male\t12.1\t13.4\t11.8\t12.9\t17.2\t18.9\t16.4\t18.1\n" +
  "Female\t11.6\t12.2\t10.9\t12.8\t12.5\t13.9\t12.0\t13.1";

function parseTwo(text, layout) {
  const G = cleanGrid(text); if (G.error) return { error: G.error };
  const rows = G.rows, notes = [...G.notes, ...G.warns];
  if (rows.length < 2) return { error: "Paste a table with a header row and at least two rows of values." };
  const isNum = c => typeof toNumber(c) === "number";
  if (layout === "auto") { // long = label, label, number in (almost) every data row
    const body = rows.slice(isNum(rows[0][2]) ? 0 : 1), longish = body.filter(r => r.length >= 3 && !isNum(r[1]) && isNum(r[2])).length;
    layout = rows[0].length === 3 && longish >= 0.8 * body.length ? "long" : "grouped";
  }
  const A = [], B = [], y = []; let nameA, nameB, bad = 0;
  if (layout === "long") {
    const hasHead = !isNum(rows[0][2]), body = rows.slice(hasHead ? 1 : 0);
    nameA = hasHead && rows[0][1] ? rows[0][1] : "Factor 2"; nameB = hasHead && rows[0][0] ? rows[0][0] : "Factor 1";
    body.forEach(r => { const v = toNumber(r[2] ?? ""); if (typeof v === "number" && r[0] && r[1]) { B.push(r[0]); A.push(r[1]); y.push(v); } else if (v !== null) bad++; });
    notes.push("Read as one row per value: first column = row factor, second = column factor, third = value.");
  } else {
    const head = rows[0], groups = []; let last = "";
    for (let j = 1; j < head.length; j++) { if (head[j]) last = head[j]; groups[j] = last || `Column ${j}`; }
    nameB = head[0] || "Row factor"; nameA = "Column factor";
    for (const r of rows.slice(1)) {
      if (!r[0] || isNum(r[0])) return { error: "Each row needs a name in the first column (e.g. Male / Female, or 0 h / 24 h written as text)." };
      for (let j = 1; j < r.length; j++) { const v = toNumber(r[j]); if (typeof v === "number") { B.push(r[0]); A.push(groups[j] || `Column ${j}`); y.push(v); } else if (v === undefined) bad++; }
    }
    notes.push("Read as a grouped table: row names = one factor, column headings = the other; blank headings repeat the heading to their left (replicates).");
  }
  if (bad) notes.push(`${bad} cell(s) were not numbers and were left out.`);
  return { A, B, y, nameA, nameB, layout, notes };
}

function drawTwo(res, cmp, o) {
  const { colLevels: la, rowLevels: lb, cell } = res, pal = o.palette === "mono" ? [o.color] : PALETTES[o.palette] || PALETTES.okabe;
  const W = 600, H = 380, L = 70, R = 140, T = 30, B = 50, fs = 13;
  const vals = cell.flat().flatMap(c => c.values), err = c => (o.bars === "sem" ? c.sd / Math.sqrt(c.n) : c.sd);
  const tops = cell.flat().map(c => c.mean + (isFinite(err(c)) ? err(c) : 0)), bots = cell.flat().map(c => c.mean - (isFinite(err(c)) ? err(c) : 0));
  let lo = Math.min(...vals, ...bots), hi = Math.max(...vals, ...tops);
  const sig = cmp ? cmp.comparisons.filter(c => c.p < 0.05) : [], levels = {};
  sig.forEach(c => { levels[c.at] = (levels[c.at] || 0) + 1; c.lv = levels[c.at] - 1; });
  const nl = Math.max(0, ...Object.values(levels));
  if (o.style === "bar" || lo > 0) lo = Math.min(0, lo);
  const yt0 = niceTicks(lo, hi + (hi - lo) * (0.08 + 0.1 * nl)), [ylo, yhi, yt] = userY(yt0[0], yt0[yt0.length - 1], yt0);
  const Y = v => T + (H - T - B) * (1 - (v - ylo) / (yhi - ylo)), gw = (W - L - R) / lb.length, bw = Math.min(40, gw * 0.8 / la.length);
  const cx = (j, i) => L + gw * (j + 0.5) + (i - (la.length - 1) / 2) * bw;
  const P = [svgOpen(W, H)];
  if (o.title) P.push(`<text x="${(L + W - R) / 2}" y="16" text-anchor="middle" font-weight="bold">${esc(o.title)}</text>`);
  P.push(`<line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#000" stroke-width="1.2"/><line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#000" stroke-width="1.2"/>`);
  for (const t of yt) P.push(`<line x1="${L - 5}" y1="${Y(t)}" x2="${L}" y2="${Y(t)}" stroke="#000"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`);
  P.push(`<text data-edit="ytitle" transform="translate(18 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(o.ytitle || "Value")}</text>`);
  lb.forEach((rl, j) => P.push(`<text x="${L + gw * (j + 0.5)}" y="${H - B + 20}" text-anchor="middle">${esc(rl)}</text>`));
  P.push(clipOpen(L, T, W - R, H - B));
  lb.forEach((rl, j) => {
    la.forEach((cl, i) => {
      const c = cell[i][j], x = cx(j, i), col = pal[i % pal.length], e = err(c);
      if (o.style === "bar") P.push(`<rect x="${x - bw * 0.42}" y="${Math.min(Y(c.mean), Y(0))}" width="${bw * 0.84}" height="${Math.abs(Y(0) - Y(c.mean))}" fill="${col}" fill-opacity="0.35" stroke="${col}" stroke-width="1.2"/>`);
      else P.push(`<line x1="${x - bw * 0.32}" y1="${Y(c.mean)}" x2="${x + bw * 0.32}" y2="${Y(c.mean)}" stroke="#000" stroke-width="2"/>`);
      if (isFinite(e) && c.n > 1) P.push(`<path d="M${x} ${Y(c.mean - e)} V${Y(c.mean + e)} M${x - bw * 0.15} ${Y(c.mean - e)} h${bw * 0.3} M${x - bw * 0.15} ${Y(c.mean + e)} h${bw * 0.3}" stroke="#000" stroke-width="1.2" fill="none"/>`);
      c.values.forEach((v, k) => P.push(`<circle cx="${(x + (c.values.length > 1 ? (k / (c.values.length - 1) - 0.5) * bw * 0.45 : 0)).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.4" fill="${col}" fill-opacity="0.85" stroke="#fff" stroke-width="0.6"/>`));
    });
  });
  sig.forEach(c => { const j = lb.indexOf(c.at), i1 = la.indexOf(c.a), i2 = la.indexOf(c.b); if (j < 0 || i1 < 0) return;
    const ly = T + 4 + fs * 1.6 * (nl - 1 - c.lv) + 8, x1 = cx(j, i1), x2 = cx(j, i2);
    P.push(`<path d="M${x1} ${ly + 6} V${ly} H${x2} V${ly + 6}" fill="none" stroke="#000"/><text x="${(x1 + x2) / 2}" y="${ly - 3}" text-anchor="middle">${stars(c.p)}</text>`); });
  P.push(clipClose());
  la.forEach((cl, i) => P.push(`<rect x="${W - R + 16}" y="${T + 6 + 20 * i}" width="12" height="12" fill="${pal[i % pal.length]}"/><text x="${W - R + 34}" y="${T + 16 + 20 * i}">${esc(cl)}</text>`));
  return P.join("") + "</svg>";
}

function runTwo() {
  relabelCmp();
  if (looksRM()) return runMixed();
  const res = $("result"), warns = [], d = parseTwo($("tfdata").value, $("tflayout").value);
  const fail = m => { res.innerHTML = `<p class="warn">${esc(m)}</p>`; $("chart").innerHTML = ""; lastSVG = ""; $("rcode").textContent = ""; $("methods").textContent = ""; $("tfparsed").textContent = ""; };
  if (d.error) return fail(d.error);
  let r; try { r = Stats.twoWayAnova(d.A, d.B, d.y); } catch (e) { return fail("Cannot run two-way ANOVA: " + e.message + "."); }
  const nameA = $("tfnameA").value.trim() || d.nameA, nameB = $("tfnameB").value.trim() || d.nameB;
  $("tfparsed").textContent = `${d.y.length} values: ${r.rowLevels.length} levels of ${nameB} × ${r.colLevels.length} levels of ${nameA}. ` + d.notes.join(" ");
  const within = $("tfcmp").value, cmp = within === "none" ? null : Stats.twoWayCompare(r, within);
  const label = { interaction: "Interaction", rows: nameB, columns: nameA }, T = Object.fromEntries(r.terms.map(t => [t.name, t]));
  const sigI = T.interaction && T.interaction.p < 0.05;
  let plain;
  if (!r.replicated) plain = `With one value per combination, the interaction cannot be tested; the analysis assumes the effect of ${esc(nameA)} is the same at every level of ${esc(nameB)}.`;
  else if (sigI) plain = `<b>The effect of ${esc(nameA)} depends on ${esc(nameB)}</b> (interaction ${fmtP(T.interaction.p)}). Interpret the comparisons within each ${within === "cols" ? esc(nameA) : esc(nameB)} rather than the overall effects.`;
  else plain = `No evidence that the effect of ${esc(nameA)} depends on ${esc(nameB)} (interaction ${fmtP(T.interaction.p)}).`;
  plain += ` ${esc(nameA)}: ${fmtP(T.columns.p)}${T.columns.p < 0.05 ? " (significant)" : ""}. ${esc(nameB)}: ${fmtP(T.rows.p)}${T.rows.p < 0.05 ? " (significant)" : ""}.`;
  const rowsHTML = r.terms.map(t => `<tr><td>${esc(label[t.name])}</td><td>${fmt(t.pctTotal, 3)}%</td><td>${fmt(t.ss)}</td><td>${t.df}</td><td>${fmt(t.ms)}</td><td>F(${t.df}, ${r.residual.df}) = ${fmt(t.F)}</td><td>${fmtP(t.p)}</td><td>${stars(t.p)}</td></tr>`).join("");
  const cellHTML = `<table><tr><th></th>${r.colLevels.map(c => `<th>${esc(c)}</th>`).join("")}</tr>` + r.rowLevels.map((rl, j) => `<tr><td>${esc(rl)}</td>${r.colLevels.map((cl, i) => { const c = r.cell[i][j]; return `<td>${fmt(c.mean)}${c.n > 1 ? ` ± ${fmt(c.sd)}` : ""} (n=${c.n})</td>`; }).join("")}</tr>`).join("") + "</table>";
  const cmpHTML = cmp ? `<h3>Comparisons ${within === "rows" ? `of ${esc(nameA)} within each ${esc(nameB)}` : `of ${esc(nameB)} within each ${esc(nameA)}`}</h3>
    <table><tr><th>At</th><th>Comparison</th><th>Difference</th><th>95% CI (adjusted)</th><th>Adjusted P</th><th></th></tr>${cmp.comparisons.map(c => `<tr><td>${esc(c.at)}</td><td>${esc(c.b)} − ${esc(c.a)}</td><td>${fmt(c.diff)}</td><td>${fmt(c.ci95[0])} to ${fmt(c.ci95[1])}</td><td>${fmtP(c.p)}</td><td>${stars(c.p)}</td></tr>`).join("")}</table>
    <p class="hint">Šidák correction over all ${cmp.family} comparisons; standard errors use the pooled residual variance from the ANOVA (${r.residual.df} df).</p>` : "";
  if (!r.replicated) warns.push("Only one value per combination: no interaction term, and no check of the spread within each combination. Add replicates if you can.");
  if (r.replicated && !r.balanced) warns.push("Group sizes are unequal. Effects are tested with Type III sums of squares (each effect adjusted for all others), the same as R with sum-to-zero contrasts (drop1 with contr.sum).");
  const small = r.cell.flat().filter(c => c.n === 1).length; if (r.replicated && small) warns.push(`${small} combination(s) have only one value.`);
  if (r.replicated) { const sds = r.cell.flat().filter(c => c.n > 1).map(c => c.sd); if (Math.max(...sds) > 4 * Math.min(...sds)) warns.push("The spread (SD) differs more than 4-fold between combinations. ANOVA assumes similar spread; consider transforming (e.g. log) the values."); }
  res.innerHTML = `<h2>Two-way ANOVA</h2><div class="plain">${plain}</div>
    <table><tr><th>Source of variation</th><th>% of total</th><th>SS</th><th>df</th><th>MS</th><th>F</th><th>P</th><th></th></tr>${rowsHTML}
    <tr><td>Residual</td><td>${fmt(100 * r.residual.ss / r.sst, 3)}%</td><td>${fmt(r.residual.ss)}</td><td>${r.residual.df}</td><td>${fmt(r.residual.ms)}</td><td></td><td></td><td></td></tr></table>
    <h3>Mean ± SD (n)</h3>${cellHTML}${cmpHTML}` + warnBox(warns);
  const go = graphOpts(), o = { palette: go.palette, color: go.color, bars: $("tfbars").value, style: $("tfstyle").value, ytitle: go.ytitle, title: "" };
  lastSVG = drawTwo(r, within === "rows" ? cmp : null, o); showChart();
  $("figlegend").textContent = `Points: individual values; ${o.style === "bar" ? "bars" : "lines"}: mean; error bars: ${o.bars === "sem" ? "SEM" : "SD"}.` + (within === "rows" && cmp ? " Brackets: Šidák-adjusted comparisons with P < 0.05 (* < 0.05, ** < 0.01, *** < 0.001, **** < 0.0001)." : "");
  $("methods").textContent = `Data were analysed by two-way ANOVA (factors: ${nameA} and ${nameB}${r.replicated ? ", with their interaction" : "; one value per combination, additive model without interaction"})` +
    `${r.balanced ? "" : " using Type III sums of squares"}${cmp ? `, followed by Šidák-corrected comparisons of ${within === "rows" ? `${nameA} within each level of ${nameB}` : `${nameB} within each level of ${nameA}`} using the pooled residual variance` : ""}. P < 0.05 was considered significant. Analysed with figrigor; results match R.`;
  $("rcode").textContent = `# Same analysis in base R
d <- data.frame(row = ${rvec(d.B.map(rq))}, col = ${rvec(d.A.map(rq))}, y = ${rvec(d.y)})
d$row <- factor(d$row, levels = unique(d$row)); d$col <- factor(d$col, levels = unique(d$col))
options(contrasts = c("contr.sum", "contr.poly"))   # needed for Type III
fit <- lm(y ~ ${r.replicated ? "col * row" : "col + row"}, data = d)
drop1(fit, . ~ ., test = "F")                        # Type III ANOVA table
` + (cmp ? `# Sidak comparisons of ${within === "rows" ? "col within each row" : "row within each col"}, pooled error
ms <- sigma(fit)^2; df <- df.residual(fit); m <- tapply(d$y, list(d$col, d$row), mean); n <- tapply(d$y, list(d$col, d$row), length)
${within === "rows" ? "" : "m <- t(m); n <- t(n)\n"}out <- NULL; for (g in colnames(m)) for (i in 1:(nrow(m) - 1)) for (j in (i + 1):nrow(m)) {
  dif <- m[j, g] - m[i, g]; se <- sqrt(ms * (1 / n[i, g] + 1 / n[j, g]))
  out <- rbind(out, data.frame(at = g, a = rownames(m)[i], b = rownames(m)[j], diff = dif, p_raw = 2 * pt(-abs(dif / se), df))) }
out$p_sidak <- pmin(1, 1 - (1 - out$p_raw)^nrow(out)); out` : "");
}

// ---------- open Excel / CSV / TSV into the current tab ----------
const DATA_BOX = { groups: "data", dose: "ddata", xy: "xydata", table: "tabdata", surv: "svdata", many: "mdata", two: "tfdata", super: "spdata" };
let xlBook = null;
function trimGrid(rows) { // drop empty leading/trailing columns and empty rows
  rows = rows.filter(r => r.some(c => c !== "")); if (!rows.length) return rows;
  const w = Math.max(...rows.map(r => r.length)); let a = 0, b = w - 1;
  while (a < w && rows.every(r => (r[a] ?? "") === "")) a++;
  while (b > a && rows.every(r => (r[b] ?? "") === "")) b--;
  return rows.map(r => Array.from({ length: b - a + 1 }, (_, k) => r[a + k] ?? ""));
}
const colName = k => { let s = ""; for (k++; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; };
const listOf = (a, f) => a.slice(0, 6).map(f).join(", ") + (a.length > 6 ? ` and ${a.length - 6} more` : "");
function putSheet(i, dropHidden = false) {
  const sh = xlBook.sheets[i], box = DATA_BOX[mode]; if (!box) return;
  const hr = sh.hiddenRows || [], hc = sh.hiddenCols || [], nHid = hr.length + hc.length;
  const grid = dropHidden ? sh.rows.filter((r, k) => !hr.includes(k)).map(r => r.filter((x, k) => !hc.includes(k))) : sh.rows;
  $(box).value = XLSX.toTSV(trimGrid(grid));
  const hidMsg = !nHid ? "" : dropHidden
    ? ` <span class="warn">The hidden ${hr.length ? "row(s) " + listOf(hr, k => k + 1) : ""}${hr.length && hc.length ? " and " : ""}${hc.length ? "column(s) " + listOf(hc, colName) : ""} were left out, as you chose.</span> <button id="xlkeephid">Read them again</button>`
    : ` <span class="warn">This sheet has hidden or filtered-out ${hr.length ? "row(s) " + listOf(hr, k => k + 1) : ""}${hr.length && hc.length ? " and " : ""}${hc.length ? "column(s) " + listOf(hc, colName) : ""}; they WERE read, as Excel's own formulas do. If they hold excluded samples, leave them out:</span> <button id="xldrophid">Leave hidden ${hr.length ? "rows" : "columns"} out</button>`;
  $("xlinfo").innerHTML = `Opened <b>${esc(xlBook.file)}</b>, sheet “${esc(sh.name)}” (read on this computer; nothing uploaded).` + (sh.errors ? ` ${sh.errors} Excel error cell(s) (#DIV/0! etc.) were left empty.` : "") +
    (sh.noValue ? ` <span class="warn">${sh.noValue} formula cell(s) were saved without their results (the program that saved this file did not calculate them), so they are empty here. Open the file in Excel or LibreOffice, save it, and open it again.</span>` : "") + hidMsg +
    (xlBook.sheets.length > 1 ? ` <select id="xlsheet">${xlBook.sheets.map((s, k) => `<option value="${k}"${k === i ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>` : "");
  if ($("xlsheet")) $("xlsheet").onchange = e => putSheet(+e.target.value);
  if ($("xldrophid")) $("xldrophid").onclick = () => putSheet(i, true);
  if ($("xlkeephid")) $("xlkeephid").onclick = () => putSheet(i, false);
  MODES[mode][2]();
}
async function openDataFile(file) {
  const box = DATA_BOX[mode];
  if (!box) { $("xlinfo").textContent = "This tab has no data table; switch to an analysis tab first."; return; }
  const name = file.name.toLowerCase();
  if (mode === "two") { $("tfnameA").value = ""; $("tfnameB").value = ""; } // use the file's own headings
  try {
    if (/\.(xls|xlsb|ods|numbers)$/.test(name)) throw new Error("This file type is not supported yet. In Excel or LibreOffice, use Save As → Excel Workbook (.xlsx) or CSV, then open that.");
    if (/\.(xlsx|xlsm)$/.test(name)) { xlBook = await XLSX.read(await file.arrayBuffer()); xlBook.file = file.name; $("xlinfo").classList.remove("hidden"); putSheet(0); return; }
    $(box).value = await file.text(); $("xlinfo").classList.remove("hidden");
    $("xlinfo").innerHTML = `Opened <b>${esc(file.name)}</b> (read on this computer; nothing uploaded).`; MODES[mode][2]();
  } catch (e) { $("xlinfo").classList.remove("hidden"); $("xlinfo").innerHTML = `<span class="warn">${esc(e.message)}</span>`; }
}
(function wireOpen() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xlsx,.xlsm,.csv,.tsv,.txt,.xls"; inp.className = "hidden"; document.body.appendChild(inp);
  inp.onchange = () => { if (inp.files[0]) openDataFile(inp.files[0]); inp.value = ""; };
  for (const [m, box] of Object.entries(DATA_BOX)) {
    const ta = $(box); if (!ta) continue;
    const b = document.createElement("button"); b.textContent = "Open Excel / CSV file"; b.title = "Reads .xlsx, .csv or .tsv on this computer; nothing is uploaded"; b.className = "openxl";
    b.onclick = () => { if (mode !== m) setMode(m); inp.click(); };
    const row = [...ta.parentNode.querySelectorAll(":scope > .row")].filter(x => x.querySelector("button")).pop(); if (row) row.appendChild(b);
    ta.addEventListener("dragover", e => { e.preventDefault(); ta.classList.add("drop"); });
    ta.addEventListener("dragleave", () => ta.classList.remove("drop"));
    ta.addEventListener("drop", e => { e.preventDefault(); ta.classList.remove("drop"); if (e.dataTransfer.files[0]) { if (mode !== m) setMode(m); openDataFile(e.dataTransfer.files[0]); } });
  }
})();

MODES.two = ["panelTwo", "tabTwo", runTwo];
$("tabTwo").onclick = () => setMode("two");
$("tfrun").onclick = runTwo;
$("tfexample").onclick = () => { $("tfdata").value = TWO_EXAMPLE; $("tfnameA").value = "Treatment"; $("tfnameB").value = ""; runTwo(); };
["tflayout", "tfcmp", "tfbars", "tfstyle"].forEach(id => $(id).onchange = runTwo);
["tfnameA", "tfnameB"].forEach(id => $(id).onchange = runTwo);
STATE_IDS.push("tfdata", "tflayout", "tfcmp", "tfbars", "tfstyle", "tfnameA", "tfnameB");
$("tfdata").value = TWO_EXAMPLE; $("tfnameA").value = "Treatment";

// ?check=real runs the published-dataset check (realcheck.js) inside the real app
if (/[?&]check=real\b/.test(location.search)) { const s = document.createElement("script"); s.src = "realcheck.js?v=27"; s.onload = () => realCheck(); document.body.appendChild(s); }
if (/[?&]check=messy\b/.test(location.search)) { const s = document.createElement("script"); s.src = "messycheck.js?v=52"; s.onload = () => messyCheck(); document.body.appendChild(s); }
if (/[?&]check=security\b/.test(location.search)) { const s = document.createElement("script"); s.src = "securitycheck.js?v=52"; s.onload = () => securityCheck(); document.body.appendChild(s); }

// ---------- "Help me choose the test": three plain questions -> a test, with the reason in words ----------
function guideAdvice() {
  const parsed = parse($("data").value); if (parsed.error) return { test: null, text: "Paste your data first." };
  const groups = parsed.groups, k = groups.length, matched = document.querySelector('input[name="gq1"]:checked').value === "yes";
  let normal = document.querySelector('input[name="gq2"]:checked').value, why = "";
  if (normal === "check") {
    let bad = []; const enough = groups.every(g => g.values.length >= 3);
    if (enough) for (const g of groups) { try { if (Stats.shapiroWilk(g.values).p < 0.05) bad.push(g.name); } catch (e) { } }
    const small = groups.every(g => g.values.length < 8);
    normal = bad.length ? "no" : "yes";
    why = bad.length ? `Your data: ${bad.map(esc).join(", ")} ${bad.length > 1 ? "do" : "does"} not look bell-shaped (Shapiro-Wilk P < 0.05), so a rank-based test is safer. `
      : `Your data: no group fails the normality check (Shapiro-Wilk)${small ? ", but with fewer than 8 values per group the check has little power; if your measurement is usually skewed, choose No above" : ""}. `;
  }
  const t = k === 2 ? (matched ? (normal === "yes" ? "paired" : "wilcoxon") : (normal === "yes" ? "welch" : "mw")) : (matched ? (normal === "yes" ? "rmanova" : "friedman") : (normal === "yes" ? "anova" : "kw"));
  const reason = { welch: "two separate groups, bell-shaped data. Welch's t-test does not assume the two groups have the same spread, so it is the safe default.",
    mw: "two separate groups whose values are not bell-shaped. It compares ranks, so outliers and skew matter less.",
    paired: "the same subjects measured twice. Comparing each subject with itself removes the differences between subjects, so real effects are easier to see.",
    wilcoxon: "the same subjects measured twice, and the differences are not bell-shaped. It is the rank-based version of the paired t-test.",
    anova: "three or more separate groups, bell-shaped data. ANOVA tests all groups at once; Tukey's test then compares every pair without inflating false positives.",
    kw: "three or more separate groups whose values are not bell-shaped. It is the rank-based version of one-way ANOVA, followed by Dunn's comparisons.",
    rmanova: "the same subjects measured under three or more conditions. The Greenhouse-Geisser correction is applied, so the result stays valid when some conditions vary more than others.",
    friedman: "the same subjects under three or more conditions, values not bell-shaped. It ranks the conditions within each subject." }[t];
  return { test: t, text: `${why}<b>Recommended: ${esc(TEST_NAMES[t])}</b>, because you have ${reason}` + (k > 2 && !matched && parsed.rowLabels ? " (Your rows have labels: if each row is one subject, answer Yes to question 1.)" : "") };
}
function showGuide() { const g = guideAdvice(); $("gadvice").innerHTML = g.text; $("guse").disabled = !g.test; }
document.querySelectorAll('input[name="gq1"], input[name="gq2"]').forEach(r => (r.onchange = showGuide));
$("guide").addEventListener("toggle", () => { if ($("guide").open) showGuide(); });
$("guse").onclick = () => { const g = guideAdvice(); if (g.test) { $("test").value = g.test; run(); $("result").scrollIntoView({ behavior: "smooth" }); } };

// Hide the Methods / R code cards whenever they are empty (e.g. before the first analysis, after an input error)
(function hideEmptyCards() {
  const sync = () => { for (const [card, box] of [["methodsCard", "methods"], ["rcodeCard", "rcode"]]) $(card).classList.toggle("hidden", !$(box).textContent.trim()); };
  const mo = new MutationObserver(sync); ["methods", "rcode"].forEach(id => mo.observe($(id), { childList: true, characterData: true, subtree: true })); sync();
})();

// ---------- groups measured over time (two-way ANOVA with one repeated factor) ----------
const RM_EXAMPLE = "Mouse\tGroup\tDay 0\tDay 7\tDay 14\tDay 21\n" +
  "M1\tVehicle\t21.2\t22.0\t22.9\t23.5\nM2\tVehicle\t20.8\t21.9\t22.4\t23.6\nM3\tVehicle\t22.0\t22.6\t23.8\t24.1\nM4\tVehicle\t21.5\t22.3\t23.0\t24.0\nM5\tVehicle\t20.9\t21.4\t22.6\t23.2\n" +
  "M6\tDrug\t21.4\t21.0\t20.6\t20.1\nM7\tDrug\t20.7\t20.5\t19.8\t19.9\nM8\tDrug\t21.9\t21.2\t20.9\t20.3\nM9\tDrug\t21.1\t20.4\t20.2\t19.4\nM10\tDrug\t22.2\t21.6\t21.3\t20.6";
function parseRM(text) {
  const G = cleanGrid(text); if (G.error) return { error: G.error };
  const rows = G.rows; if (rows.length < 3) return { error: "Paste one row per subject: (subject ID), group, then one value per time point." };
  const head = rows[0], isNum = c => typeof toNumber(c) === "number";
  const body = rows.slice(1), textCols = []; for (let c = 0; c < head.length; c++) { if (body.every(r => !isNum(r[c] ?? "") && (r[c] ?? "") !== "")) textCols.push(c); else break; }
  if (!textCols.length) return { error: "The first column must hold each subject's group (e.g. Vehicle / Drug); an ID column before it is optional." };
  const gc = textCols[textCols.length - 1], idc = textCols.length > 1 ? textCols[0] : -1, times = head.slice(gc + 1).map((h, i) => h || `Time ${i + 1}`);
  if (times.length < 2) return { error: "Need at least two time points (columns after the group column)." };
  const groups = [], Y = [], ids = []; let dropped = 0;
  for (const r of body) { const v = times.map((_, i) => toNumber(r[gc + 1 + i] ?? "")); if (v.every(x => typeof x === "number")) { groups.push(r[gc]); Y.push(v); ids.push(idc >= 0 ? r[idc] : `S${ids.length + 1}`); } else dropped++; }
  return { groups, Y, ids, times, groupName: head[gc] || "Group", dropped, notes: G.notes, warns: G.warns, head };
}
function looksRM() {
  const lay = $("tflayout").value; if (lay === "rm") return true; if (lay !== "auto") return false;
  const p = parseRM($("tfdata").value); if (p.error || p.Y.length < 4) return false;
  return new Set(p.groups).size < p.groups.length && p.head.slice(1).every(h => String(h).trim() !== "") && p.times.every(t => t.trim());
}
function relabelCmp() {
  const rm = looksRM(), o = $("tfcmp").options;
  o[0].textContent = rm ? "Compare groups at each time point (e.g. drug vs vehicle on day 7, 14, 21)" : "Compare columns within each row (e.g. drug vs vehicle, in males and in females)";
  o[1].textContent = rm ? "Compare time points within each group" : "Compare rows within each column";
}
function runMixed() {
  const res = $("result"), warns = [], d = parseRM($("tfdata").value);
  const fail = m => { clearOut(); res.innerHTML = `<p class="warn">${esc(m)}</p>`; $("tfparsed").textContent = ""; };
  if (d.error) return fail(d.error);
  let r; try { r = Stats.mixedAnova(d.groups, d.Y); } catch (e) { return fail("Cannot run the analysis: " + e.message + "."); }
  const how = $("tfcmp").value === "rows" ? "groupsAtTime" : $("tfcmp").value === "cols" ? "timeWithinGroup" : null, cmp = how ? Stats.mixedCompare(d.groups, d.Y, how) : null;
  $("tfparsed").textContent = `${r.subjects} subjects in ${r.groupLevels.length} groups (${r.groupLevels.map((g, i) => `${g}: ${r.nPerGroup[i]}`).join(", ")}), ${r.k} time points. Read as one row per subject.` + (d.dropped ? ` ${d.dropped} subject(s) with a missing value were left out.` : "");
  if (d.dropped) warns.push(`${d.dropped} subject(s) with a missing value were left out; this analysis needs every subject measured at every time point.`);
  warns.push(...d.warns); if (d.notes.length) $("tfparsed").textContent += " " + d.notes.join(" ");
  const T = Object.fromEntries(r.terms.map(t => [t.name, t])), gg = r.epsilonGG !== undefined, P = t => (gg ? t.pGG : t.p);
  const time = "time", grp = d.groupName.toLowerCase();
  let plain = T.interaction && P(T.interaction) < 0.05 ? `<b>The groups change differently over ${time}</b> (interaction ${fmtP(P(T.interaction))}). Look at the comparisons ${how === "timeWithinGroup" ? "within each group" : "at each time point"}, not only the overall effects.`
    : `No evidence that the groups change differently over ${time} (interaction ${fmtP(P(T.interaction))}).`;
  plain += ` Time: ${fmtP(P(T.time))}. ${esc(d.groupName)}: ${fmtP(T.group.p)}.${gg ? ` Time-related P values use the Greenhouse-Geisser correction (ε = ${fmt(r.epsilonGG, 3)}).` : ""}`;
  const row = (lab, t, err) => `<tr><td>${lab}</td><td>${fmt(t.pctTotal, 3)}%</td><td>${fmt(t.ss)}</td><td>${t.df}</td><td>${fmt(t.ms)}</td><td>${t.F !== undefined ? `F(${t.df}, ${err}) = ${fmt(t.F)}` : ""}</td><td>${t.p !== undefined ? fmtP(t.p) : ""}</td><td>${t.pGG !== undefined ? fmtP(t.pGG) : ""}</td></tr>`;
  const sub = T.subjects.df, errDf = r.residual.df;
  let html = `<h2>Two-way ANOVA, repeated measures over time</h2><div class="plain">${plain}</div>
    <table><tr><th>Source of variation</th><th>% of total</th><th>SS</th><th>df</th><th>MS</th><th>F</th><th>P</th><th>P (Geisser-Greenhouse)</th></tr>
    ${row("Interaction (group × time)", T.interaction, errDf)}${row("Time", T.time, errDf)}${row(esc(d.groupName), T.group, sub)}${row("Subjects (within groups)", T.subjects, "")}
    <tr><td>Residual</td><td>${fmt(100 * r.residual.ss / r.sst, 3)}%</td><td>${fmt(r.residual.ss)}</td><td>${errDf}</td><td>${fmt(r.residual.ms)}</td><td></td><td></td><td></td></tr></table>`;
  if (gg) html += `<p class="hint">Sphericity: Greenhouse-Geisser ε = ${fmt(r.epsilonGG, 4)}, Huynh-Feldt ε = ${fmt(r.epsilonHF, 4)}${r.epsilonHF > 1 ? " (used as 1)" : ""} (Huynh-Feldt P: time ${fmtP(T.time.pHF)}, interaction ${fmtP(T.interaction.pHF)}). The group effect is tested against differences between subjects, so it needs no correction.</p>`;
  html += `<h3>Mean ± SD (n)</h3><table><tr><th></th>${d.times.map(t => `<th>${esc(t)}</th>`).join("")}</tr>${r.groupLevels.map((g, i) => `<tr><td>${esc(g)}</td>${r.cell[i].map(c => `<td>${fmt(c.mean)} ± ${fmt(c.sd)} (n=${c.n})</td>`).join("")}</tr>`).join("")}</table>`;
  if (cmp && how === "groupsAtTime") html += `<h3>Groups compared at each time point</h3><table><tr><th>Time</th><th>Comparison</th><th>Difference</th><th>95% CI (adjusted)</th><th>Adjusted P</th><th></th></tr>${cmp.comparisons.map(c => `<tr><td>${esc(d.times[c.at])}</td><td>${esc(c.b)} − ${esc(c.a)}</td><td>${fmt(c.diff)}</td><td>${fmt(c.ci95[0])} to ${fmt(c.ci95[1])}</td><td>${fmtP(c.p)}</td><td>${stars(c.p)}</td></tr>`).join("")}</table>
    <p class="hint">At each time point the groups are compared with a t-test that uses the spread of all groups at that time; Šidák correction over all ${cmp.comparisons.length} comparisons.</p>`;
  if (cmp && how === "timeWithinGroup") html += `<h3>Time points compared within each group</h3><table><tr><th>Group</th><th>Comparison</th><th>Mean change</th><th>Adjusted P</th><th></th></tr>${cmp.comparisons.map(c => `<tr><td>${esc(c.group)}</td><td>${esc(d.times[c.j])} − ${esc(d.times[c.i])}</td><td>${fmt(c.diff)}</td><td>${fmtP(c.p)}</td><td>${stars(c.p)}</td></tr>`).join("")}</table>
    <p class="hint">Paired t-tests within each group, Holm correction within each group.</p>`;
  if (!r.balanced) warns.push("Groups have different numbers of subjects; time and interaction are tested with Type III sums of squares (each effect adjusted for the other).");
  if (r.nPerGroup.some(n => n < 3)) warns.push("A group has fewer than 3 subjects: results are very uncertain.");
  res.innerHTML = html + warnBox(warns);
  const go = graphOpts(); lastSVG = drawMixed(r, d, cmp && how === "groupsAtTime" ? cmp : null, { palette: go.palette, color: go.color, bars: $("tfbars").value, lines: $("tfstyle").value !== "bar", ytitle: go.ytitle, xtitle: go.xtitle }); showChart();
  $("figlegend").textContent = `Mean ± ${$("tfbars").value === "sem" ? "SEM" : "SD"} at each time point${$("tfstyle").value !== "bar" ? "; thin lines: individual subjects" : ""}.` + (cmp && how === "groupsAtTime" && r.groupLevels.length === 2 ? " * P < 0.05, ** P < 0.01, *** P < 0.001, **** P < 0.0001 between groups at that time (Šidák-adjusted)." : "");
  $("methods").textContent = `Data were analysed by two-way ANOVA with repeated measures on time (factors: ${d.groupName}, between subjects; time, within subjects)` +
    `${gg ? ", with the Geisser-Greenhouse correction for time-related effects" : ""}${r.balanced ? "" : ", using Type III sums of squares"}` +
    (how === "groupsAtTime" ? `, followed by comparisons of groups at each time point with Šidák's correction` : how === "timeWithinGroup" ? ", followed by paired t-tests between time points within each group with Holm's correction" : "") + `. P < 0.05 was considered significant. Analysed with figrigor; results match R.`;
  $("rcode").textContent = `# Same analysis in base R
Y <- matrix(c(${d.Y.flat().join(", ")}), ncol = ${r.k}, byrow = TRUE)  # rows = subjects, columns = time points
g <- c(${d.groups.map(rq).join(", ")})
d <- data.frame(y = as.vector(t(Y)), s = factor(rep(seq_len(nrow(Y)), each = ncol(Y))), t = factor(rep(seq_len(ncol(Y)), nrow(Y))), g = factor(rep(g, each = ncol(Y)), levels = unique(g)))
${r.balanced ? "summary(aov(y ~ g * t + Error(s / t), d))                       # equal group sizes: classic split-plot table\n" : ""}# Type III (any group sizes): least squares with subject terms and sum-to-zero codes
mm <- model.matrix(~ g * t, d, contrasts.arg = list(g = "contr.sum", t = "contr.sum"))
Tc <- mm[, grepl("^t[0-9]+$", colnames(mm)), drop = FALSE]; GT <- mm[, grepl(":", colnames(mm)), drop = FALSE]
rss <- deviance(lm(d$y ~ d$s + Tc + GT)); dfe <- (nrow(Y) - nlevels(d$g)) * (ncol(Y) - 1)
ssT <- deviance(lm(d$y ~ d$s + GT)) - rss; ssGT <- deviance(lm(d$y ~ d$s + Tc)) - rss
c(F_time = (ssT / (ncol(Y) - 1)) / (rss / dfe), F_interaction = (ssGT / ((nlevels(d$g) - 1) * (ncol(Y) - 1))) / (rss / dfe))
anova(lm(rowMeans(Y) ~ factor(g)))                                # group effect (between subjects)
${r.k >= 3 ? 'anova(lm(Y ~ factor(g)), X = ~1, test = "Spherical")               # Greenhouse-Geisser (G-G) P: row 1 = time, row 2 = interaction (equal group sizes)\n' : ""}${how === "groupsAtTime" ? `# Groups at each time point, Sidak over all comparisons
out <- NULL; for (tt in seq_len(ncol(Y))) { f <- lm(Y[, tt] ~ factor(g, levels = unique(g))); ms <- sigma(f)^2; df <- df.residual(f)
  m <- tapply(Y[, tt], factor(g, levels = unique(g)), mean); n <- tapply(Y[, tt], factor(g, levels = unique(g)), length)
  for (i in 1:(length(m) - 1)) for (j in (i + 1):length(m)) { dif <- m[j] - m[i]; se <- sqrt(ms * (1 / n[i] + 1 / n[j]))
    out <- rbind(out, data.frame(time = tt, a = names(m)[i], b = names(m)[j], diff = dif, p_raw = 2 * pt(-abs(dif / se), df))) } }
out$p_sidak <- pmin(1, 1 - (1 - out$p_raw)^nrow(out)); out` : how === "timeWithinGroup" ? `# Time points within each group, paired t-tests, Holm within group
for (l in unique(g)) print(pairwise.t.test(as.vector(Y[g == l, ]), factor(rep(seq_len(ncol(Y)), each = sum(g == l))), paired = TRUE, p.adjust.method = "holm"))` : ""}`;
}
function drawMixed(r, d, cmp, o) {
  const pal = o.palette === "mono" ? [o.color] : PALETTES[o.palette] || PALETTES.okabe, k = r.k, W = 600, H = 380, L = 70, R = 130, T = 34, B = 52;
  const err = c => (o.bars === "sem" ? c.sem : c.sd), vals = d.Y.flat().concat(r.cell.flat().flatMap(c => [c.mean - err(c), c.mean + err(c)]));
  const yt0 = niceTicks(Math.min(...vals), Math.max(...vals)), [lo, hi, yt] = userY(yt0[0], yt0[yt0.length - 1], yt0), X = t => L + (W - L - R) * (k === 1 ? 0.5 : (0.06 + 0.88 * t / (k - 1))), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const P = [svgOpen(W, H)]; axes(P, W, H, L, R, T, B, [], yt, X, Y, o.xtitle || "", o.ytitle || "Value");
  d.times.forEach((t, i) => P.push(`<line x1="${X(i)}" y1="${H - B}" x2="${X(i)}" y2="${H - B + 5}" stroke="#000"/><text x="${X(i)}" y="${H - B + 20}" text-anchor="middle">${esc(t)}</text>`));
  P.push(clipOpen(L, T, W - R, H - B)); const leg = [];
  if (o.lines) d.Y.forEach((row, s) => { const c = pal[r.groupLevels.indexOf(d.groups[s]) % pal.length]; P.push(`<polyline fill="none" stroke="${c}" stroke-opacity="0.25" stroke-width="1" points="${row.map((v, t) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}"/>`); });
  r.groupLevels.forEach((g, i) => { const c = pal[i % pal.length], cells = r.cell[i], off = (i - (r.groupLevels.length - 1) / 2) * 4;
    P.push(`<polyline fill="none" stroke="${c}" stroke-width="2.4" points="${cells.map((q, t) => `${(X(t) + off).toFixed(1)},${Y(q.mean).toFixed(1)}`).join(" ")}"/>`);
    cells.forEach((q, t) => { const x = X(t) + off, e = err(q); P.push(`<path d="M${x} ${Y(q.mean - e)} V${Y(q.mean + e)} M${x - 4} ${Y(q.mean - e)} h8 M${x - 4} ${Y(q.mean + e)} h8" stroke="${c}" stroke-width="1.4" fill="none"/><circle cx="${x}" cy="${Y(q.mean)}" r="4.2" fill="${c}"/>`); });
    leg.push(`<rect x="${W - R + 16}" y="${T + 6 + 20 * i}" width="12" height="12" fill="${c}"/><text x="${W - R + 34}" y="${T + 16 + 20 * i}">${esc(g)}</text>`); });
  P.push(clipClose(), ...leg);
  if (cmp && r.groupLevels.length === 2) cmp.comparisons.filter(c => c.p < 0.05).forEach(c => P.push(`<text x="${X(c.at)}" y="${T - 10}" text-anchor="middle">${stars(c.p)}</text>`));
  return P.join("") + "</svg>";
}
$("tfexample2").onclick = () => { $("tfdata").value = RM_EXAMPLE; $("tflayout").value = "auto"; $("tfnameA").value = ""; $("tfnameB").value = ""; $("gytitle").value = $("gytitle").value || ""; runTwo(); };
