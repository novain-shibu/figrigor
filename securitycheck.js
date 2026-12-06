// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Security check (open the app with ?check=security). Someone can send a share link or a file full of hostile text.
// This puts such text into every tab's data, every graph title and label, the group editor and a share-link round trip,
// then checks that none of it became live markup, nothing ran, and the page's security policy had nothing to block.
async function securityCheck() {
  const wait = ms => new Promise(r => setTimeout(r, ms)), rows = [];
  let blocked = 0; document.addEventListener("securitypolicyviolation", () => blocked++);
  window.__xss = 0;
  const P = [`<img src=x onerror="window.__xss++">`, `"><svg onload="window.__xss++">`, `</text><image href="x" onerror="window.__xss++"/>`, `'><b onmouseover="window.__xss++">b</b>`, `<script>window.__xss++</script>`];
  const live = () => document.querySelectorAll('main [onerror], main [onload], main [onmouseover], main img[src="x"], main image[href="x"], main #result script, main #chart script, header [onerror]').length;
  const DATA = p => ({
    groups: `${p}\tB\n1.1\t2.3\n2.2\t3.1\n3.4\t4.2\n4.1\t5.6`,
    dose: `${p}\tRep 1\tRep 2\n1e-9\t98\t99\n1e-8\t80\t83\n1e-7\t50\t52\n1e-6\t20\t22\n1e-5\t5\t6`,
    xy: `${p}\t${p}\n1\t2.1\n2\t3.9\n3\t6.2\n4\t7.8\n5\t10.1`,
    table: `\t${p}\tB\n${p}\t3\t9\nZ\t8\t2`,
    surv: `t\te\tg\n1\t1\t${p}\n2\t1\t${p}\n4\t0\t${p}\n2\t1\tB\n5\t1\tB\n6\t0\tB`,
    many: `G\t${p}\tM2\nA\t1\t2\nA\t2\t3\nA\t3\t4\nB\t4\t5\nB\t5\t7\nB\t6\t8`,
    two: `S\t${p}\t\tB\t\n${p}\t1\t2\t3\t4\nF\t2\t3\t5\t6`,
    super: `C\tE\tV\n${p}\t${p}\t1\n${p}\tE2\t2\nB\t${p}\t3\nB\tE2\t4\n${p}\t${p}\t1.5\nB\tE2\t4.5`
  });
  const texts = ["gtitle", "gytitle", "gxtitle", "dname1", "dname2", "tfnameA", "tfnameB"];
  for (const [k, p] of P.entries()) {
    for (const [tab, text] of Object.entries(DATA(p))) {
      setMode(tab); for (const id of texts) if ($(id)) $(id).value = p;
      $("gedit").value = JSON.stringify({ rename: { B: p }, color: { B: `red" onmouseover="window.__xss++`, [p]: `#000"/><image href="x" onerror="window.__xss++"/>` }, order: [p, "B"] });
      $(DATA_BOX[tab]).value = text; MODES[tab][2](); await wait(20);
      // the exported SVG file must not contain live elements or event attributes (escaped text is fine)
      const doc = lastSVG ? new DOMParser().parseFromString(lastSVG, "image/svg+xml") : null;
      const svgRaw = !!doc && (doc.querySelector("parsererror") !== null || [...doc.querySelectorAll("*")].some(el => /^(script|img|image|foreignObject|iframe|a)$/i.test(el.localName) || [...el.attributes].some(a => /^on/i.test(a.name) || /javascript:/i.test(a.value))));
      rows.push({ what: `payload ${k + 1} in ${tab}`, ok: live() === 0 && !svgRaw, note: svgRaw ? "raw markup in the exported SVG" : live() ? "live element in the page" : "" });
    }
    // share-link round trip with the same hostile settings
    const link = await pack(getState()); setState(await unpack(link)); await wait(20);
    rows.push({ what: `payload ${k + 1} via a share link`, ok: live() === 0, note: live() ? "live element after opening the link" : "" });
  }
  // a hostile link must not be able to set other parts of the page or crash it
  setState({ v: 1, mode: "__proto__", f: { result: P[0], panelGroups: "x", data: { evil: 1 } } }); await wait(20);
  rows.push({ what: "link that tries to set other parts of the page", ok: live() === 0 && !$("result").innerHTML.includes("<img"), note: "" });
  // zip bomb in a link is refused, not unpacked
  let bombOk = false; try { const big = "0".repeat(25e6); await unpack(await pack({ v: 1, f: { data: big } })); } catch (e) { bombOk = /20 MB/.test(e.message); }
  rows.push({ what: "link holding more than 20 MB is refused", ok: bombOk, note: bombOk ? "" : "was unpacked" });
  // a huge table (e.g. from a link) is refused with a message instead of freezing the page
  setMode("groups"); $("data").value = "A\tB\n" + "1\t2\n".repeat(25000); MODES.groups[2](); await wait(20);
  const bigOk = /20,000/.test($("result").innerText) && !$("chart").innerHTML.includes("<circle");
  rows.push({ what: "table with 25,000 rows is refused with a message", ok: bigOk, note: bigOk ? "" : "was analysed or froze" });
  // the page may not send anything anywhere: a request to another site must be blocked by the policy
  let netBlocked = false; try { await fetch("https://example.com/", { mode: "no-cors" }); } catch (e) { netBlocked = true; }
  rows.push({ what: "page cannot send data to another site", ok: netBlocked, note: netBlocked ? "" : "request was allowed" });
  const ran = window.__xss || 0, bad = rows.filter(r => !r.ok).length + (ran ? 1 : 0);
  window.SECURITY = { total: rows.length + 1, bad, ran, blocked, rows };
  setMode("groups"); $("data").value = EXAMPLE; ["gtitle", "gytitle", "gxtitle", "gedit"].forEach(id => ($(id).value = ""));
  $("result").innerHTML = `<h2>Security check: ${window.SECURITY.total - bad} of ${window.SECURITY.total} passed</h2>
    <p class="hint">Hostile text was put into every tab's data, graph titles, labels, the group editor and a share link. Injected code ran ${ran} time(s); the page's security policy blocked ${blocked} attempt(s) (the policy is the second wall: escaping should leave it nothing to block). Reload the page after this check.</p>
    <table><tr><th>Attempt</th><th>Result</th></tr>${rows.map(r => `<tr><td>${esc(r.what)}</td><td>${r.ok ? "✓ safe" : "✗ " + esc(r.note)}</td></tr>`).join("")}
    <tr><td>no injected code ran anywhere</td><td>${ran ? "✗ ran " + ran + " time(s)" : "✓ safe"}</td></tr></table>`;
  $("chart").innerHTML = ""; $("rcode").textContent = ""; $("methods").textContent = "";
  return window.SECURITY;
}
