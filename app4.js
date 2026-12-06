// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Sample size and power: "how many animals / samples / patients do I need?" Runs locally.

function aPct(p) { const k = Math.round(p * 100); return (/^(8|11|18)/.test(String(k)) ? "an " : "a ") + k + "%"; }
function numIn(id) { const v = toNumber($(id).value); return typeof v === "number" ? v : NaN; }
function showPowerFields() {
  const des = $("pdesign").value, solve = $("psolve").value;
  const vis = { pdeltaRow: des !== "prop" && des !== "multi", psdRow: des !== "prop", pmeansRow: des === "multi", ppropRow: des === "prop",
    pnRow: solve !== "n", ppowRow: solve !== "power" };
  for (const [id, on] of Object.entries(vis)) $(id).classList.toggle("hidden", !on);
  $("psolve").querySelector('option[value="delta"]').disabled = des === "prop" || des === "multi";
  if ((des === "prop" || des === "multi") && solve === "delta") { $("psolve").value = "n"; return showPowerFields(); }
  $("psdLabel").textContent = des === "paired" ? "Standard deviation of the differences (before minus after)" : "Standard deviation within a group";
}

function runPower() {
  showPowerFields();
  const des = $("pdesign").value, solve = $("psolve").value, res = $("result"), warns = [];
  const alpha = +$("palpha").value, target = numIn("ppower") / ($("ppower").value.includes("%") || numIn("ppower") > 1 ? 100 : 1);
  const drop = Math.min(90, Math.max(0, numIn("pdrop") || 0)) / 100, sd = numIn("psd"), delta = numIn("pdelta"), nIn = numIn("pn");
  const bad = m => { res.innerHTML = `<p class="warn">${esc(m)}</p>`; $("chart").innerHTML = ""; lastSVG = ""; $("rcode").textContent = ""; $("methods").textContent = ""; };
  let powerAt, label, rcall, effectText, means = [];
  if (des === "two" || des === "paired") {
    if (!(sd > 0)) return bad("Enter the standard deviation (from a pilot experiment or a published paper).");
    if (solve !== "delta" && !(delta > 0)) return bad("Enter the smallest difference that would matter to you (a positive number).");
    const type = des === "two" ? "two.sample" : "one.sample";
    powerAt = n => Stats.powerT({ n, delta, sd, alpha, type });
    label = des === "two" ? "per group" : "pairs";
    effectText = `a difference of ${fmt(delta)} (standard deviation ${fmt(sd)}; effect size d = ${fmt(delta / sd, 3)})`;
    if (solve === "delta") {
      if (!(nIn >= 2)) return bad("Enter how many you have per group (at least 2).");
      if (!(target > 0 && target < 1)) return bad("Enter the power you want, e.g. 80%.");
      const d = Stats.detectableT({ n: nIn, power: target, sd, alpha, type });
      res.innerHTML = `<h2>Smallest difference you can reliably detect</h2>
        <div class="plain">With <b>${nIn} ${label}</b>, you have ${aPct(target)} chance of detecting a true difference of <b>${fmt(d)}</b> or more (${fmt(d / sd, 3)} standard deviations), at P &lt; ${alpha}. Smaller true differences will often be missed.</div>`;
      $("methods").textContent = `With n = ${nIn} ${label}, a two-sided ${des === "two" ? "unpaired" : "paired"} t-test at alpha = ${alpha} has ${Math.round(target * 100)}% power to detect a difference of ${fmt(d)} (assumed SD ${fmt(sd)}).`;
      $("rcode").textContent = `power.t.test(n = ${nIn}, power = ${target}, sd = ${sd}, sig.level = ${alpha}, type = "${type}")`;
      drawPowerCurve(n => Stats.powerT({ n, delta: d, sd, alpha, type }), nIn, target, label);
      return;
    }
    rcall = n => `power.t.test(${n ? `n = ${n}` : `power = ${target}`}, delta = ${delta}, sd = ${sd}, sig.level = ${alpha}, type = "${type}")`;
    if (delta / sd > 3) warns.push("The difference is more than 3 standard deviations: very few samples are needed, but check the SD is realistic. Small pilots often underestimate it.");
  } else if (des === "multi") {
    means = $("pmeans").value.split(/[\s,;]+/).map(toNumber).filter(v => typeof v === "number");
    if (means.length < 3) return bad("Enter the expected mean of each group (3 or more), separated by spaces or commas.");
    if (!(sd > 0)) return bad("Enter the standard deviation within a group.");
    const between = Stats.variance(means); if (!(between > 0)) return bad("The expected group means are all equal, so there is no difference to detect.");
    powerAt = n => Stats.powerAnova({ groups: means.length, n, betweenVar: between, withinVar: sd * sd, alpha });
    label = "per group";
    effectText = `group means of ${means.map(m => fmt(m)).join(", ")} (standard deviation ${fmt(sd)})`;
    rcall = n => `power.anova.test(groups = ${means.length}, ${n ? `n = ${n}` : `power = ${target}`}, between.var = var(c(${means.join(", ")})), within.var = ${sd}^2, sig.level = ${alpha})`;
  } else {
    let p1 = numIn("pp1"), p2 = numIn("pp2"); if (p1 > 1) p1 /= 100; if (p2 > 1) p2 /= 100;
    if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1) || p1 === p2) return bad("Enter two different expected percentages, e.g. 20% and 50%.");
    powerAt = n => Stats.powerProp({ n, p1, p2, alpha });
    label = "per group";
    effectText = `${fmt(p1 * 100)}% vs ${fmt(p2 * 100)}%`;
    rcall = n => `power.prop.test(${n ? `n = ${n}` : `power = ${target}`}, p1 = ${p1}, p2 = ${p2}, sig.level = ${alpha})`;
  }
  if (solve === "power") {
    if (!(nIn >= 2)) return bad("Enter how many you have per group (at least 2).");
    const pw = powerAt(nIn);
    res.innerHTML = `<h2>Power of your planned experiment</h2>
      <div class="plain">With <b>${nIn} ${label}</b>, the chance of detecting ${esc(effectText)} at P &lt; ${alpha} is <b>${(100 * pw).toFixed(1)}%</b>.${pw < 0.8 ? " That is below the usual 80% target: a real effect would often be missed." : ""}</div>` + warnBox(warns);
    $("methods").textContent = `A sample size of ${nIn} ${label} gives ${(100 * pw).toFixed(1)}% power to detect ${effectText} with a two-sided test at alpha = ${alpha}. Power was calculated with figrigor, which matches R's power functions.`;
    $("rcode").textContent = rcall(nIn);
    drawPowerCurve(powerAt, nIn, pw, label);
    return;
  }
  if (!(target > 0 && target < 1)) return bad("Enter the power you want, e.g. 80%.");
  const nExact = des === "two" || des === "paired" ? Stats.sampleSizeT({ power: target, delta, sd, alpha, type: des === "two" ? "two.sample" : "one.sample" })
    : des === "multi" ? Stats.sampleSizeAnova({ groups: means.length, betweenVar: Stats.variance(means), withinVar: sd * sd, power: target, alpha })
    : Stats.sampleSizeProp({ power: target, p1: numIn("pp1") > 1 ? numIn("pp1") / 100 : numIn("pp1"), p2: numIn("pp2") > 1 ? numIn("pp2") / 100 : numIn("pp2"), alpha });
  const n = Math.ceil(nExact - 1e-9), nDrop = Math.ceil(n / (1 - drop)), k = des === "two" || des === "prop" ? 2 : des === "multi" ? means.length : 1;
  if (n < 3) warns.push("Fewer than 3 per group is too few to check assumptions or spot a bad sample; most reviewers expect at least 3-5.");
  if (des === "prop" && n * Math.min(numIn("pp1"), numIn("pp2")) / (numIn("pp1") > 1 ? 100 : 1) < 5) warns.push("Expected counts are small; the calculation uses a normal approximation and may be optimistic. Add a margin.");
  const rankN = Math.ceil(n / 0.864);
  res.innerHTML = `<h2>Sample size needed</h2>
    <div class="plain">To have ${aPct(target)} chance of detecting ${esc(effectText)} at P &lt; ${alpha}, you need <b>${n} ${label}</b>${k > 1 ? ` (${n * k} in total)` : ""}${drop > 0 ? `; allowing for ${Math.round(drop * 100)}% dropout, start with <b>${nDrop} ${label}</b>${k > 1 ? ` (${nDrop * k} in total)` : ""}` : ""}.</div>
    <table><tr><td>Exact value</td><td>${fmt(nExact, 5)} ${label} (always round up)</td></tr>
    <tr><td>Power with ${n} ${label}</td><td>${(100 * powerAt(n)).toFixed(1)}%</td></tr>
    <tr><td>Power with ${Math.max(2, n - 1)} ${label}</td><td>${(100 * powerAt(Math.max(2, n - 1))).toFixed(1)}%</td></tr>
    ${des !== "prop" ? `<tr><td>If you will use a rank test instead</td><td>about ${rankN} ${label} (rule of thumb: divide by 0.864)</td></tr>` : ""}</table>` + warnBox(warns.concat([des === "prop" ? "The answer is only as good as the percentages you enter. If they are guesses, add a margin." : "The answer is only as good as the standard deviation and difference you enter. If they come from a small pilot, add a margin."]));
  $("methods").textContent = `Sample size was calculated a priori to detect ${effectText} with ${Math.round(target * 100)}% power using a two-sided ${des === "two" ? "unpaired t-test" : des === "paired" ? "paired t-test" : des === "multi" ? "one-way ANOVA" : "comparison of two proportions"} at alpha = ${alpha}. This requires ${n} ${label}${drop > 0 ? `; allowing for ${Math.round(drop * 100)}% attrition, ${nDrop} ${label} will be used` : ""}${k > 1 ? ` (${(drop > 0 ? nDrop : n) * k} in total)` : ""}. Calculated with figrigor, which matches R's power functions.`;
  $("rcode").textContent = "# Same calculation in base R\n" + rcall(0);
  drawPowerCurve(powerAt, n, target, label);
}

function drawPowerCurve(powerAt, nMark, pMark, label) {
  const nmax = Math.max(10, Math.ceil(nMark * 2.2)), pts = [];
  for (let i = 0; i <= 120; i++) { const n = 2 + (nmax - 2) * i / 120; pts.push([n, powerAt(n)]); }
  const W = 560, H = 360, L = 64, R = 20, T = 20, B = 56, xt = niceTicks(2, nmax), xhi = Math.max(nmax, xt[xt.length - 1]);
  const X = v => L + (W - L - R) * (v - 2) / (xhi - 2), Y = v => T + (H - T - B) * (1 - v);
  const P = [svgOpen(W, H)]; axes(P, W, H, L, R, T, B, xt.filter(t => t >= 2), [0, 0.2, 0.4, 0.6, 0.8, 1], X, Y, `Sample size (${label})`, "Power");
  P.push(`<line x1="${L}" y1="${Y(0.8)}" x2="${W - R}" y2="${Y(0.8)}" stroke="#bbb" stroke-dasharray="4 3"/>`);
  P.push(`<polyline fill="none" stroke="#2457c5" stroke-width="2.2" points="${pts.map(([n, p]) => `${X(n).toFixed(1)},${Y(p).toFixed(1)}`).join(" ")}"/>`);
  P.push(`<circle cx="${X(nMark)}" cy="${Y(pMark)}" r="5" fill="#c0392b"/><text x="${X(nMark) + 8}" y="${Y(pMark) + 16}" font-size="12">${nMark} ${esc(label)}, ${(100 * pMark).toFixed(0)}%</text>`);
  lastSVG = P.join("") + "</svg>"; showChart();
}

MODES.power = ["panelPower", "tabPower", runPower];
$("tabPower").onclick = () => setMode("power");
$("prun").onclick = runPower;
["pdesign", "psolve", "palpha"].forEach(id => $(id).onchange = runPower);
STATE_IDS.push("pdesign", "psolve", "palpha", "ppower", "pdelta", "psd", "pmeans", "pp1", "pp2", "pn", "pdrop");
showPowerFields();
