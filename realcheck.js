// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Real-data check (open the app with ?check=real). Uses published datasets that ship with R. For each one it does what a
// user does - paste the data (and, separately, open it as an .xlsx file), pick the analysis, run it - then looks for
// R's answer, rounded the way the app shows numbers, in the text on screen.
async function realCheck() {
  const D = await (await fetch("testdata/real/real_cases.json")).json(), rows = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const shown = e => e.kind === "p" ? fmtP(e.value) : e.kind === "pa" ? fmtP(e.value).replace("P = ", "").replace("P ", "") : fmt(e.value);
  async function one(c, i, how) {
    setMode(c.tab);
    if (c.tab === "two") { $("tfnameA").value = ""; $("tfnameB").value = ""; }
    for (const [id, v] of Object.entries(c.set || {})) { const el = $(id); if (el.type === "checkbox") el.checked = !!v; else el.value = v; }
    if (how === "paste") { $(DATA_BOX[c.tab]).value = c.text; MODES[c.tab][2](); }
    else { const buf = await (await fetch(`testdata/real/case${String(i).padStart(2, "0")}.xlsx`)).arrayBuffer(); await openDataFile(new File([buf], `case${i}.xlsx`)); }
    await wait(0);
    const text = $("result").innerText, miss = [];
    for (const e of c.expect) { if (e.value === null || e.value === "NA") continue; const s = shown(e); if (!text.includes(s)) miss.push(`${e.label}: R ${s}`); }
    rows.push({ name: c.name, source: c.source, how, checked: c.expect.filter(e => e.value !== null && e.value !== "NA").length, missing: miss });
  }
  for (const [i, c] of D.cases.entries()) { await one(c, i, "paste"); await one(c, i, "xlsx"); }
  const total = rows.reduce((s, r) => s + r.checked, 0), bad = rows.reduce((s, r) => s + r.missing.length, 0);
  window.REAL = { total, bad, rows, r: D.r_version, survival: D.survival };
  $("result").innerHTML = `<h2>Real-data check: ${total - bad} of ${total} numbers match R (${esc(D.r_version)}, survival ${esc(D.survival)})</h2>
    <p class="hint">Each published dataset is pasted, and separately opened as an .xlsx file, exactly as a user would. A number counts as matching when R's value, rounded the way this app displays it, appears on screen.</p>
    <table><tr><th>Dataset and analysis</th><th>Source</th><th>Input</th><th>Numbers</th><th>Result</th></tr>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.source)}</td><td>${r.how}</td><td>${r.checked}</td><td>${r.missing.length ? "✗ " + esc(r.missing.join("; ")) : "✓ all match"}</td></tr>`).join("")}</table>`;
  $("chart").innerHTML = ""; $("rcode").textContent = ""; $("methods").textContent = ""; $("xlinfo").classList.add("hidden");
  return window.REAL;
}
