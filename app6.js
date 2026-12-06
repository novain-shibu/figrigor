// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
// Figures for papers: TIFF and PDF export, and multi-panel figures (A, B, C...) built from any tab's graphs.
// Everything happens in this browser; the figure is kept in this browser's local storage only.

function svgSizeInches(svg) { // physical width: mm if set, else screen pixels at 96 per inch
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/), w = svg.match(/<svg[^>]* width="([\d.]+)(mm)?"/);
  const vw = +vb[1], vh = +vb[2], inches = w && w[2] ? +w[1] / 25.4 : (w ? +w[1] : vw) / 96;
  return { vw, vh, inches, hInches: inches * vh / vw };
}
function rasterize(svg, dpi) {
  return new Promise((ok, bad) => { const s = svgSizeInches(svg), pw = Math.round(s.inches * dpi), ph = Math.round(pw * s.vh / s.vw), img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = pw; c.height = ph; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, pw, ph); g.drawImage(img, 0, 0, pw, ph); ok(c); };
    img.onerror = () => bad(new Error("could not draw the graph")); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}
// Baseline TIFF (TIFF 6.0): uncompressed 8-bit RGB, one strip, resolution in dots per inch. Opens in Photoshop, ImageJ, Word, journals' systems.
function tiffBlob(canvas, dpi) {
  const w = canvas.width, h = canvas.height, rgba = canvas.getContext("2d").getImageData(0, 0, w, h).data, n = w * h * 3;
  const tags = 12, ifd = 8, ifdLen = 2 + tags * 12 + 4, bps = ifd + ifdLen, xres = bps + 6, yres = xres + 8, data = yres + 8;
  const buf = new ArrayBuffer(data + n), v = new DataView(buf), u8 = new Uint8Array(buf);
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifd, true); v.setUint16(ifd, tags, true);
  let p = ifd + 2; const tag = (id, type, count, value) => { v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(p + 8, value, true); else v.setUint32(p + 8, value, true); p += 12; };
  tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 3, bps); tag(259, 3, 1, 1); tag(262, 3, 1, 2); tag(273, 4, 1, data);
  tag(277, 3, 1, 3); tag(278, 4, 1, h); tag(279, 4, 1, n); tag(282, 5, 1, xres); tag(283, 5, 1, yres); tag(296, 3, 1, 2);
  v.setUint32(p, 0, true);
  [8, 8, 8].forEach((b, i) => v.setUint16(bps + 2 * i, b, true));
  v.setUint32(xres, Math.round(dpi), true); v.setUint32(xres + 4, 1, true); v.setUint32(yres, Math.round(dpi), true); v.setUint32(yres + 4, 1, true);
  for (let i = 0, j = data; i < rgba.length; i += 4) { u8[j++] = rgba[i]; u8[j++] = rgba[i + 1]; u8[j++] = rgba[i + 2]; }
  return new Blob([buf], { type: "image/tiff" });
}
// PDF: a page exactly the size of the figure; the browser's "Save as PDF" keeps text and lines as vectors.
function printPDF(svg, name) {
  const s = svgSizeInches(svg), wmm = s.inches * 25.4, hmm = s.hInches * 25.4, w = window.open("", "_blank");
  if (!w) { alert("Your browser blocked the PDF window. Allow pop-ups for this page, then try again."); return; }
  const sized = svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${wmm.toFixed(2)}mm" height="${hmm.toFixed(2)}mm"`);
  w.document.write(`<!DOCTYPE html><html><head><title>${esc(name)}</title><style>@page { size: ${wmm.toFixed(2)}mm ${hmm.toFixed(2)}mm; margin: 0 } html, body { margin: 0 } svg { display: block }</style></head><body>${sized}</body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 300);
}

// ---------- multi-panel figure ----------
const FIG_KEY = "figrigor.figure.v1";
let figure = (() => { try { return JSON.parse(localStorage.getItem(FIG_KEY)) || []; } catch (e) { return []; } })();
const saveFig = () => { try { localStorage.setItem(FIG_KEY, JSON.stringify(figure)); } catch (e) { } };
function composeFigure() {
  const cols = +$("fcols").value, wmm = +$("fwidth").value, style = $("flabels").value, cellW = 600, gap = 24, W0 = cols * cellW + (cols - 1) * gap, lab = 12 * 0.3528 * W0 / wmm;
  const cells = figure.map(p => { const m = p.svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); return { ...p, vw: +m[1], vh: +m[2], h: cellW * +m[2] / +m[1] }; });
  const rows = []; for (let i = 0; i < cells.length; i += cols) rows.push(cells.slice(i, i + cols));
  const W = cols * cellW + (cols - 1) * gap, rowH = rows.map(r => Math.max(...r.map(c => c.h)) + (style === "none" ? 0 : lab));
  const H = rowH.reduce((a, b) => a + b, 0) + (rows.length - 1) * gap;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H.toFixed(1)}" width="${wmm}mm" height="${(wmm * H / W).toFixed(2)}mm" font-family="Arial, Helvetica, sans-serif"><rect width="${W}" height="${H.toFixed(1)}" fill="#fff"/>`];
  let y = 0, k = 0;
  rows.forEach((r, ri) => { r.forEach((c, ci) => {
    const x = ci * (cellW + gap), top = y + (style === "none" ? 0 : lab), root = c.svg.match(/<svg[^>]*>/)[0];
    // rescale every font in the panel so body text is the chosen point size at the final printed size
    const f0 = +((root.match(/font-size="([\d.]+)"/) || [0, 13])[1]), want = +$("fpt").value * 0.3528 * c.vw / (wmm * cellW / W), sc = want / f0;
    const ff = (root.match(/font-family="[^"]*"/) || [""])[0], fs = `font-size="${(f0 * sc).toFixed(2)}"`;
    const inner = c.svg.slice(c.svg.indexOf(">", c.svg.indexOf("<svg")) + 1, c.svg.lastIndexOf("</svg>")).replace(/font-size="([\d.]+)"/g, (_, v) => `font-size="${(v * sc).toFixed(2)}"`);
    out.push(`<svg x="${x}" y="${top.toFixed(1)}" width="${cellW}" height="${c.h.toFixed(1)}" viewBox="0 0 ${c.vw} ${c.vh}" ${ff} ${fs}>${inner}</svg>`);
    if (style !== "none") { const L = String.fromCharCode((style === "upper" ? 65 : 97) + k), lf = 10 * 0.3528 * W / wmm; out.push(`<text x="${x + 2}" y="${y + lab - 4}" font-size="${lf.toFixed(1)}" font-weight="bold">${L}</text>`); }
    k++; }); y += rowH[ri] + gap; });
  return out.join("") + "</svg>";
}
function renderFigure() {
  $("figcount").textContent = figure.length ? `${figure.length} panel(s)` : "empty";
  $("figpanel").classList.toggle("hidden", !figure.length);
  if (!figure.length) return;
  $("figlist").innerHTML = figure.map((p, i) => `<span class="figitem">${String.fromCharCode(65 + i)}: ${esc(p.name)} <button data-a="left" data-i="${i}" title="Move earlier">←</button><button data-a="right" data-i="${i}" title="Move later">→</button><button data-a="del" data-i="${i}" title="Remove">✕</button></span>`).join(" ");
  const svg = composeFigure();
  $("figview").innerHTML = svg.replace(/ width="[\d.]+mm" height="[\d.]+mm"/, ' style="width:100%;height:auto"');
  $("fighint").textContent = `Every panel's text is set to ${$("fpt").value} pt at ${$("fwidth").value} mm wide, panel labels to 10 pt. If labels crowd, use fewer columns or a wider figure.`;
}
const TAB_NAMES = { groups: "Compare groups", two: "Two factors", dose: "Dose-response", xy: "XY", table: "Counts table", surv: "Survival", many: "Many measurements", power: "Sample size" };
function addToFigure() {
  if (!lastSVG) { alert("Make a graph first."); return; }
  const t = graphOpts().title; figure.push({ svg: lastSVG, name: t || TAB_NAMES[mode] || mode }); saveFig(); renderFigure();
  $("figpanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
(function wire() {
  const row = $("png").parentNode;
  const add = (id, text, title, after) => { const b = document.createElement("button"); b.id = id; b.textContent = text; b.title = title; after.insertAdjacentElement("afterend", b); return b; };
  add("tiff", "TIFF", "TIFF image at the chosen resolution (what many journals ask for)", $("gdpi"));
  add("pdf", "PDF", "Opens a print page the exact size of the graph: choose 'Save as PDF' (text stays sharp)", $("tiff"));
  add("addfig", "+ Add to figure", "Collect graphs from any tab into one multi-panel figure (A, B, C...)", $("pdf"));
  $("tiff").onclick = async () => { if (!lastSVG) return; const dpi = +$("gdpi").value; download(`graph_${dpi}dpi.tif`, tiffBlob(await rasterize(lastSVG, dpi), dpi)); };
  $("pdf").onclick = () => lastSVG && printPDF(lastSVG, "graph");
  $("addfig").onclick = addToFigure;
  const sec = document.createElement("section"); sec.className = "card hidden"; sec.id = "figpanel"; sec.style.marginBottom = "16px";
  sec.innerHTML = `<h2 style="margin-top:0">Figure for your paper <span class="hint" id="figcount"></span></h2>
    <div class="row"><label for="fcols" style="margin:0;font-weight:400">Columns</label><select id="fcols"><option>1</option><option selected>2</option><option>3</option></select>
      <label for="fwidth" style="margin:0;font-weight:400">Width</label><select id="fwidth"><option value="85">Single column (85 mm)</option><option value="114">1.5 columns (114 mm)</option><option value="174" selected>Full page (174 mm)</option></select>
      <label for="fpt" style="margin:0;font-weight:400">Text</label><select id="fpt"><option>6</option><option selected>7</option><option>8</option><option>9</option></select> pt
      <label for="flabels" style="margin:0;font-weight:400">Panel labels</label><select id="flabels"><option value="upper">A, B, C</option><option value="lower">a, b, c</option><option value="none">None</option></select></div>
    <div id="figlist" style="margin:8px 0"></div><div id="figview" style="border:1px solid var(--line);border-radius:6px"></div><p class="hint" id="fighint"></p>
    <div class="row"><button id="fsvg">Download figure SVG</button><button id="fpng">PNG</button><button id="ftiff">TIFF</button><button id="fpdf">PDF</button><span style="flex:1"></span><button id="fclear">Clear figure</button></div>`;
  row.insertAdjacentElement("afterend", sec);
  $("figlist").onclick = e => { const b = e.target.closest("button"); if (!b) return; const i = +b.dataset.i;
    if (b.dataset.a === "del") figure.splice(i, 1); else { const j = b.dataset.a === "left" ? i - 1 : i + 1; if (j < 0 || j >= figure.length) return; [figure[i], figure[j]] = [figure[j], figure[i]]; }
    saveFig(); renderFigure(); };
  ["fcols", "fwidth", "flabels", "fpt"].forEach(id => ($(id).onchange = renderFigure));
  const dpi = () => +$("gdpi").value;
  $("fsvg").onclick = () => download("figure.svg", new Blob([composeFigure()], { type: "image/svg+xml" }));
  $("fpng").onclick = async () => (await rasterize(composeFigure(), dpi())).toBlob(b => download(`figure_${dpi()}dpi.png`, b));
  $("ftiff").onclick = async () => download(`figure_${dpi()}dpi.tif`, tiffBlob(await rasterize(composeFigure(), dpi()), dpi()));
  $("fpdf").onclick = () => printPDF(composeFigure(), "figure");
  $("fclear").onclick = () => { if (confirm("Remove every panel from the figure?")) { figure = []; saveFig(); renderFigure(); } };
  renderFigure();
})();
