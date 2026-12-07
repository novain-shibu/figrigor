// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Start screen: "What did you measure?" Each tile opens the right tab with a worked example already analysed.
// Shown on the first visit (remembered only in this browser) and from the "All analyses" button.
(function () {
  const DNASE = "Concentration\tRep 1\tRep 2\n0.04882812\t0.017\t0.018\n0.19531250\t0.121\t0.124\n0.39062500\t0.206\t0.215\n0.78125000\t0.377\t0.374\n1.56250000\t0.614\t0.609\n3.12500000\t1.019\t1.001\n6.25000000\t1.334\t1.364\n12.50000000\t1.73\t1.71";
  const DNASE_UNK = "Sample 1\t0.452\t0.468\nSample 2\t0.951\t0.979\nSample 3\t1.402\t1.388";
  const click = id => { const e = document.getElementById(id); if (e) e.click(); };
  const TILES = [
    ["Groups: control vs treated", "e.g. tumour size in three groups of mice; t-test, ANOVA, Kruskal-Wallis", () => { setMode("groups"); click("example"); }],
    ["The same animals measured over time", "e.g. weight on day 0, 7, 14, 21 in two groups; repeated measures (mixed) ANOVA", () => { setMode("two"); click("tfexample2"); }],
    ["Two factors", "e.g. genotype × treatment; two-way ANOVA with interaction", () => { setMode("two"); click("tfexample"); }],
    ["Dose-response, IC50 / EC50", "e.g. drug inhibition curve; 4-parameter logistic fit", () => { setMode("dose"); click("dexample"); }],
    ["ELISA / BCA standard curve", "read unknown sample concentrations off a fitted curve", () => {
      setMode("dose"); $("ddata").value = DNASE; $("dlog").checked = true; $("dunk").value = DNASE_UNK; $("ddil").value = "1"; $("dunkwrap").open = true; runDose(); }],
    ["One measurement against another", "e.g. absorbance vs concentration; regression and correlation", () => { setMode("xy"); click("xyexample"); }],
    ["Yes / no counts", "e.g. responders on drug vs placebo; Fisher's exact, chi-square, odds ratio", () => { setMode("table"); click("tabexample"); }],
    ["Time to event (survival)", "e.g. days until death or relapse; Kaplan-Meier and log-rank", () => { setMode("surv"); click("svexample"); }],
    ["Many measurements at once", "e.g. many genes or proteins, two groups; with false discovery rate", () => { setMode("many"); click("mexample"); }],
    ["Cells from several experiments (SuperPlot)", "e.g. many cells imaged in 3 independent experiments; tests experiment means", () => { setMode("super"); click("spexample"); }],
    ["How many samples do I need?", "sample size and power before an experiment", () => setMode("power")]
  ];
  const box = document.createElement("section");
  box.id = "start"; box.className = "card"; box.style.margin = "12px 0";
  box.innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">What did you measure?</h2><button id="startclose" title="Hide the start screen">Close</button></div>
    <p class="hint" style="margin:4px 0 10px">Pick one to open the right analysis with an example already done; then paste or open your own data in its place. The ELISA standards are real published data (DNase assay, R datasets); the other examples and the ELISA unknowns are made-up numbers for practice.</p>
    <div class="tiles">${TILES.map((t, i) => `<button class="tile" data-t="${i}"><b>${t[0]}</b><span>${t[1]}</span></button>`).join("")}</div>`;
  const nav = document.querySelector("nav.tabs"); nav.parentNode.insertBefore(box, nav.nextSibling);
  const btn = document.createElement("button"); btn.id = "startopen"; btn.textContent = "All analyses"; btn.title = "Open the start screen";
  nav.appendChild(btn);
  const KEY = "figrigor.seen.v1", show = on => box.classList.toggle("hidden", !on);
  box.querySelectorAll(".tile").forEach(b => (b.onclick = () => { TILES[+b.dataset.t][2](); show(false); try { localStorage.setItem(KEY, "1"); } catch (e) { }
    const r = document.getElementById("result"); if (r && r.scrollIntoView) document.querySelector("main").scrollIntoView({ behavior: "smooth" }); }));
  $("startclose").onclick = () => { show(false); try { localStorage.setItem(KEY, "1"); } catch (e) { } };
  btn.onclick = () => { show(true); box.scrollIntoView({ behavior: "smooth" }); };
  let seen = false; try { seen = !!localStorage.getItem(KEY); } catch (e) { }
  show(!seen && !location.hash && !/[?&]check=/.test(location.search));
})();

// Trust: version in every methods text, and a header badge linking the two public checks.
const APP_VERSION = "0.9.0";
(function () {
  const m = document.getElementById("methods"), tag = `figrigor version ${APP_VERSION}`;
  const stamp = () => { const t = m.textContent; if (t.includes("figrigor") && !t.includes(tag)) m.textContent = t.split("figrigor").join(tag); };
  new MutationObserver(stamp).observe(m, { childList: true, characterData: true, subtree: true }); stamp();
  const h = document.querySelector("header"), b = document.createElement("span");
  b.className = "badge";
  b.innerHTML = `<span class="ver">v${APP_VERSION}</span><a class="chip ok" href="test.html" target="_blank" rel="noopener" title="Open the test page: more than 43,000 checks run in your browser">✓ Checked against R and SciPy</a><a class="chip" href="index.html?check=real" target="_blank" rel="noopener" title="Published datasets run through the app, compared with R">See it on published data</a>`;
  h.appendChild(b);
})();

// Offline: (1) installable app with a service worker (when served over http/https); (2) one self-contained HTML file
// to download and keep, which opens from disk with no internet and no server.
(function () {
  const online = /^https?:$/.test(location.protocol);
  if (online && "serviceWorker" in navigator && !/[?&]check=/.test(location.search)) navigator.serviceWorker.register("sw.js").catch(() => { });
  const b = document.querySelector("header .badge"); if (!b) return;
  if (!online) { // running from the downloaded single file
    b.insertAdjacentHTML("beforeend", `<span class="chip">Offline copy (from a file)</span>`);
    const sh = document.getElementById("share");
    if (sh) sh.onclick = () => { const box = document.getElementById("sharebox"); box.classList.remove("hidden"); box.innerHTML = "Share links need the online version of the app. In this offline copy, use <b>Save project</b> and send the file instead."; };
    return;
  }
  b.insertAdjacentHTML("beforeend", `<a class="chip" href="#" id="dlapp" title="One HTML file that works with no internet">⤓ Offline copy</a>`);
  document.getElementById("dlapp").onclick = async ev => {
    ev.preventDefault(); const a = ev.target, old = a.textContent; a.textContent = "building...";
    try {
      let html = await (await fetch("index.html", { cache: "no-store" })).text();
      const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)];
      for (const m of srcs) { const js = await (await fetch(m[1], { cache: "no-store" })).text();
        html = html.replace(m[0], () => "<script>\n" + js.replace(/<\/script/gi, "<" + String.fromCharCode(92) + "/script") + "\n<" + "/script>"); }
      html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'">`);
      html = html.replace(/<link rel="(icon|apple-touch-icon)"[^>]*>\s*/g, "").replace(/<link rel="manifest"[^>]*>\s*/, "").replace("<head>", `<head>\n${"<"}!-- figrigor version ${APP_VERSION}: single-file offline copy. Free software under GPL-3.0-or-later. -->`);
      const blob = new Blob([html], { type: "text/html" }), u = URL.createObjectURL(blob), dl = document.createElement("a");
      dl.href = u; dl.download = `figrigor-${APP_VERSION}-offline.html`; dl.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
      a.textContent = "Downloaded: open it in any browser";
    } catch (e) { a.textContent = old + " (failed: " + e.message + ")"; }
  };
})();
