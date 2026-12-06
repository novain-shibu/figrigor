// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Three more analyses: XY (regression + correlation), contingency tables, survival. Runs locally; nothing is sent anywhere.
const XY_EXAMPLE = "Concentration\tAbsorbance\n0\t0.052\n5\t0.161\n10\t0.247\n20\t0.471\n40\t0.902\n60\t1.318\n80\t1.791\n100\t2.205";
const TAB_EXAMPLE = "\tResponded\tNo response\nNew drug\t18\t7\nPlacebo\t9\t16";
const SURV_EXAMPLE = "Days\tDied (1) or censored (0)\tGroup\n5\t1\tControl\n8\t1\tControl\n12\t1\tControl\n12\t0\tControl\n15\t1\tControl\n21\t1\tControl\n24\t0\tControl\n30\t1\tControl\n9\t1\tTreated\n18\t1\tTreated\n25\t0\tTreated\n31\t1\tTreated\n40\t0\tTreated\n44\t1\tTreated\n52\t0\tTreated\n60\t0\tTreated";

function splitRows(text) { // the shared cleanup (titles, notes, units, summary rows, "ND"); notes/warns ride on the array
  const G = cleanGrid(text), rows = G.error ? [] : G.rows;
  rows.error = G.error; rows.notes = G.notes || []; rows.warns = G.warns || []; return rows;
}
const num = s => { const v = toNumber(s ?? ""); return typeof v === "number" ? v : null; };
const tidyNote = rows => (rows.notes.length ? " · " + rows.notes.join(" ") : "");
function warnBox(w) { return w.length ? `<div class="warn" style="margin-top:10px">${w.map(x => "⚠ " + esc(x)).join("<br>")}</div>` : ""; }
function svgOpen(W, H) { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif" font-size="13"><rect width="${W}" height="${H}" fill="#fff"/>`; }
function axes(P, W, H, L, R, T, B, xt, yt, X, Y, xlab, ylab) {
  const go = graphOpts(); if (go.xtitle) xlab = go.xtitle; if (go.ytitle) ylab = go.ytitle;
  P.push(`<line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#000" stroke-width="1.2"/><line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#000" stroke-width="1.2"/>`);
  for (const t of yt) P.push(`<line x1="${L - 5}" y1="${Y(t)}" x2="${L}" y2="${Y(t)}" stroke="#000"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`);
  for (const t of xt) P.push(`<line x1="${X(t)}" y1="${H - B}" x2="${X(t)}" y2="${H - B + 5}" stroke="#000"/><text x="${X(t)}" y="${H - B + 20}" text-anchor="middle">${t}</text>`);
  P.push(`<text data-edit="xtitle" x="${(L + W - R) / 2}" y="${H - 12}" text-anchor="middle" fill="#444">${esc(xlab)}</text>`);
  P.push(`<text data-edit="ytitle" transform="translate(16 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" fill="#444">${esc(ylab)}</text>`);
}
const COLORS = ["#222222", "#2457c5", "#c0392b", "#1e8449", "#8e44ad", "#b9770e"];
function pc(i) { const o = graphOpts(); return o.palette === "mono" ? o.color : PALETTES[o.palette][i % PALETTES[o.palette].length]; }
// Applies the shared graph editor to any tab's SVG: physical width (mm), true point-size fonts, graph title.
function finishSVG(svg) {
  const o = graphOpts(), m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); if (!m) return svg;
  const W = +m[1], H = +m[2], base = 13, fs = o.widthMM ? o.fontPt * 0.3528 * W / o.widthMM : base, k = fs / base;
  if (o.widthMM) svg = svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${o.widthMM}mm" height="${(o.widthMM * H / W).toFixed(2)}mm"`);
  if (k !== 1) svg = svg.replace(/font-size="([\d.]+)"/g, (_, v) => `font-size="${(v * k).toFixed(2)}"`);
  if (o.title && !svg.includes('data-gtitle')) svg = svg.replace(/(<rect width="[\d.]+" height="[\d.]+" fill="#fff"\/>)/, `$1<text data-gtitle="1" x="${W / 2}" y="${(fs * 1.1).toFixed(1)}" text-anchor="middle" font-weight="bold">${esc(o.title)}</text>`);
  return svg;
}
function showChart() { if (mode !== "groups" && lastSVG) lastSVG = finishSVG(lastSVG); $("chart").innerHTML = lastSVG; }

// ---------- XY: regression and correlation ----------
function runXY() {
  const rows = splitRows($("xydata").value), res = $("result"), warns = [...rows.warns];
  if (rows.error) { clearOut(); $("xyparsed").textContent = ""; res.innerHTML = `<p class="warn">${esc(rows.error)}</p>`; return; }
  if (rows.length < 2) { clearOut(); res.innerHTML = `<p class="warn">Need a header row and at least 3 rows of X and Y.</p>`; return; }
  const head = rows[0], pts = []; let dropped = 0;
  rows.slice(1).forEach(r => { const x = num(r[0]), y = num(r[1]); if (x !== null && y !== null) pts.push([x, y]); else dropped++; });
  $("xyparsed").textContent = `${pts.length} X-Y pairs` + (dropped ? `, ${dropped} rows left out (missing or not a number)` : "") + tidyNote(rows);
  if (pts.length < 3) { clearOut(); res.innerHTML = `<p class="warn">Need at least 3 complete X-Y pairs.</p>`; return; }
  const x = pts.map(p => p[0]), y = pts.map(p => p[1]);
  if (new Set(x).size < 2) { clearOut(); res.innerHTML = `<p class="warn">All X values are the same; a line cannot be fitted.</p>`; return; }
  const g = Stats.linReg(x, y), pr = Stats.pearson(x, y), sp = Stats.spearman(x, y);
  if (pts.length < 6) warns.push(`Only ${pts.length} points: the line and correlation are very uncertain.`);
  const big = pts.filter(([a, b]) => Math.abs((b - g.intercept - g.slope * a) / g.syx) > 3).length;
  if (big) warns.push(`${big} point(s) sit more than 3 standard deviations from the line. Check them for typing errors before trusting the fit.`);
  if (Math.abs(pr.r - sp.rho) > 0.2) warns.push("Pearson and Spearman disagree a lot: the relationship may be curved, or driven by a few extreme points. Look at the graph.");
  const xl = head[0] || "X", yl = head[1] || "Y";
  res.innerHTML = `<h2>Linear regression and correlation</h2>
    <div class="plain">${esc(yl)} = ${fmt(g.slope)} × ${esc(xl)} + ${fmt(g.intercept)}. The slope is ${g.p < 0.05 ? "" : "not "}clearly different from zero (${fmtP(g.p)}); R² = ${fmt(g.r2)}, so the line explains ${Number((100 * g.r2).toPrecision(4))}% of the variation in ${esc(yl)}.</div>
    <table><tr><th></th><th>Best fit</th><th>Std. error</th><th>95% CI</th></tr>
    <tr><td>Slope</td><td>${fmt(g.slope)}</td><td>${fmt(g.seSlope)}</td><td>${fmt(g.slopeCI[0])} to ${fmt(g.slopeCI[1])}</td></tr>
    <tr><td>Y-intercept</td><td>${fmt(g.intercept)}</td><td>${fmt(g.seInt)}</td><td>${fmt(g.intCI[0])} to ${fmt(g.intCI[1])}</td></tr>
    <tr><td>X-intercept</td><td>${fmt(g.xIntercept)}</td><td></td><td></td></tr>
    <tr><td>R²</td><td>${fmt(g.r2)}</td><td></td><td></td></tr><tr><td>Sy.x</td><td>${fmt(g.syx)}</td><td></td><td></td></tr>
    <tr><td>F (1, ${g.df})</td><td>${fmt(g.F)}</td><td colspan="2">${fmtP(g.p)}</td></tr></table>
    <table style="margin-top:12px"><tr><th>Correlation</th><th>Coefficient</th><th>95% CI</th><th>P</th></tr>
    <tr><td>Pearson r</td><td>${fmt(pr.r)}</td><td>${pr.ci95 ? fmt(pr.ci95[0]) + " to " + fmt(pr.ci95[1]) : "needs 4+ pairs"}</td><td>${fmtP(pr.p)}</td></tr>
    <tr><td>Spearman rho</td><td>${fmt(sp.rho)}</td><td></td><td>${fmtP(sp.p)}</td></tr></table>${warnBox(warns)}`;
  $("rcode").textContent = ["# Reproduces the numbers above (base R)", `x <- ${rvec(x)}  # ${xl}`, `y <- ${rvec(y)}  # ${yl}`, "fit <- lm(y ~ x); summary(fit); confint(fit)", "cor.test(x, y)", "cor.test(x, y, method = \"spearman\", exact = FALSE)"].join("\n");
  $("methods").textContent = `The relationship between ${xl} and ${yl} was analysed by simple linear regression (least squares) on ${pts.length} X-Y pairs; the slope is reported with its 95% confidence interval and tested against zero. Pearson's correlation coefficient (95% CI by Fisher's z transformation) and Spearman's rank correlation (P from the t approximation) were also computed. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
  const W = 560, H = 380, L = 64, R = 20, T = 20, B = 56;
  let xlo = Math.min(...x), xhi = Math.max(...x); const px = (xhi - xlo) * 0.05; xlo -= px; xhi += px;
  const xt = niceTicks(xlo, xhi); xlo = Math.min(xlo, xt[0]); xhi = Math.max(xhi, xt[xt.length - 1]);
  const ly = [g.intercept + g.slope * xlo, g.intercept + g.slope * xhi];
  let ylo = Math.min(...y, ...ly), yhi = Math.max(...y, ...ly); let yt = niceTicks(ylo, yhi); ylo = Math.min(ylo, yt[0]); yhi = Math.max(yhi, yt[yt.length - 1]); [ylo, yhi, yt] = userY(ylo, yhi, yt);
  const X = v => L + (W - L - R) * (v - xlo) / (xhi - xlo), Y = v => T + (H - T - B) * (1 - (v - ylo) / (yhi - ylo));
  const P = [svgOpen(W, H)]; axes(P, W, H, L, R, T, B, xt, yt, X, Y, xl, yl);
  P.push(clipOpen(L, T, W - R, H - B), `<line x1="${X(xlo)}" y1="${Y(ly[0])}" x2="${X(xhi)}" y2="${Y(ly[1])}" stroke="#2457c5" stroke-width="2"/>`);
  pts.forEach(([a, b]) => P.push(`<circle cx="${X(a)}" cy="${Y(b)}" r="3.6" fill="#222" fill-opacity="0.8"/>`));
  lastSVG = P.join("") + clipClose() + "</svg>"; showChart();
}

// ---------- contingency tables ----------
function runTable() {
  let rows = splitRows($("tabdata").value); const res = $("result"), warns = [...rows.warns];
  if (rows.error) { clearOut(); $("tabparsed").textContent = ""; res.innerHTML = `<p class="warn">${esc(rows.error)}</p>`; return; }
  const totCol = rows.length ? rows[0].map((h, j) => (j > 0 && SUMMARY.test(h) ? j : -1)).filter(j => j > 0) : [];
  if (totCol.length) { const n = rows.notes, w = rows.warns; rows = rows.map(r => r.filter((_, j) => !totCol.includes(j))); rows.notes = n; rows.warns = w;
    warns.push(`Column ${totCol.map(j => `“${splitRows($("tabdata").value)[0][j]}”`).join(", ")} holds totals, not a category, and was left out.`); }
  if (rows.length < 3) { clearOut(); res.innerHTML = `<p class="warn">Paste a table: column names in the first row, row names in the first column, counts inside.</p>`; return; }
  const cols = rows[0].slice(1), names = [], tab = []; let bad = 0;
  rows.slice(1).forEach(r => { const v = cols.map((_, j) => num(r[j + 1])); if (v.some(c => c === null || c < 0 || c !== Math.floor(c))) bad++; else { names.push(r[0]); tab.push(v); } });
  $("tabparsed").textContent = `${tab.length} rows × ${cols.length} columns` + (bad ? `, ${bad} rows left out (counts must be whole numbers ≥ 0)` : "") + tidyNote(rows);
  if (tab.length < 2 || cols.length < 2) { clearOut(); res.innerHTML = `<p class="warn">Need at least a 2 × 2 table of counts.</p>`; return; }
  const rs = tab.map(r => r.reduce((a, b) => a + b, 0)), cs = cols.map((_, j) => tab.reduce((a, r) => a + r[j], 0));
  if (rs.some(v => v === 0) || cs.some(v => v === 0)) { clearOut(); res.innerHTML = `<p class="warn">A row or column adds up to zero; remove it.</p>`; return; }
  const is22 = tab.length === 2 && cols.length === 2, chi = Stats.chiSquare(tab, false), html = [];
  if (is22) {
    const f = Stats.fisher2x2(tab), useF = true; // Fisher is exact for any 2 x 2 table, so it leads; chi-square shown for comparison
    html.push(`<h2>2 × 2 table: ${useF ? "Fisher's exact test" : "chi-square test"}</h2>
      <div class="plain">${useF ? `Fisher's exact test, ${fmtP(f.p)}` : `Chi-square = ${fmt(chi.X2)}, df = 1, ${fmtP(chi.p)}`}. ${esc(names[0])}: ${(100 * tab[0][0] / rs[0]).toFixed(1)}% ${esc(cols[0])}; ${esc(names[1])}: ${(100 * tab[1][0] / rs[1]).toFixed(1)}% ${esc(cols[0])}.</div>
      <table><tr><th>Test</th><th>Statistic</th><th>P</th></tr>
      <tr><td>Fisher's exact (two-sided)</td><td></td><td>${fmtP(f.p)}</td></tr>
      <tr><td>Chi-square</td><td>${fmt(chi.X2)}</td><td>${fmtP(chi.p)}</td></tr>
      <tr><td>Chi-square with Yates correction</td><td>${fmt(Stats.chiSquare(tab, true).X2)}</td><td>${fmtP(Stats.chiSquare(tab, true).p)}</td></tr></table>
      ${f.orCI ? `<table style="margin-top:12px"><tr><th>Effect size</th><th>Value</th><th>95% CI</th></tr>
      <tr><td>Odds ratio</td><td>${fmt(f.oddsRatio)}</td><td>${fmt(f.orCI[0])} to ${fmt(f.orCI[1])} (Woolf)</td></tr>
      <tr><td>Relative risk</td><td>${fmt(f.relativeRisk)}</td><td>${fmt(f.rrCI[0])} to ${fmt(f.rrCI[1])} (Katz log)</td></tr></table>` : ""}`);
    if (chi.lowExpected) warns.push("Some expected counts are below 5, so the chi-square P values are not reliable here; report Fisher's exact test.");
    if (!f.orCI) warns.push("A cell is zero, so the odds ratio and relative risk cannot be estimated with a confidence interval.");
  } else {
    html.push(`<h2>${tab.length} × ${cols.length} table: chi-square test</h2>
      <div class="plain">Chi-square = ${fmt(chi.X2)}, df = ${chi.df}, ${fmtP(chi.p)}: the distribution across ${esc(cols.join(", "))} ${chi.p < 0.05 ? "differs" : "is not clearly different"} between rows.</div>`);
    if (chi.lowExpected) warns.push(`${chi.lowExpected} cell(s) have an expected count below 5; the chi-square P may be wrong. Merge small categories or collect more data.`);
  }
  res.innerHTML = html.join("") + warnBox(warns);
  $("rcode").textContent = ["# Reproduces the numbers above (base R)", `tab <- matrix(c(${tab.flat().join(", ")}), nrow = ${tab.length}, byrow = TRUE, dimnames = list(c(${names.map(rq).join(", ")}), c(${cols.map(rq).join(", ")})))`,
    ...(is22 ? ["fisher.test(tab)  # P value (its odds ratio is the conditional estimate, which differs slightly from a/b / c/d)"] : []), "chisq.test(tab, correct = FALSE)", ...(is22 ? ["chisq.test(tab, correct = TRUE)  # Yates"] : [])].join("\n");
  $("methods").textContent = is22 ? `The 2 × 2 table was analysed with Fisher's exact test (two-sided); the odds ratio and relative risk are reported with 95% confidence intervals. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`
    : `The ${tab.length} × ${cols.length} contingency table was analysed with Pearson's chi-square test. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
  // stacked percentage bars
  const W = 560, H = 360, L = 64, R = 150, T = 20, B = 56, bw = Math.min(90, (W - L - R) / tab.length * 0.6);
  const X = i => L + (W - L - R) * (i + 0.5) / tab.length, Y = v => T + (H - T - B) * (1 - v / 100);
  const P = [svgOpen(W, H)]; axes(P, W, H, L, R, T, B, [], [0, 25, 50, 75, 100], X, Y, "", "Percent of row");
  tab.forEach((r, i) => { let acc = 0; r.forEach((v, j) => { const p = 100 * v / rs[i];
    P.push(`<rect x="${X(i) - bw / 2}" y="${Y(acc + p)}" width="${bw}" height="${Y(acc) - Y(acc + p)}" fill="${pc(j + 1)}" fill-opacity="${j === 0 ? 0.9 : 0.45}" stroke="#000" stroke-width="0.6"/>`); acc += p; });
    P.push(`<text x="${X(i)}" y="${H - B + 20}" text-anchor="middle">${esc(names[i])}</text>`); });
  cols.forEach((c, j) => P.push(`<rect x="${W - R + 16}" y="${T + 10 + 20 * j}" width="12" height="12" fill="${pc(j + 1)}" fill-opacity="${j === 0 ? 0.9 : 0.45}" stroke="#000" stroke-width="0.6"/><text x="${W - R + 34}" y="${T + 21 + 20 * j}">${esc(c)}</text>`));
  lastSVG = P.join("") + "</svg>"; showChart();
}

// ---------- survival ----------
function runSurv() {
  const rows = splitRows($("svdata").value), res = $("result"), warns = [...rows.warns];
  if (rows.error) { clearOut(); $("svparsed").textContent = ""; res.innerHTML = `<p class="warn">${esc(rows.error)}</p>`; return; }
  const EV1 = /^(dead|died|death|deceased|event|yes|y|true|relapse|relapsed|progressed|progression|failed|failure)$/i, EV0 = /^(alive|censored|cens|no|n|false|lost|lost to follow-?up|survived|surviving|event-?free)$/i, words = new Set();
  const ev = s => { const v = num(s); if (v !== null) return v; s = String(s ?? "").trim(); if (EV1.test(s)) { words.add(s); return 1; } if (EV0.test(s)) { words.add(s); return 0; } return null; };
  if (rows.length < 3) { clearOut(); res.innerHTML = `<p class="warn">Need columns: time, event (1 = event, 0 = censored), and optionally group.</p>`; return; }
  const head = rows[0], T0 = [], E0 = [], G0 = []; let bad = 0;
  rows.slice(1).forEach(r => { const t = num(r[0]), e = ev(r[1]); if (t === null || t < 0 || (e !== 0 && e !== 1)) { bad++; return; } T0.push(t); E0.push(e); G0.push(r[2] ? r[2] : "All"); });
  const groups = [...new Set(G0)];
  $("svparsed").textContent = `${T0.length} subjects in ${groups.length} group(s)` + (bad ? `, ${bad} rows left out (time must be ≥ 0, event must be 1 or 0)` : "") + (words.size ? ` · Events written as words were read as 1 = event, 0 = censored (${[...words].slice(0, 4).map(w => `“${w}”`).join(", ")}).` : "") + tidyNote(rows);
  if (T0.length < 2) { clearOut(); res.innerHTML = `<p class="warn">Need at least 2 subjects.</p>`; return; }
  const tmax = Math.max(...T0), xt = niceTicks(0, tmax), xhi = Math.max(tmax, xt[xt.length - 1]);
  const fits = groups.map(g => { const ix = G0.map((v, i) => v === g ? i : -1).filter(i => i >= 0); return { g, km: Stats.kaplanMeier(ix.map(i => T0[i]), ix.map(i => E0[i])), time: ix.map(i => T0[i]), ev: ix.map(i => E0[i]) }; });
  const html = [`<h2>Survival: Kaplan-Meier${groups.length > 1 ? " and log-rank test" : ""}</h2>`];
  let lr = null;
  if (groups.length > 1) { lr = Stats.logRank(T0, E0, G0);
    html.push(`<div class="plain">Survival ${lr.p < 0.05 ? "differs" : "is not clearly different"} between groups: log-rank chi-square = ${fmt(lr.chisq)}, df = ${lr.df}, ${fmtP(lr.p)}.</div>`); }
  html.push(`<table><tr><th>Group</th><th>Subjects</th><th>Events</th><th>Median survival (95% CI)</th>${lr ? "<th>Observed / expected events</th>" : ""}</tr>
    ${fits.map((f, i) => `<tr><td>${esc(f.g)}</td><td>${f.km.n}</td><td>${f.km.events}</td><td>${f.km.median === null ? "not reached" : fmt(f.km.median)} (${f.km.medianLower === null ? "not reached" : fmt(f.km.medianLower)} to ${f.km.medianUpper === null ? "not reached" : fmt(f.km.medianUpper)})</td>${lr ? `<td>${lr.observed[lr.groups.indexOf(f.g)]} / ${fmt(lr.expected[lr.groups.indexOf(f.g)])}</td>` : ""}</tr>`).join("")}</table>`);
  let cox = null;
  if (groups.length > 1) { try { cox = Stats.coxph(T0, E0, G0, groups); } catch (e) { warns.push("Hazard ratio could not be computed: " + e.message); }
    if (cox && cox.terms.every(t => Number.isFinite(t.hr) && Number.isFinite(t.se) && t.se < 50)) {
      html.push(`<h2 style="margin-top:12px">Hazard ratio (Cox proportional hazards)</h2><table><tr><th>Group vs ${esc(groups[0])}</th><th>Hazard ratio</th><th>95% CI</th><th>P (Wald)</th></tr>
        ${cox.terms.map(t => `<tr><td>${esc(t.group)}</td><td>${fmt(t.hr)}</td><td>${fmt(t.lower)} to ${fmt(t.upper)}</td><td>${fmtP(t.p)}</td></tr>`).join("")}</table>
        <p class="hint">Hazard ratio above 1 = events happen faster than in ${esc(groups[0])} (the first group in your data is the reference). Likelihood ratio test: chi-square = ${fmt(cox.lrChisq)}, df = ${cox.lrDf}, ${fmtP(cox.lrP)}. Ties handled by Efron's method (as R).</p>`);
    } else if (cox) { warns.push("A group has no events (or all of them), so its hazard ratio is infinite or zero and is not shown."); cox = null; } }
  fits.forEach(f => { if (f.km.events < 5) warns.push(`Group "${f.g}" has only ${f.km.events} event(s); its curve and median are very uncertain.`); });
  if (lr) warns.push("The log-rank test assumes the groups' hazards stay in proportion over time. If the curves cross, its P can mislead.");
  res.innerHTML = html.join("") + warnBox(warns);
  $("rcode").textContent = ["# Reproduces the numbers above (the survival package ships with R)", "library(survival)", `time <- ${rvec(T0)}`, `event <- ${rvec(E0)}`, `group <- c(${G0.map(rq).join(", ")})`,
    ...(groups.length > 1 ? [`group <- factor(group, levels = c(${groups.map(rq).join(", ")}))  # first group = reference`] : []),
    groups.length > 1 ? "fit <- survfit(Surv(time, event) ~ group)" : "fit <- survfit(Surv(time, event) ~ 1)", "summary(fit); print(fit)  # medians with 95% CI", ...(groups.length > 1 ? ["survdiff(Surv(time, event) ~ group)  # log-rank", "summary(coxph(Surv(time, event) ~ group))  # hazard ratio, 95% CI"] : []),
    `summary(fit, times = c(${xt.join(", ")}))  # number at risk`].join("\n");
  $("methods").textContent = `Survival was estimated by the Kaplan-Meier method (standard errors by Greenwood's formula)${lr ? " and compared between groups with the log-rank (Mantel-Cox) test" : ""}. Censored observations are shown as tick marks. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
  if (cox) $("methods").textContent = $("methods").textContent.replace(" Censored observations", ` Hazard ratios with 95% confidence intervals were estimated by Cox proportional hazards regression (Efron's method for ties), with ${groups[0]} as the reference group. Censored observations`);
  const nr = fits.length, atRiskH = 22 + 17 * nr, W = 560, H = 380 + atRiskH, L = 64, R = 130, T = 20, B = 56 + atRiskH;
  const X = v => L + (W - L - R) * v / xhi, Y = v => T + (H - T - B) * (1 - v / 100);
  const P = [svgOpen(W, H)]; axes(P, W, H - atRiskH, L, R, T, B - atRiskH, xt, [0, 25, 50, 75, 100], X, Y, head[0] || "Time", "Percent survival");
  // number at risk under the x axis (subjects still followed at each tick time: time >= tick)
  const ty = H - atRiskH + 6; P.push(`<text x="8" y="${ty + 10}" font-weight="bold">Number at risk</text>`);
  fits.forEach((f, i) => { const yy = ty + 27 + 17 * i;
    P.push(`<text x="${L - 16}" y="${yy}" text-anchor="end" fill="${pc(i)}">${esc(groups.length > 1 ? f.g : "All")}</text>`);
    xt.forEach(t => P.push(`<text x="${X(t)}" y="${yy}" text-anchor="middle">${f.time.filter(v => v >= t).length}</text>`)); });
  fits.forEach((f, i) => { const col = pc(i); let s = 1, pts = [`${X(0)},${Y(100)}`];
    f.km.steps.forEach(st => { pts.push(`${X(st.t)},${Y(100 * s)}`); s = st.surv; pts.push(`${X(st.t)},${Y(100 * s)}`); });
    pts.push(`${X(Math.max(...f.time))},${Y(100 * s)}`);
    P.push(`<polyline fill="none" stroke="${col}" stroke-width="2" points="${pts.join(" ")}"/>`);
    f.time.forEach((t, j) => { if (!f.ev[j]) { const sv = [{ t: 0, surv: 1 }, ...f.km.steps].filter(st => st.t <= t).pop().surv; P.push(`<line x1="${X(t)}" y1="${Y(100 * sv) - 5}" x2="${X(t)}" y2="${Y(100 * sv) + 5}" stroke="${col}" stroke-width="1.5"/>`); } });
    if (groups.length > 1) P.push(`<line x1="${W - R + 14}" y1="${T + 16 + 20 * i}" x2="${W - R + 34}" y2="${T + 16 + 20 * i}" stroke="${col}" stroke-width="2.5"/><text x="${W - R + 40}" y="${T + 20 + 20 * i}">${esc(f.g)}</text>`); });
  lastSVG = P.join("") + "</svg>"; showChart();
}

// ---------- wiring for the new tabs ----------
const MODES = { groups: ["panelGroups", "tabGroups", () => run()], dose: ["panelDose", "tabDose", () => runDose()],
  xy: ["panelXY", "tabXY", runXY], table: ["panelTable", "tabTable", runTable], surv: ["panelSurv", "tabSurv", runSurv] };
setMode = function (m) { mode = m; if (m !== "groups") $("figlegend").textContent = ""; for (const [k, [p, t]] of Object.entries(MODES)) { $(p).classList.toggle("hidden", k !== m); $(t).classList.toggle("on", k === m); } MODES[m][2](); };
for (const [k, [, t]] of Object.entries(MODES)) $(t).onclick = () => setMode(k);
$("xyrun").onclick = runXY; $("tabrun").onclick = runTable; $("svrun").onclick = runSurv;
$("xyexample").onclick = () => { $("xydata").value = XY_EXAMPLE; runXY(); };
$("tabexample").onclick = () => { $("tabdata").value = TAB_EXAMPLE; runTable(); };
$("svexample").onclick = () => { $("svdata").value = SURV_EXAMPLE; runSurv(); };
$("xydata").value = XY_EXAMPLE; $("tabdata").value = TAB_EXAMPLE; $("svdata").value = SURV_EXAMPLE;
