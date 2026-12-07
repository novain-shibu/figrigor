// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// SuperPlot: many cells measured in each of several independent experiments (biological replicates).
// Statistics use one value per experiment (its mean), as recommended by Lord et al. 2020 (J Cell Biol 219:e202001064);
// the graph shows every cell, coloured by experiment, with the experiment means on top.
(function () {
  // made-up example: 2 conditions x 3 experiments x 12-18 cells, from a seeded generator (same numbers every time)
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const ex = ["Condition\tExperiment\tValue"];
  [["Control", 0], ["Drug", 1]].forEach(([c, eff]) => [["Exp 1", 0.4], ["Exp 2", -0.5], ["Exp 3", 0.2]].forEach(([e, be], k) => {
    const n = 12 + ((k * 5 + eff * 3) % 7); for (let i = 0; i < n; i++) ex.push(`${c}\t${e}\t${(10 + be * 2 + eff * 2.2 + gauss() * 2.4).toFixed(2)}`); }));
  const SP_EXAMPLE = ex.join("\n"); window.SP_EXAMPLE_TEXT = SP_EXAMPLE;

  const panel = document.createElement("section"); panel.className = "card hidden"; panel.id = "panelSuper";
  panel.innerHTML = `<label for="spdata">1. Paste cells measured in several experiments</label>
    <textarea id="spdata" spellcheck="false"></textarea>
    <p class="hint">Three columns, one row per cell (or per field / well): condition, experiment (independent replicate: different day, culture or animal), value. A SuperPlot shows every cell but tests one mean per experiment, so the P value reflects real repeats, not the number of cells.</p>
    <div id="spparsed"></div>
    <label for="sptest">2. Analysis on the experiment means</label>
    <select id="sptest"><option value="auto">Choose for me (paired when every experiment has every condition)</option><option value="paired">Paired: t-test (2 conditions) / repeated measures ANOVA (3+)</option><option value="unpaired">Unpaired: Welch t-test (2) / one-way ANOVA + Tukey (3+)</option></select>
    <div class="row" style="margin-top:14px"><button class="primary" id="sprun">Analyse</button><button id="spexample">Load example</button></div>`;
  $("panelMany").parentNode.insertBefore(panel, $("panelMany"));
  { // open an .xlsx / .csv into this tab too (same reader and cleanup as the other tabs)
    const ob = document.createElement("button"); ob.textContent = "Open file"; ob.className = "openxl"; ob.title = "Reads .xlsx, .csv or .tsv on this computer; nothing is uploaded";
    ob.onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".xlsx,.xlsm,.csv,.tsv,.txt"; i.onchange = () => { if (i.files[0]) openDataFile(i.files[0]); }; i.click(); };
    $("sprun").parentNode.appendChild(ob);
  }
  const tab = document.createElement("button"); tab.id = "tabSuper"; tab.textContent = "SuperPlot"; tab.title = "Cells measured in several independent experiments";
  $("tabPower").parentNode.insertBefore(tab, $("tabPower"));
  DATA_BOX.super = "spdata"; STATE_IDS.push("spdata", "sptest");
  const grid = addGridView("spdata");

  function parseSuper(text) {
    const G = cleanGrid(text); if (G.error) return { error: G.error };
    const rows = G.rows; if (rows.length < 2) return { error: "Paste three columns: condition, experiment, value." };
    const head = rows[0], body = toNumber(head[2] ?? "") === undefined ? rows.slice(1) : rows; let bad = 0;
    const cells = []; body.forEach(r => { const v = toNumber(r[2] ?? ""); if (typeof v !== "number" || !r[0] || !r[1]) { bad++; return; } cells.push({ c: String(r[0]).trim(), e: String(r[1]).trim(), v }); });
    const conds = [...new Set(cells.map(x => x.c))], exps = [...new Set(cells.map(x => x.e))];
    const mean = {}; for (const c of conds) for (const e of exps) { const v = cells.filter(x => x.c === c && x.e === e).map(x => x.v); if (v.length) mean[c + "\u0001" + e] = { m: v.reduce((a, b) => a + b, 0) / v.length, n: v.length }; }
    return { cells, conds, exps, mean, bad, head: body === rows ? null : head, notes: G.notes, warns: G.warns };
  }
  function runSuper() {
    const res = $("result"), d = parseSuper($("spdata").value), warns = [...(d.warns || [])];
    if (d.error) { clearOut(); res.innerHTML = `<p class="warn">${esc(d.error)}</p>`; return; }
    $("spparsed").textContent = `${d.cells.length} cells, ${d.conds.length} conditions, ${d.exps.length} experiments` + (d.bad ? `, ${d.bad} rows left out (need condition, experiment and a number)` : "") + (d.notes.length ? " · " + d.notes.join(" ") : "");
    if (d.conds.length < 2 || d.exps.length < 2) { clearOut(); res.innerHTML = `<p class="warn">Need at least 2 conditions and at least 2 experiments (3 or more is much better).</p>`; return; }
    const key = (c, e) => c + "\u0001" + e, complete = d.exps.filter(e => d.conds.every(c => d.mean[key(c, e)]));
    let how = $("sptest").value; if (how === "auto") how = complete.length === d.exps.length ? "paired" : "unpaired";
    if (how === "paired" && complete.length < 2) { how = "unpaired"; warns.push("Too few experiments contain every condition for a paired analysis; an unpaired analysis was used."); }
    if (how === "paired" && complete.length < d.exps.length) warns.push(`${d.exps.length - complete.length} experiment(s) without every condition were left out of the paired analysis.`);
    const groups = d.conds.map(c => ({ name: c, values: (how === "paired" ? complete : d.exps).filter(e => d.mean[key(c, e)]).map(e => d.mean[key(c, e)].m) }));
    const html = [], fmtp = p => fmtP(p).replace("P = ", "").replace("P ", "");
    let comparisons = [], rlines = [];
    if (d.conds.length === 2) {
      const [A, B] = groups, r = how === "paired" ? Stats.tTestPaired(B.values, A.values) : Stats.tTestWelch(B.values, A.values);
      html.push(`<h2>SuperPlot: ${how === "paired" ? "paired t-test" : "Welch t-test"} on experiment means</h2><div class="plain">${r.p < 0.05 ? "The conditions differ" : "No statistically significant difference"}: ${esc(B.name)} minus ${esc(A.name)} = ${fmt(r.diff)} (95% CI ${fmt(r.ci95[0])} to ${fmt(r.ci95[1])}), t(${fmt(r.df, 4)}) = ${fmt(r.t)}, ${fmtP(r.p)}; n = ${A.values.length} experiments${how === "paired" ? " (pairs)" : ` and ${B.values.length}`}.</div>`);
      comparisons = [{ i: 0, j: 1, p: r.p }]; rlines = [how === "paired" ? `t.test(m[, ${rq(B.name)}], m[, ${rq(A.name)}], paired = TRUE)` : `t.test(m$Value[m$Condition == ${rq(B.name)}], m$Value[m$Condition == ${rq(A.name)}])`];
    } else if (how === "paired") {
      const rows = complete.map(e => d.conds.map(c => d.mean[key(c, e)].m)), a = Stats.rmAnova(rows), pw = Stats.pairwisePaired(rows, "t");
      html.push(`<h2>SuperPlot: repeated measures ANOVA on experiment means</h2><div class="plain">${a.pGG < 0.05 ? "At least one condition differs" : "No evidence that the conditions differ"} (F(${a.df1}, ${a.df2}) = ${fmt(a.F)}, ${fmtP(a.pGG)} with Greenhouse-Geisser correction; ${rows.length} experiments).</div>
        <table><tr><th>Comparison (paired t, Holm)</th><th>Mean of differences</th><th>Adjusted P</th><th></th></tr>${pw.pairs.map(c => `<tr><td>${esc(d.conds[c.j])} vs ${esc(d.conds[c.i])}</td><td>${fmt(c.diff)}</td><td>${fmtp(c.p)}</td><td>${stars(c.p)}</td></tr>`).join("")}</table>`);
      comparisons = pw.pairs.filter(c => c.p < 0.05); rlines = ["summary(aov(Value ~ Condition + Error(Experiment / Condition), data = m2))  # F; the app reports the Greenhouse-Geisser corrected P", "pairwise.t.test(m2$Value, m2$Condition, paired = TRUE, p.adjust.method = \"holm\")"];
    } else {
      const t = Stats.tukeyHSD(groups.map(g => g.values)), a = t.anova;
      html.push(`<h2>SuperPlot: one-way ANOVA on experiment means</h2><div class="plain">${a.p < 0.05 ? "At least one condition differs" : "No evidence that the conditions differ"} (F(${a.dfb}, ${a.dfw}) = ${fmt(a.F)}, ${fmtP(a.p)}).</div>
        <table><tr><th>Tukey comparison</th><th>Mean diff.</th><th>Adjusted P</th><th></th></tr>${t.pairs.map(p => `<tr><td>${esc(groups[p.j].name)} vs ${esc(groups[p.i].name)}</td><td>${fmt(p.diff)}</td><td>${fmtp(p.p)}</td><td>${stars(p.p)}</td></tr>`).join("")}</table>`);
      comparisons = t.pairs.filter(p => p.p < 0.05); rlines = ["TukeyHSD(aov(Value ~ Condition, data = m2))"];
    }
    html.push(`<table style="margin-top:12px"><tr><th>Experiment</th>${d.conds.map(c => `<th>${esc(c)}: mean (cells)</th>`).join("")}</tr>${d.exps.map(e => `<tr><td>${esc(e)}</td>${d.conds.map(c => { const q = d.mean[key(c, e)]; return `<td>${q ? `${fmt(q.m)} (${q.n})` : "—"}</td>`; }).join("")}</tr>`).join("")}</table>`);
    if (d.exps.length < 3) warns.push("With only 2 experiments the test has almost no power; 3 or more independent experiments are the usual minimum.");
    const naive = d.cells.length / (d.conds.length * d.exps.length); if (naive >= 5) warns.push(`Testing the ${d.cells.length} cells as if independent can give a misleadingly small P value, because cells from one experiment are not independent repeats. That is why only experiment means are tested here.`);
    res.innerHTML = html.join("") + warnBox(warns);
    $("rcode").textContent = ["# Reproduces the numbers above (base R)", `d <- data.frame(Condition = c(${d.cells.map(x => rq(x.c)).join(", ")}),`, `  Experiment = c(${d.cells.map(x => rq(x.e)).join(", ")}),`, `  Value = ${rvec(d.cells.map(x => x.v))})`,
      "m2 <- aggregate(Value ~ Condition + Experiment, data = d, FUN = mean)  # one mean per experiment", "m <- reshape(m2, idvar = \"Experiment\", timevar = \"Condition\", direction = \"wide\"); names(m) <- sub(\"^Value.\", \"\", names(m))", ...rlines].join("\n");
    $("methods").textContent = `Data are shown as a SuperPlot (Lord et al., J Cell Biol 2020): individual cells are coloured by independent experiment, and each experiment's mean is overlaid. Statistical tests used one mean per experiment (${how === "paired" ? "paired by experiment" : "unpaired"}; n = ${groups[0].values.length} experiments), not individual cells. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
    lastSVG = drawSuper(d, groups, comparisons, how === "paired" ? complete : null); showChart(); if (grid) grid.refresh();
  }
  function drawSuper(d, groups, cmps, pairedExps) {
    const W = 560, H = 380, L = 64, R = 110, T = 20 + 22 * Math.min(cmps.length, 3), B = 50, o = graphOpts();
    const pal = o.palette === "mono" ? PALETTES.okabe : PALETTES[o.palette] || PALETTES.okabe, ecol = i => pal[i % pal.length];
    const vals = d.cells.map(x => x.v); let yt0 = niceTicks(Math.min(...vals), Math.max(...vals)), [lo, hi, yt] = userY(yt0[0], yt0[yt0.length - 1], yt0);
    const bw = (W - L - R) / d.conds.length, cx = i => L + bw * (i + 0.5), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const P = [svgOpen(W, H)]; axes(P, W, H, L, R, T, B, [], yt, cx, Y, "", o.ytitle || (d.head ? d.head[2] : "Value"));
    d.conds.forEach((c, i) => P.push(`<text x="${cx(i)}" y="${H - B + 20}" text-anchor="middle">${esc(c)}</text>`));
    P.push(clipOpen(L, T, W - R, H - B));
    // cells: jittered (deterministic) by rank within condition
    d.conds.forEach((c, i) => { const cs = d.cells.filter(x => x.c === c); cs.forEach((x, k) => { const j = (((k * 0.618034) % 1) - 0.5) * bw * 0.55;
      P.push(`<circle cx="${(cx(i) + j).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="2.3" fill="${ecol(d.exps.indexOf(x.e))}" fill-opacity="0.45"/>`); }); });
    if (pairedExps) pairedExps.forEach(e => P.push(`<polyline fill="none" stroke="${ecol(d.exps.indexOf(e))}" stroke-width="1.2" points="${d.conds.map((c, i) => `${cx(i)},${Y(d.mean[c + "\u0001" + e].m).toFixed(1)}`).join(" ")}"/>`));
    groups.forEach((g, i) => { const s = Stats.describe(g.values.length > 1 ? g.values : [g.values[0], g.values[0]]), w = bw * 0.28;
      P.push(`<line x1="${cx(i) - w}" y1="${Y(s.mean)}" x2="${cx(i) + w}" y2="${Y(s.mean)}" stroke="#000" stroke-width="2"/>`);
      if (g.values.length > 1) P.push(`<path d="M${cx(i)} ${Y(s.mean - s.sd)} V${Y(s.mean + s.sd)} M${cx(i) - w / 2} ${Y(s.mean - s.sd)} h${w} M${cx(i) - w / 2} ${Y(s.mean + s.sd)} h${w}" stroke="#000" stroke-width="1.4" fill="none"/>`); });
    d.conds.forEach((c, i) => d.exps.forEach((e, k) => { const q = d.mean[c + "\u0001" + e]; if (q) P.push(`<circle cx="${cx(i)}" cy="${Y(q.m)}" r="6" fill="${ecol(k)}" stroke="#000" stroke-width="1"/>`); }));
    P.push(clipClose());
    cmps.slice(0, 3).forEach((c, k) => { const ly = T - 10 - 22 * k; P.push(`<path d="M${cx(c.i) + 3} ${ly + 7} V${ly} H${cx(c.j) - 3} V${ly + 7}" fill="none" stroke="#000"/><text x="${(cx(c.i) + cx(c.j)) / 2}" y="${ly - 3}" text-anchor="middle">${o.pshow === "exact" ? fmtP(c.p) : stars(c.p)}</text>`); });
    d.exps.forEach((e, k) => P.push(`<circle cx="${W - R + 20}" cy="${T + 12 + 20 * k}" r="5" fill="${ecol(k)}" stroke="#000"/><text x="${W - R + 30}" y="${T + 16 + 20 * k}">${esc(e)}</text>`));
    P.push(`<text x="${W - R + 12}" y="${T + 22 + 20 * d.exps.length}" fill="#555" font-size="11">big = experiment mean</text>`);
    return P.join("") + "</svg>";
  }
  MODES.super = ["panelSuper", "tabSuper", runSuper];
  tab.onclick = () => setMode("super");
  $("sprun").onclick = runSuper; $("spexample").onclick = () => { $("spdata").value = SP_EXAMPLE; runSuper(); }; $("sptest").onchange = runSuper;
})();

// ---------- start empty; a calm prompt instead of an error; keep the work through a refresh ----------
(function () {
  const PARSED = { groups: "parsed", dose: "dparsed", xy: "xyparsed", table: "tabparsed", surv: "svparsed", many: "mparsed", two: "tfparsed", super: "spparsed" };
  for (const [m, entry] of Object.entries(MODES)) {
    const box = DATA_BOX[m], real = entry[2]; if (!box || !$(box)) continue;
    entry[2] = () => {
      if ($(box).value.trim() !== "") return real();
      clearOut(); if ($(PARSED[m])) $(PARSED[m]).textContent = "";
      $("result").innerHTML = welcome(m);
    };
  }
  // ---- look and feel: what a first-time user needs in the first five seconds ----
  const EX = { groups: ["example", () => EXAMPLE], dose: ["dexample", () => DEXAMPLE], xy: ["xyexample", () => XY_EXAMPLE], table: ["tabexample", () => TAB_EXAMPLE],
    surv: ["svexample", () => SURV_EXAMPLE], many: ["mexample", () => MANY_EXAMPLE], two: ["tfexample", () => TWO_EXAMPLE], super: ["spexample", () => window.SP_EXAMPLE_TEXT || ""] };
  const exText = m => { try { return EX[m][1]() || ""; } catch (e) { return ""; } };
  const ICON = `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect x="4" y="13" width="4.5" height="11" rx="1" fill="#1662c4"/><rect x="11.75" y="6" width="4.5" height="18" rx="1" fill="#1662c4" opacity=".75"/><rect x="19.5" y="16" width="4.5" height="8" rx="1" fill="#1662c4" opacity=".5"/></svg>`;
  function welcome(m) {
    const lines = exText(m).split("\n").slice(0, 5).map(l => l.split("\t").slice(0, 4));
    const fmt = lines.length > 1 ? `<p class="fmtcap">The layout this analysis expects</p><table class="fmt">${lines.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : "";
    return `<div class="empty"><div class="ico">${ICON}</div><h2>Your graph and statistics appear here</h2>
      <p>Paste a table from Excel or Google Sheets into the box on the left, or open a file. The analysis runs as soon as the data are in, on this computer; nothing is uploaded.</p>
      <div class="row"><button class="primary" data-act="open">Open Excel / CSV file</button><button data-act="example">Load example</button></div>${fmt}</div>`;
  }
  $("result").addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b || !EX[mode]) return;
    if (b.dataset.act === "example") $(EX[mode][0]).click();
    else { const o = $(DATA_BOX[mode]).closest("section").querySelector(".openxl"); if (o) o.click(); }
  });
  for (const [m, box] of Object.entries(DATA_BOX)) {
    const ta = $(box); if (!ta || !EX[m]) continue;
    const sec = ta.closest("section");
    // the buttons sit right under the data, not below every setting
    const exb = $(EX[m][0]), row = exb && exb.closest(".row");
    if (row && sec.contains(row)) { row.classList.add("actions"); const gw = ta.nextElementSibling && ta.nextElementSibling.classList.contains("gridwrap") ? ta.nextElementSibling : ta; gw.insertAdjacentElement("afterend", row); }
    // show the expected layout inside the empty box
    const lines = exText(m).split("\n").slice(0, 4).join("\n");
    if (lines) ta.placeholder = "Paste your table here, e.g.\n\n" + lines + "\n…";
    // paste = instant result; typing = result after a short pause
    let t = 0;
    ta.addEventListener("paste", () => setTimeout(() => { if (mode === m) MODES[m][2](); }, 0));
    ta.addEventListener("input", e => { if (e.inputType === "insertFromPaste") return; clearTimeout(t); t = setTimeout(() => { if (mode === m) MODES[m][2](); }, 700); });
  }
  // step numbers ("1. Paste your data") become small numbered circles
  document.querySelectorAll("main section.card > label").forEach(l => {
    const n = l.firstChild; if (!n || n.nodeType !== 3) return; const mm = n.textContent.match(/^(\d)\.\s+/); if (!mm) return;
    n.textContent = n.textContent.slice(mm[0].length); const s = document.createElement("span"); s.className = "step"; s.textContent = mm[1]; l.insertBefore(s, n);
  });
  // idle tools (download, share, edit graph, methods, R code) stay hidden until there is something to use them on
  const sync = () => document.body.classList.toggle("is-empty", !$("chart").querySelector("svg") && !$("result").querySelector("table:not(.fmt)"));
  const mo = new MutationObserver(sync); mo.observe($("chart"), { childList: true }); mo.observe($("result"), { childList: true, subtree: true }); sync();

  // the analysis in this tab is kept in sessionStorage: only this browser tab can read it, and the browser deletes it
  // when the tab is closed. It is never sent anywhere. The checks (?check=...) start clean and save nothing.
  const KEY = "figrigor.tab.v1", checking = /[?&]check=/.test(location.search);
  if (!checking) addEventListener("pagehide", () => { try { sessionStorage.setItem(KEY, JSON.stringify(getState())); } catch (e) { } });
  let saved = null; if (!checking) try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { }
  if (location.hash.startsWith("#d=")) return; // a share link loads its own analysis
  if (saved) setState(saved); else setMode(mode);
})();
