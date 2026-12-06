// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Many measurements at once (panels of genes, cytokines, metabolites...), share by link, save/open project.
// Everything runs locally. A share link carries the data inside the part after '#', which browsers never send to a server.

// ---------- example: 8 + 8 samples, 12 readouts, 3 real effects (fixed numbers from a seeded generator) ----------
const MANY_EXAMPLE = (() => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const names = ["IL-6", "TNF-a", "IL-1b", "IL-10", "IFN-g", "IL-8", "MCP-1", "IL-4", "IL-2", "IL-17A", "VEGF", "GM-CSF"];
  const base = [40, 25, 12, 30, 18, 55, 80, 9, 14, 6, 120, 10], effect = [2.6, 1.9, 1, 0.55, 1, 1.15, 1, 1, 1, 1, 1, 1];
  const rows = ["Sample\tGroup\t" + names.join("\t")];
  for (let i = 0; i < 16; i++) { const g = i < 8 ? "Control" : "Treated";
    rows.push(`S${i + 1}\t${g}\t` + base.map((b, j) => (b * (g === "Treated" ? effect[j] : 1) * Math.exp(0.25 * norm())).toFixed(1)).join("\t")); }
  return rows.join("\n");
})();

function parseMany(text) {
  const rows = splitRows(text); if (rows.error) return { error: rows.error };
  if (rows.length < 3) return { error: "Paste one row per sample: a group column and one column per measurement, names in the first row." };
  const head = rows[0], body = rows.slice(1), W = head.length;
  const textCols = []; for (let c = 0; c < W; c++) { const t = body.filter(r => r[c] && toNumber(r[c]) === undefined).length; if (t >= body.length / 2) textCols.push(c); }
  if (!textCols.length) return { error: "Need a column that says which group each sample is in (e.g. Control / Treated)." };
  const gcol = textCols.map(c => [c, new Set(body.map(r => r[c])).size]).filter(([, k]) => k >= 2).sort((a, b) => a[1] - b[1])[0];
  if (!gcol) return { error: "The group column needs at least two different group names." };
  const gc = gcol[0], groups = [...new Set(body.map(r => r[gc]).filter(Boolean))];
  const vars = []; for (let c = 0; c < W; c++) { if (textCols.includes(c)) continue;
    const by = groups.map(g => body.filter(r => r[gc] === g).map(r => toNumber(r[c] === undefined ? "" : r[c])).filter(v => typeof v === "number"));
    if (by.some(v => v.length)) vars.push({ name: head[c] || `Column ${c + 1}`, by }); }
  return { groups, vars, groupCol: head[gc] || "Group", notes: rows.notes, warns: rows.warns };
}

function runMany() {
  const d = parseMany($("mdata").value), res = $("result");
  if (d.error) { clearOut(); res.innerHTML = `<p class="warn">${esc(d.error)}</p>`; return; }
  const ref = $("mref"), prev = ref.value;
  ref.innerHTML = d.groups.map(g => `<option>${esc(g)}</option>`).join(""); if (d.groups.includes(prev)) ref.value = prev;
  const refIdx = d.groups.indexOf(ref.value), rank = $("mtest").value === "rank", corr = $("mcorr").value, k = d.groups.length;
  $("mparsed").textContent = `${d.vars.length} measurements · groups: ${d.groups.map((g, i) => `${g} (n=${Math.max(...d.vars.map(v => v.by[i].length))})`).join(", ")}` + (d.notes.length ? " · " + d.notes.join(" ") : "");
  const warns = [...d.warns], out = [];
  for (const v of d.vars) {
    const ok = v.by.every(a => a.length >= 2); if (!ok) { warns.push(`"${v.name}" skipped: a group has fewer than 2 values.`); continue; }
    let p, stat;
    try {
      if (k === 2) { const [a, b] = refIdx === 0 ? v.by : [v.by[1], v.by[0]];
        const r = rank ? Stats.mannWhitney(b, a) : Stats.tTestWelch(b, a); p = r.p; stat = rank ? `U ${fmt(Math.min(r.U, a.length * b.length - r.U))}` : `t ${fmt(r.t)}`;
        const ma = Stats.mean(a), mb = Stats.mean(b);
        out.push({ name: v.name, p, stat, means: [ma, mb], diff: mb - ma, fc: ma > 0 && mb > 0 ? mb / ma : null, v });
      } else { const r = rank ? Stats.kruskalWallis(v.by) : Stats.anovaOneWay(v.by); p = r.p; stat = rank ? `H ${fmt(r.H)}` : `F ${fmt(r.F)}`;
        out.push({ name: v.name, p, stat, means: v.by.map(Stats.mean), v }); }
    } catch (e) { warns.push(`"${v.name}" could not be tested: ${e.message}`); }
  }
  if (!out.length) { clearOut(); res.innerHTML = `<p class="warn">No measurement could be tested.</p>` + warnBox(warns); return; }
  const q = corr === "holm" ? Stats.pAdjustHolm(out.map(o => o.p)) : Stats.pAdjustBH(out.map(o => o.p));
  out.forEach((o, i) => o.q = q[i]); out.sort((a, b) => a.p - b.p);
  const hits = out.filter(o => o.q < 0.05), qName = corr === "holm" ? "Holm-adjusted P" : "q (FDR)";
  const testName = k === 2 ? (rank ? "Mann-Whitney test" : "Welch t-test") : (rank ? "Kruskal-Wallis test" : "one-way ANOVA");
  const other = k === 2 ? d.groups[1 - refIdx] : null;
  res.innerHTML = `<h2>${out.length} measurements tested (${testName} on each)</h2>
    <div class="plain"><b>${hits.length}</b> of ${out.length} differ after correcting for testing ${out.length} things at once (${corr === "holm" ? "Holm" : "Benjamini-Hochberg false discovery rate"}, 5%)${hits.length ? ": " + hits.slice(0, 8).map(o => esc(o.name)).join(", ") + (hits.length > 8 ? "…" : "") : ""}. Without the correction, ${out.filter(o => o.p < 0.05).length} would look "significant".</div>
    <table><tr><th>Measurement</th>${k === 2 ? `<th>Mean ${esc(d.groups[refIdx])}</th><th>Mean ${esc(other)}</th><th>Fold change</th>` : d.groups.map(g => `<th>Mean ${esc(g)}</th>`).join("")}<th>Test</th><th>P</th><th>${qName}</th><th></th></tr>
    ${out.map((o, i) => `<tr${o.q < 0.05 ? ' style="font-weight:600"' : ""}><td>${esc(o.name)}</td>${o.means.map(m => `<td>${fmt(m)}</td>`).join("")}${k === 2 ? `<td>${o.fc ? fmt(o.fc, 3) + "×" : "–"}</td>` : ""}<td>${o.stat}</td><td>${fmtP(o.p).replace("P = ", "").replace("P ", "")}</td><td>${fmtP(o.q).replace("P = ", "").replace("P ", "")}</td><td><button class="mopen" data-i="${i}">Open</button></td></tr>`).join("")}</table>
    <p class="hint">"Open" sends one measurement to the Compare groups tab for its full graph, post-tests and reviewer check.</p>` +
    warnBox(warns.concat(out.length >= 5 && Math.min(...d.vars.map(v => Math.min(...v.by.map(a => a.length)))) < 4 ? ["With fewer than 4 samples per group, a panel this size has little power; a 'no difference' result is weak evidence."] : []));
  res.querySelectorAll(".mopen").forEach(b => b.onclick = () => { const o = out[+b.dataset.i], n = Math.max(...o.v.by.map(a => a.length));
    $("data").value = d.groups.join("\t") + "\n" + Array.from({ length: n }, (_, r) => o.v.by.map(a => a[r] === undefined ? "" : a[r]).join("\t")).join("\n");
    $("test").value = rank ? (k === 2 ? "mw" : "kw") : (k === 2 ? "welch" : "anova"); setMode("groups"); window.scrollTo(0, 0); });
  $("methods").textContent = `Each of ${out.length} measurements was compared between ${d.groups.join(" and ")} with ${k === 2 ? (rank ? "a two-tailed Mann-Whitney test" : "a two-tailed Welch t-test") : (rank ? "the Kruskal-Wallis test" : "one-way ANOVA")}. P values were adjusted for multiple testing with the ${corr === "holm" ? "Holm method" : "Benjamini-Hochberg false discovery rate method"}; adjusted values below 0.05 were considered significant. Analyses were performed with figrigor, whose statistics are checked against R and SciPy by a public test suite.`;
  $("rcode").textContent = ["# Reproduces the table above (base R). Save your table as data.tsv (tab-separated) first.",
    `d <- read.delim("data.tsv", check.names = FALSE)`, `g <- factor(d[[${rq(d.groupCol)}]], levels = c(${d.groups.map(rq).join(", ")}))`,
    `vars <- c(${out.map(o => rq(o.name)).join(", ")})`,
    `p <- sapply(vars, function(v) ${k === 2 ? (rank ? "wilcox.test(d[[v]] ~ g)$p.value" : "t.test(d[[v]] ~ g)$p.value") : (rank ? "kruskal.test(d[[v]], g)$p.value" : "summary(aov(d[[v]] ~ g))[[1]][1, 5]")})`,
    `data.frame(P = p, adjusted = p.adjust(p, "${corr === "holm" ? "holm" : "BH"}"))[order(p), ]`].join("\n");
  // chart: volcano for 2 groups, bar chart of -log10(adjusted P) for 3+
  const Wd = 560, H = 400, L = 64, R = 20, T = 20, B = 56, P = [svgOpen(Wd, H)];
  if (k === 2 && out.every(o => o.fc)) {
    const xs = out.map(o => Math.log2(o.fc)), ys = out.map(o => -Math.log10(Math.max(o.p, 1e-300)));
    const xm = Math.max(1, ...xs.map(Math.abs)) * 1.1, ymax = Math.max(2, ...ys) * 1.08, xt = niceTicks(-xm, xm), yt = niceTicks(0, ymax);
    const xlo = Math.min(xt[0], -xm), xhi = Math.max(xt[xt.length - 1], xm), yhi = Math.max(yt[yt.length - 1], ymax);
    const X = v => L + (Wd - L - R) * (v - xlo) / (xhi - xlo), Y = v => T + (H - T - B) * (1 - v / yhi);
    axes(P, Wd, H, L, R, T, B, xt, yt, X, Y, `log2 fold change (${other} / ${d.groups[refIdx]})`, "−log10 P");
    P.push(`<line x1="${X(0)}" y1="${T}" x2="${X(0)}" y2="${H - B}" stroke="#bbb" stroke-dasharray="3 3"/>`);
    out.forEach((o, i) => { const hit = o.q < 0.05;
      P.push(`<circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="${hit ? 5 : 3.5}" fill="${hit ? (xs[i] > 0 ? "#c0392b" : "#2457c5") : "#999"}" fill-opacity="0.85"/>`);
      if (hit || i < 5) P.push(`<text x="${X(xs[i]) + 7}" y="${Y(ys[i]) + 4}" font-size="11" fill="#333">${esc(o.name)}</text>`); });
  } else {
    const top = out.slice(0, 25), mx = Math.max(2, ...top.map(o => -Math.log10(Math.max(o.q, 1e-300)))), L2 = 110, rowH = (H - T - B) / top.length;
    const X = v => L2 + (Wd - L2 - R) * v / mx, xt = niceTicks(0, mx).filter(t => t <= mx);
    xt.forEach(t => P.push(`<line x1="${X(t)}" y1="${H - B}" x2="${X(t)}" y2="${H - B + 5}" stroke="#000"/><text x="${X(t)}" y="${H - B + 20}" text-anchor="middle">${t}</text>`));
    top.forEach((o, i) => { const y = T + i * rowH, v = -Math.log10(Math.max(o.q, 1e-300));
      P.push(`<rect x="${L2}" y="${y + rowH * 0.15}" width="${X(v) - L2}" height="${rowH * 0.7}" fill="${o.q < 0.05 ? "#2457c5" : "#bbb"}"/><text x="${L2 - 6}" y="${y + rowH * 0.62}" text-anchor="end" font-size="11">${esc(o.name)}</text>`); });
    P.push(`<line x1="${X(-Math.log10(0.05))}" y1="${T}" x2="${X(-Math.log10(0.05))}" y2="${H - B}" stroke="#c0392b" stroke-dasharray="4 3"/><line x1="${L2}" y1="${H - B}" x2="${Wd - R}" y2="${H - B}" stroke="#000"/>`);
    P.push(`<text x="${(L2 + Wd - R) / 2}" y="${H - 12}" text-anchor="middle" fill="#444">−log10 ${corr === "holm" ? "Holm-adjusted P" : "q (FDR)"} (dashed line = 0.05)</text>`);
  }
  lastSVG = P.join("") + "</svg>"; showChart();
}

// ---------- whole-app state: share link and project file ----------
const STATE_IDS = ["data", "test", "bars", "points", "gstyle", "gytitle", "gxtitle", "gtitle", "gpal", "gcolor", "gwidth", "gfont", "gpoint", "gaspect", "gzero", "gpshow", "gymin", "gymax", "gystep", "gylog", "gedit", "dtrans", "gdpi", "ddata", "dlog", "dbars", "dunk", "ddil", "dcmp", "dname1", "dname2", "xydata", "tabdata", "svdata", "mdata", "mtest", "mcorr", "mref"];
function getState() { const s = { v: 1, mode, f: {} }; for (const id of STATE_IDS) { const e = $(id); if (e) s.f[id] = e.type === "checkbox" ? e.checked : e.value; } return s; }
function setState(s) { // from a share link or project file: only the app's own settings, only plain values
  if (!s || typeof s !== "object") return;
  for (const [id, v] of Object.entries(s.f || {})) { if (!STATE_IDS.includes(id) || (typeof v !== "string" && typeof v !== "boolean")) continue; const e = $(id); if (!e) continue; if (e.type === "checkbox") e.checked = !!v; else if (id === "mref") e.dataset.want = v; else e.value = v; }
  if (s.f && s.f.bars) barsTouched = true;
  setMode(Object.prototype.hasOwnProperty.call(MODES, s.mode) ? s.mode : "groups");
  if (s.f && s.f.mref && s.mode === "many") { $("mref").value = s.f.mref; runMany(); }
}
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// deflate-raw needs Chrome/Edge 103+, Firefox 113+ or Safari 16.4+; older browsers get a plain message, not a crash
function rawStream(kind) { try { return kind === "c" ? new CompressionStream("deflate-raw") : new DecompressionStream("deflate-raw"); }
  catch (e) { throw new Error("this browser is too old for share links (it needs Chrome or Edge 103+, Firefox 113+ or Safari 16.4+); update it, or use Save project"); } }
const unb64u = str => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
async function pack(obj) { const cs = new Blob([JSON.stringify(obj)]).stream().pipeThrough(rawStream("c"));
  const buf = new Uint8Array(await new Response(cs).arrayBuffer()); let out = ""; for (let i = 0; i < buf.length; i += 8192) out += String.fromCharCode(...buf.subarray(i, i + 8192));
  return btoa(out).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function unpack(str) { // a link can hold a "zip bomb": stop reading past 20 MB so the tab cannot be frozen
  const rd = new Blob([unb64u(str)]).stream().pipeThrough(rawStream("d")).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 20e6) { rd.cancel(); throw new Error("This link holds more than 20 MB of data; it was not opened."); } parts.push(value); }
  return JSON.parse(new TextDecoder().decode(await new Blob(parts).arrayBuffer())); }

$("share").onclick = async () => {
  let link; try { link = location.href.split("#")[0] + "#d=" + await pack(getState()); }
  catch (e) { $("sharebox").classList.remove("hidden"); $("sharebox").innerHTML = `<span class="warn">Could not make a link: ${esc(e.message)}.</span>`; return; }
  let copied = false; try { await navigator.clipboard.writeText(link); copied = true; } catch (e) { /* clipboard blocked: show the link instead */ }
  $("sharebox").classList.remove("hidden");
  $("sharebox").innerHTML = `<b>${copied ? "Link copied." : "Copy this link:"}</b> Anyone who opens it sees this exact analysis: data, settings and graph. No account needed.
    <br><span class="warn">The link contains your data, and anywhere you paste it (email, chat, browser history) keeps a copy. Share it only with people who may see the data; never put patient or confidential data in a link (use Save project instead).</span> (${(link.length / 1024).toFixed(1)} KB${link.length > 8000 ? "; long links can break in some chat apps, so use Save project for big data sets" : ""})
    <textarea readonly style="height:60px;margin-top:6px">${esc(link)}</textarea>`;
};
$("save").onclick = () => download("analysis.figrigor.json", new Blob([JSON.stringify(getState(), null, 1)], { type: "application/json" }));
$("open").onclick = () => $("openfile").click();
$("openfile").onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader();
  r.onload = () => { try { setState(JSON.parse(r.result)); } catch (err) { $("result").innerHTML = `<p class="warn">That file is not a saved analysis (${esc(err.message)}).</p>`; } }; r.readAsText(f); e.target.value = ""; };

// ---------- wiring ----------
MODES.many = ["panelMany", "tabMany", runMany];
$("tabMany").onclick = () => setMode("many");
$("mrun").onclick = runMany; ["mtest", "mcorr", "mref"].forEach(id => $(id).onchange = runMany);
$("mexample").onclick = () => { $("mdata").value = MANY_EXAMPLE; runMany(); };
$("mdata").value = MANY_EXAMPLE;
// after opening a share link, remove the data from the address bar, so it does not stay in this page's history entry
if (location.hash.startsWith("#d=")) unpack(location.hash.slice(3)).then(s => { history.replaceState(null, "", location.pathname + location.search); setState(s); }).catch(e => { $("result").innerHTML = `<p class="warn">This share link is damaged or incomplete (${esc(e.message)}).</p>`; });
