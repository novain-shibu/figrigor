// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Messy-spreadsheet check (open the app with ?check=messy). Each file in testdata/messy copies one common lab-spreadsheet
// habit (title rows, merged headers, ND cells, units, summary rows...). The file is opened exactly as a user would.
// Compare groups: the groups analysed must equal what a careful person expects. Other tabs: the messy file must give
// exactly the same result tables as a clean copy of the same data. Either way the expected note or warning must be shown.
async function messyCheck() {
  const D = await (await fetch("testdata/messy/messy_cases.json")).json(), rows = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const same = (a, b) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) <= 1e-9 * Math.max(1, Math.abs(b[k])));
  const PARSED = { groups: "parsed", dose: "dparsed", xy: "xyparsed", table: "tabparsed", surv: "svparsed", many: "mparsed", two: "tfparsed", super: "spparsed" };
  const answer = () => [...$("result").querySelectorAll("table, .plain")].map(e => e.innerText).join("\n");
  const reset = tab => { setMode(tab); $("xlinfo").classList.add("hidden"); if (tab === "two") { $("tflayout").value = "auto"; $("tfnameA").value = ""; $("tfnameB").value = ""; } };
  const openFile = async f => { const buf = await (await fetch("testdata/messy/" + f)).arrayBuffer(); await openDataFile(new File([buf], f)); await wait(0); };
  for (const c of D.cases) {
    const tab = c.tab || "groups", miss = []; let clean = "";
    if (c.clean !== undefined && !c.error) { reset(tab); $(DATA_BOX[tab]).value = c.clean; MODES[tab][2](); await wait(0); clean = answer(); if (!clean) miss.push("the clean copy gave no result"); }
    reset(tab);
    if (c.text) { $(DATA_BOX[tab]).value = c.text; MODES[tab][2](); await wait(0); } else await openFile(c.file);
    // cells outside the measurable range must stop the analysis until the user presses "Leave them out", as a user would
    const stop = [...$("result").querySelectorAll("p.warn")].find(p => p.textContent.includes(LIMIT_MARK)), stopped = !!(stop && stop.querySelector("button"));
    if (stopped) { stop.querySelector("button").click(); await wait(0); }
    if (!c.error && stopped !== /detection|measurable range/i.test([c.warn, c.also, c.note].join(" "))) miss.push(stopped ? "stopped for out-of-range cells when it should not" : "did not stop for the out-of-range cells");
    const parsedTxt = $(PARSED[tab]) ? $(PARSED[tab]).innerText : "";
    const shown = ($("result").innerText + " " + ($("xlinfo").classList.contains("hidden") ? "" : $("xlinfo").innerText) + " " + parsedTxt).toLowerCase();
    if (c.error) { if (!shown.includes(c.error.toLowerCase()) || $("chart").innerHTML.includes("<rect") || parsedTxt.trim()) miss.push(`should refuse, mentioning “${c.error}”`); }
    else {
      if (tab === "groups") {
        const P = parse($("data").value), got = Object.fromEntries((P.groups || []).map(g => [g.name, g.values]));
        if (P.error) miss.push("refused: " + P.error);
        for (const [n, v] of Object.entries(c.groups)) { if (!got[n]) miss.push(`missing group “${n}”`); else if (!same(got[n], v)) miss.push(`${n}: got ${got[n].join(", ")}`); }
        for (const n of Object.keys(got)) if (!c.groups[n]) miss.push(`extra group “${n}”`);
      } else if (answer() !== clean) miss.push("result differs from the clean copy: " + answer().slice(0, 160).replace(/\s+/g, " "));
      for (const w of c.quiet || []) if (shown.includes(w.toLowerCase())) miss.push(`should not mention “${w}”`);
      for (const w of [c.note, c.warn, c.also].filter(Boolean)) if (!shown.includes(w.toLowerCase())) miss.push(`no note mentioning “${w}”`);
      if (c.click) { // e.g. "Leave hidden rows out": press it as a user would, then the groups must match groups_after
        const b = $(c.click); if (!b) miss.push(`no “${c.click}” button`);
        else { b.click(); await wait(0); const got2 = Object.fromEntries((parse($("data").value).groups || []).map(g => [g.name, g.values]));
          for (const [n, v] of Object.entries(c.groups_after)) if (!got2[n] || !same(got2[n], v)) miss.push(`after “${b.textContent}”: ${n} = ${(got2[n] || []).join(", ")}`);
          for (const n of Object.keys(got2)) if (!c.groups_after[n]) miss.push(`after “${b.textContent}”: extra group “${n}”`); }
      }
    }
    rows.push({ file: c.file || "pasted text", tab, name: c.name, missing: miss });
  }
  const bad = rows.filter(r => r.missing.length).length;
  window.MESSY = { total: rows.length, bad, rows };
  setMode("groups");
  $("result").innerHTML = `<h2>Messy-spreadsheet check: ${rows.length - bad} of ${rows.length} files read as expected</h2>
    <p class="hint">Each file copies one common habit in real lab spreadsheets and is opened as a user would. Compare groups: the groups analysed must match what a careful person expects. Other tabs: the result must be identical to a clean copy of the same data. In every case the app must say what it changed.</p>
    <table><tr><th>File</th><th>Tab</th><th>Habit</th><th>Result</th></tr>${rows.map(r => `<tr><td>${r.file}</td><td>${r.tab}</td><td>${esc(r.name)}</td><td>${r.missing.length ? "✗ " + esc(r.missing.join("; ")) : "✓"}</td></tr>`).join("")}</table>`;
  $("chart").innerHTML = ""; $("rcode").textContent = ""; $("methods").textContent = "";
  return window.MESSY;
}
