// SPDX-License-Identifier: GPL-3.0-or-later
// figrigor statistics engine. Plain JS, no dependencies, runs offline in any browser.
// Every function here is checked against reference values (scipy now, R next) by ship/app/test.html.
"use strict";
const Stats = (() => {
  // ---------- special functions ----------
  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function logGamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
    x -= 1;
    let a = LANCZOS[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // continued fraction for the regularized incomplete beta (modified Lentz)
  function betacf(a, b, x) {
    const TINY = 1e-300, EPS = 1e-16;
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d; let h = d;
    for (let m = 1; m <= 10000; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) return h;
    }
    throw new Error("betacf did not converge");
  }
  // I_x(a,b), regularized incomplete beta
  function ibeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const lbt = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x);
    if (x < (a + 1) / (a + b + 2)) return Math.exp(lbt) * betacf(a, b, x) / a;
    return 1 - Math.exp(lbt) * betacf(b, a, 1 - x) / b;
  }
  // upper tail 1 - I_x(a,b) computed without cancellation
  function ibetaUpper(x, a, b) { return ibeta(1 - x, b, a); }

  // Student t: two-sided p for |t|, and one-sided upper tail
  function tTwoSided(t, df) { return ibeta(df / (df + t * t), df / 2, 0.5); }
  function tCdf(t, df) {
    const half = 0.5 * tTwoSided(t, df);
    return t >= 0 ? 1 - half : half;
  }
  function tQuantile(p, df) { // inverse CDF by bisection then Newton polish
    if (p <= 0 || p >= 1) throw new Error("p out of range");
    let lo = -1e3, hi = 1e3;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  // F distribution upper tail P(F > f)
  function fUpper(f, d1, d2) {
    if (f <= 0) return 1;
    return ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
  }

  // ---------- normal distribution via regularized incomplete gamma (no erf approximations) ----------
  function gammaP(a, x) { // lower regularized P(a,x)
    if (x <= 0) return 0;
    if (x < a + 1) { // series
      let ap = a, del = 1 / a, s = del;
      for (let n = 0; n < 10000; n++) { ap += 1; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-17) break; }
      return s * Math.exp(-x + a * Math.log(x) - logGamma(a));
    }
    return 1 - gammaQcf(a, x);
  }
  function gammaQcf(a, x) { // upper regularized Q(a,x) by continued fraction (Lentz)
    const TINY = 1e-300; let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d;
    for (let i = 1; i < 10000; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
      c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
  }
  function gammaQ(a, x) { return x < a + 1 ? 1 - gammaP(a, x) : gammaQcf(a, x); }
  // P(Z <= x) for Z ~ N(mean, 1)
  function pnorm(x, mean = 0) {
    const z = x - mean, h = z * z / 2;
    if (z >= 0) return 1 - 0.5 * gammaQ(0.5, h);
    return 0.5 * gammaQ(0.5, h);
  }

  // ---------- studentized range distribution (port of R's ptukey, Copenhaver & Holland 1988) ----------
  const XLEG = [0.981560634246719250690549090149, 0.904117256370474856678465866119, 0.769902674194304687036893833213,
    0.587317954286617447296702418941, 0.367831498998180193752691536644, 0.125233408511468915472441369464];
  const ALEG = [0.047175336386511827194615961485, 0.106939325995318430960254718194, 0.160078328543346226334652529543,
    0.203167426723065921749064455810, 0.233492536538354808760849898925, 0.249147045813402785000562436043];
  function wprob(w, rr, cc) {
    const nleg = 12, ihalf = 6, C1 = -30, C2 = -50, C3 = 60, bb = 8, wlar = 3;
    const qsqz = w * 0.5;
    if (qsqz >= bb) return 1;
    let prW = 2 * pnorm(qsqz) - 1;
    prW = prW >= Math.exp(C2 / cc) ? Math.pow(prW, cc) : 0;
    const wincr = w > wlar ? 2 : 3;
    let blb = qsqz; const binc = (bb - qsqz) / wincr; let bub = blb + binc, einsum = 0;
    const cc1 = cc - 1;
    for (let wi = 1; wi <= wincr; wi++) {
      let elsum = 0; const a = 0.5 * (bub + blb), b = 0.5 * (bub - blb);
      for (let jj = 1; jj <= nleg; jj++) {
        let j, xx;
        if (ihalf < jj) { j = nleg - jj + 1; xx = XLEG[j - 1]; } else { j = jj; xx = -XLEG[j - 1]; }
        const ac = a + b * xx, qexpo = ac * ac;
        if (qexpo > C3) break;
        const pplus = 2 * pnorm(ac), pminus = 2 * pnorm(ac, w);
        let rinsum = pplus * 0.5 - pminus * 0.5;
        if (rinsum >= Math.exp(C1 / cc1)) { rinsum = ALEG[j - 1] * Math.exp(-(0.5 * qexpo)) * Math.pow(rinsum, cc1); elsum += rinsum; }
      }
      elsum *= (2 * b * cc) / Math.sqrt(2 * Math.PI);
      einsum += elsum; blb = bub; bub += binc;
    }
    prW += einsum;
    if (prW <= Math.exp(C1 / rr)) return 0;
    prW = Math.pow(prW, rr);
    return prW >= 1 ? 1 : prW;
  }
  const XLEGQ = [0.989400934991649932596154173450, 0.944575023073232576077988415535, 0.865631202387831743880467897712,
    0.755404408355003033895101194847, 0.617876244402643748446671764049, 0.458016777657227386342419442984,
    0.281603550779258913230460501460, 0.950125098376374401853193354250e-1];
  const ALEGQ = [0.271524594117540948517805724560e-1, 0.622535239386478928628438369944e-1, 0.951585116824927848099251076022e-1,
    0.124628971255533872052476282192, 0.149595988816576732081501730547, 0.169156519395002538189312079030,
    0.182603415044923588866763667969, 0.189450610455068496285396723208];
  // P(Q <= q) for the studentized range with cc groups, df error degrees of freedom (rr = 1)
  function ptukey(q, cc, df, rr = 1) {
    if (q <= 0) return 0;
    if (!isFinite(q)) return 1;
    if (df > 25000) return wprob(q, rr, cc);
    const nlegq = 16, ihalfq = 8, eps1 = -30, eps2 = 1e-14;
    const f2 = df * 0.5; let f2lf = f2 * Math.log(df) - df * Math.LN2 - logGamma(f2);
    const f21 = f2 - 1, ff4 = df * 0.25;
    const ulen = df <= 100 ? 1 : df <= 800 ? 0.5 : df <= 5000 ? 0.25 : 0.125;
    f2lf += Math.log(ulen);
    let ans = 0, otsum = 0;
    for (let i = 1; i <= 50; i++) {
      otsum = 0; const twa1 = (2 * i - 1) * ulen;
      for (let jj = 1; jj <= nlegq; jj++) {
        let j, t1;
        if (ihalfq < jj) { j = jj - ihalfq - 1; t1 = f2lf + f21 * Math.log(twa1 + XLEGQ[j] * ulen) - (XLEGQ[j] * ulen + twa1) * ff4; }
        else { j = jj - 1; t1 = f2lf + f21 * Math.log(twa1 - XLEGQ[j] * ulen) + (XLEGQ[j] * ulen - twa1) * ff4; }
        if (t1 >= eps1) {
          const qsqz = ihalfq < jj ? q * Math.sqrt((XLEGQ[j] * ulen + twa1) * 0.5) : q * Math.sqrt((-(XLEGQ[j] * ulen) + twa1) * 0.5);
          otsum += wprob(qsqz, rr, cc) * ALEGQ[j] * Math.exp(t1);
        }
      }
      if (i * ulen >= 1 && otsum <= eps2) break;
      ans += otsum;
    }
    return ans > 1 ? 1 : ans;
  }
  function qtukey(p, cc, df) { // inverse by bisection (monotone)
    let lo = 0, hi = 1;
    while (ptukey(hi, cc, df) < p) hi *= 2;
    for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (ptukey(mid, cc, df) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // ---------- descriptive ----------
  const sum = a => a.reduce((s, v) => s + v, 0);
  function mean(a) { return sum(a) / a.length; }
  function variance(a) { // two-pass, sample (n-1)
    const m = mean(a); let ss = 0, c = 0;
    for (const v of a) { ss += (v - m) * (v - m); c += v - m; }
    return (ss - c * c / a.length) / (a.length - 1);
  }
  function describe(a) {
    const n = a.length, m = mean(a), sd = Math.sqrt(variance(a)), sem = sd / Math.sqrt(n);
    const s = [...a].sort((x, y) => x - y);
    const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    const tq = tQuantile(0.975, n - 1);
    return { n, mean: m, sd, sem, median, min: s[0], max: s[n - 1], ci95: [m - tq * sem, m + tq * sem],
      q1: quantile6(a, 0.25), q3: quantile6(a, 0.75) };
  }

  // ---------- t-tests ----------
  function tTestStudent(a, b) { // unpaired, equal variances
    const na = a.length, nb = b.length, df = na + nb - 2;
    const sp2 = ((na - 1) * variance(a) + (nb - 1) * variance(b)) / df;
    const diff = mean(a) - mean(b), se = Math.sqrt(sp2 * (1 / na + 1 / nb));
    const t = diff / se, tq = tQuantile(0.975, df);
    return { test: "unpaired t-test", t, df, p: tTwoSided(t, df), diff, ci95: [diff - tq * se, diff + tq * se] };
  }
  function tTestWelch(a, b) {
    const na = a.length, nb = b.length, va = variance(a) / na, vb = variance(b) / nb;
    const se = Math.sqrt(va + vb), diff = mean(a) - mean(b), t = diff / se;
    const df = (va + vb) ** 2 / (va * va / (na - 1) + vb * vb / (nb - 1)), tq = tQuantile(0.975, df);
    return { test: "Welch t-test", t, df, p: tTwoSided(t, df), diff, ci95: [diff - tq * se, diff + tq * se] };
  }
  function tTestPaired(a, b) {
    if (a.length !== b.length) throw new Error("paired test needs equal lengths");
    const d = a.map((v, i) => v - b[i]), n = d.length, df = n - 1;
    const md = mean(d), se = Math.sqrt(variance(d) / n), t = md / se, tq = tQuantile(0.975, df);
    return { test: "paired t-test", t, df, p: tTwoSided(t, df), diff: md, ci95: [md - tq * se, md + tq * se] };
  }

  // ---------- one-way ANOVA ----------
  function anovaOneWay(groups) {
    const all = groups.flat(), N = all.length, k = groups.length, gm = mean(all);
    let ssb = 0, ssw = 0;
    for (const g of groups) {
      const m = mean(g); ssb += g.length * (m - gm) ** 2;
      for (const v of g) ssw += (v - m) ** 2;
    }
    const dfb = k - 1, dfw = N - k, F = (ssb / dfb) / (ssw / dfw);
    return { test: "one-way ANOVA", F, dfb, dfw, p: fUpper(F, dfb, dfw), ssb, ssw };
  }

  // Tukey HSD after one-way ANOVA (Tukey-Kramer for unequal n), same layout as R's TukeyHSD: diff = mean_j - mean_i
  function tukeyHSD(groups, conf = 0.95) {
    const k = groups.length, a = anovaOneWay(groups), mse = a.ssw / a.dfw, m = groups.map(mean);
    const qcrit = qtukey(conf, k, a.dfw), out = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const diff = m[j] - m[i], se = Math.sqrt((mse / 2) * (1 / groups[i].length + 1 / groups[j].length));
      const q = Math.abs(diff) / se;
      out.push({ i, j, diff, lwr: diff - qcrit * se, upr: diff + qcrit * se, q, p: 1 - ptukey(q, k, a.dfw) });
    }
    return { test: "Tukey HSD", anova: a, qcrit, pairs: out };
  }

  // ---------- rank-based (nonparametric) tests; rules follow R's wilcox.test / kruskal.test ----------
  function rank(values) { // average ranks for ties; returns ranks and tie group sizes
    const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = new Array(values.length), ties = [];
    for (let i = 0; i < idx.length;) {
      let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
      if (j > i) ties.push(j - i + 1);
      i = j + 1;
    }
    return { r, ties };
  }
  function chisqUpper(x, df) { return x <= 0 ? 1 : gammaQ(df / 2, x / 2); }
  // Exact conditional (permutation) distributions over the actual mid-ranks, as in R >= 4.6 (stats:::.dwilcox/.dsignrank).
  // Ranks are doubled when any is a half-integer so all sums are integers.
  function scaleRanks(z) { const f = z.every(v => v === Math.floor(v)) ? 1 : 2; return { f, zs: z.map(v => Math.round(f * v)) }; }
  function permDistSubsetSum(zs, m) { // counts of sum over all size-m subsets of zs
    const tot = zs.reduce((a, b) => a + b, 0), dp = [new Float64Array(tot + 1)];
    dp[0][0] = 1; for (let k = 1; k <= m; k++) dp.push(new Float64Array(tot + 1));
    let reach = 0;
    for (const v of zs) {
      reach += v;
      for (let k = Math.min(m, zs.length); k >= 1; k--) { const to = dp[k], from = dp[k - 1]; for (let sIdx = reach; sIdx >= v; sIdx--) to[sIdx] += from[sIdx - v]; }
    }
    return dp[m];
  }
  function permDistSignSum(zs) { // counts of sum over all 2^n include/exclude choices
    const tot = zs.reduce((a, b) => a + b, 0), d = new Float64Array(tot + 1); d[0] = 1; let reach = 0;
    for (const v of zs) { reach += v; for (let sIdx = reach; sIdx >= v; sIdx--) d[sIdx] += d[sIdx - v]; }
    return d;
  }
  function tailProbs(d, q) { // P(S <= q), P(S >= q) for integer q
    let tot = 0, lo = 0, hi = 0;
    for (let sIdx = 0; sIdx < d.length; sIdx++) { tot += d[sIdx]; if (sIdx <= q) lo += d[sIdx]; if (sIdx >= q) hi += d[sIdx]; }
    return [lo / tot, hi / tot];
  }
  function mannWhitney(x, y) { // = R wilcox.test(x, y), two-sided, defaults
    const nx = x.length, ny = y.length, { r, ties } = rank(x.concat(y));
    let rx = 0; for (let i = 0; i < nx; i++) rx += r[i];
    const W = rx - nx * (nx + 1) / 2;
    if (nx < 50 && ny < 50) {
      const { f, zs } = scaleRanks(r), d = permDistSubsetSum(zs, nx), [lo, hi] = tailProbs(d, Math.round(f * rx));
      return { test: "Mann-Whitney test (exact" + (ties.length ? ", with ties" : "") + ")", U: W, p: Math.min(2 * lo, 2 * hi, 1), exact: true };
    }
    const N = nx + ny, tieSum = ties.reduce((s, t) => s + t ** 3 - t, 0);
    const sigma = Math.sqrt((nx * ny / 12) * ((N + 1) - tieSum / (N * (N - 1))));
    let z = W - nx * ny / 2; z = (z - Math.sign(z) * 0.5) / sigma;
    return { test: "Mann-Whitney test (normal approximation, continuity corrected)", U: W, z, p: Math.min(1, 2 * Math.min(pnorm(z), 1 - pnorm(z))), exact: false };
  }
  function wilcoxonSigned(x, y) { // = R wilcox.test(x, y, paired = TRUE), two-sided, defaults
    const dAll = x.map((v, i) => v - y[i]), n = dAll.length;
    if (n < 50) { // exact: rank |d| INCLUDING zeros; distribution over the non-zero ranks
      const { r, ties } = rank(dAll.map(Math.abs)), zeros = dAll.filter(v => v === 0).length;
      let V = 0; dAll.forEach((v, i) => { if (v > 0) V += r[i]; });
      const z = r.filter((_, i) => dAll[i] !== 0), { f, zs } = scaleRanks(z), d = permDistSignSum(zs);
      const center = z.reduce((a, b) => a + b, 0) / 2, [lo, hi] = tailProbs(d, Math.round(f * V));
      return { test: "Wilcoxon matched-pairs signed rank test (exact" + (ties.length || zeros ? ", with ties/zeros" : "") + ")", V, n, zeros, p: Math.min(2 * (V > center ? hi : lo), 1), exact: true };
    }
    const d = dAll.filter(v => v !== 0), m = d.length, zeros = n - m, { r, ties } = rank(d.map(Math.abs));
    let V = 0; d.forEach((v, i) => { if (v > 0) V += r[i]; });
    const tieSum = ties.reduce((s, t) => s + t ** 3 - t, 0);
    const sigma = Math.sqrt(m * (m + 1) * (2 * m + 1) / 24 - tieSum / 48);
    let zz = V - m * (m + 1) / 4; zz = (zz - Math.sign(zz) * 0.5) / sigma;
    return { test: "Wilcoxon matched-pairs signed rank test (normal approximation)", V, n: m, zeros, z: zz, p: Math.min(1, 2 * Math.min(pnorm(zz), 1 - pnorm(zz))), exact: false };
  }
  function kruskalWallis(groups) {
    const all = groups.flat(), n = all.length, k = groups.length, { r, ties } = rank(all);
    let s = 0, off = 0;
    for (const g of groups) { let rs = 0; for (let i = 0; i < g.length; i++) rs += r[off + i]; s += rs * rs / g.length; off += g.length; }
    const tieSum = ties.reduce((a, t) => a + t ** 3 - t, 0);
    const H = (12 * s / (n * (n + 1)) - 3 * (n + 1)) / (1 - tieSum / (n ** 3 - n));
    return { test: "Kruskal-Wallis test", H, df: k - 1, p: chisqUpper(H, k - 1) };
  }
  // Dunn's multiple comparisons after Kruskal-Wallis: z from mean ranks with tie correction,
  // two-sided P, Bonferroni-adjusted (P x number of comparisons, capped at 1) the usual default in lab statistics software.
  function dunn(groups) {
    const all = groups.flat(), N = all.length, k = groups.length, { r, ties } = rank(all), mr = [];
    let off = 0; for (const g of groups) { let s = 0; for (let i = 0; i < g.length; i++) s += r[off + i]; mr.push(s / g.length); off += g.length; }
    const tieSum = ties.reduce((a, t) => a + t ** 3 - t, 0), base = N * (N + 1) / 12 - tieSum / (12 * (N - 1));
    const K = k * (k - 1) / 2, pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const z = (mr[j] - mr[i]) / Math.sqrt(base * (1 / groups[i].length + 1 / groups[j].length));
      const p = 2 * (1 - pnorm(Math.abs(z)));
      pairs.push({ i, j, diffMeanRank: mr[j] - mr[i], z, pRaw: p, p: Math.min(1, p * K) });
    }
    return { test: "Dunn's multiple comparisons (Bonferroni)", meanRanks: mr, pairs };
  }
  // quantile, R type 6 (= (n+1)p rule, the common (n+1)p percentile definition)
  function quantile6(a, p) {
    const s = [...a].sort((x, y) => x - y), n = s.length, h = (n + 1) * p;
    if (h <= 1) return s[0]; if (h >= n) return s[n - 1];
    const lo = Math.floor(h); return s[lo - 1] + (h - lo) * (s[lo] - s[lo - 1]);
  }

  // D'Agostino-Pearson omnibus normality test (same formulas as scipy.stats.normaltest); needs n >= 8
  function normalityDP(a) {
    const n = a.length; if (n < 8) return null;
    const m = mean(a); let m2 = 0, m3 = 0, m4 = 0;
    for (const v of a) { const d = v - m; m2 += d * d; m3 += d ** 3; m4 += d ** 4; }
    m2 /= n; m3 /= n; m4 /= n;
    if (m2 === 0) return null;
    const b1 = m3 / m2 ** 1.5, b2 = m4 / (m2 * m2);
    let y = b1 * Math.sqrt(((n + 1) * (n + 3)) / (6 * (n - 2)));
    const beta2 = 3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3) / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
    const W2 = -1 + Math.sqrt(2 * (beta2 - 1)), delta = 1 / Math.sqrt(0.5 * Math.log(W2)), alpha = Math.sqrt(2 / (W2 - 1));
    if (y === 0) y = 1;
    const Zs = delta * Math.log(y / alpha + Math.sqrt((y / alpha) ** 2 + 1));
    const E = 3 * (n - 1) / (n + 1), varb2 = 24 * n * (n - 2) * (n - 3) / ((n + 1) ** 2 * (n + 3) * (n + 5));
    const x = (b2 - E) / Math.sqrt(varb2);
    const sb1 = 6 * (n * n - 5 * n + 2) / ((n + 7) * (n + 9)) * Math.sqrt(6 * (n + 3) * (n + 5) / (n * (n - 2) * (n - 3)));
    const A = 6 + 8 / sb1 * (2 / sb1 + Math.sqrt(1 + 4 / (sb1 * sb1)));
    const t1 = 1 - 2 / (9 * A), den = 1 + x * Math.sqrt(2 / (A - 4));
    const t2 = Math.sign(den) * Math.cbrt((1 - 2 / A) / Math.abs(den));
    const Zk = (t1 - t2) / Math.sqrt(2 / (9 * A)), K2 = Zs * Zs + Zk * Zk;
    return { test: "D'Agostino-Pearson normality test", K2, p: Math.exp(-K2 / 2), skewZ: Zs, kurtZ: Zk };
  }

  // ---------- 4-parameter dose-response (X = log10 dose, the standard lab form) ----------
  // Y = Bottom + (Top-Bottom) / (1 + 10^((LogEC50 - X) * Hill))
  function model4pl(p, x) { return p[0] + (p[1] - p[0]) / (1 + Math.pow(10, (p[2] - x) * p[3])); }
  function jac4pl(p, x) {
    const LN10 = Math.LN10, u = Math.pow(10, (p[2] - x) * p[3]), q = 1 / (1 + u), r = (p[1] - p[0]) * q * q * u * LN10;
    return [u * q, q, -r * p[3], -r * (p[2] - x)];
  }
  function solve(A, b) { // Gauss-Jordan with partial pivoting
    const n = b.length, M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      if (M[c][c] === 0) throw new Error("singular matrix");
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[n] / M[i][i]);
  }
  function inverse(A) { const n = A.length; return A[0].map((_, j) => solve(A, A.map((_, i) => (i === j ? 1 : 0)))).map((col, j, cols) => cols.map(c => c[j])); }
  function fit4pl(x, y, init) {
    const n = x.length;
    let p = init ? [...init] : guess4pl(x, y);
    const ssr = q => x.reduce((s, xi, i) => s + (y[i] - model4pl(q, xi)) ** 2, 0);
    let cur = ssr(p), lambda = 1e-3;
    for (let it = 0; it < 2000; it++) {
      const JTJ = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]], JTr = [0,0,0,0];
      for (let i = 0; i < n; i++) {
        const J = jac4pl(p, x[i]), r = y[i] - model4pl(p, x[i]);
        for (let a = 0; a < 4; a++) { JTr[a] += J[a] * r; for (let b = 0; b < 4; b++) JTJ[a][b] += J[a] * J[b]; }
      }
      let improved = false;
      for (let tries = 0; tries < 60; tries++) {
        const A = JTJ.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) : v)));
        let step; try { step = solve(A, JTr); } catch (e) { lambda *= 10; continue; }
        const np = p.map((v, a) => v + step[a]), ns = ssr(np);
        if (ns < cur) {
          const rel = (cur - ns) / Math.max(cur, 1e-300);
          const small = step.every((s, a) => Math.abs(s) <= 1e-13 * (Math.abs(p[a]) + 1e-13));
          p = np; cur = ns; lambda = Math.max(lambda / 10, 1e-15); improved = true;
          if (rel < 1e-15 || small) it = 1e9;
          break;
        }
        lambda *= 10;
      }
      if (!improved) break;
    }
    // standard errors from (J^T J)^-1 * SSR/(n-4)
    const JTJ = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
    for (let i = 0; i < n; i++) { const J = jac4pl(p, x[i]); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) JTJ[a][b] += J[a] * J[b]; }
    const df = n - 4, s2 = cur / df, cov = inverse(JTJ).map(row => row.map(v => v * s2));
    const se = cov.map((row, a) => Math.sqrt(row[a])), tq = tQuantile(0.975, df);
    const names = ["bottom", "top", "logEC50", "hill"], out = { test: "4PL dose-response", ssr: cur, df };
    names.forEach((nm, a) => { out[nm] = p[a]; out[nm + "_se"] = se[a]; out[nm + "_ci95"] = [p[a] - tq * se[a], p[a] + tq * se[a]]; });
    out.ec50 = Math.pow(10, p[2]);
    return out;
  }
  // Levenberg-Marquardt for any least-squares model: res(p) -> residuals, jac(p) -> rows of d(model)/d(p)
  function lmFit(res, jac, p0) {
    let p = [...p0], r = res(p), cur = r.reduce((s, v) => s + v * v, 0), lambda = 1e-3; const k = p.length;
    for (let it = 0; it < 3000; it++) {
      const J = jac(p), A0 = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
      J.forEach((row, i) => { for (let a = 0; a < k; a++) { g[a] += row[a] * r[i]; for (let b = 0; b < k; b++) A0[a][b] += row[a] * row[b]; } });
      let improved = false;
      for (let tries = 0; tries < 60; tries++) {
        const A = A0.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) : v)));
        let step; try { step = solve(A, g); } catch (e) { lambda *= 10; continue; }
        const np = p.map((v, a) => v + step[a]), nr = res(np), ns = nr.reduce((s, v) => s + v * v, 0);
        if (ns < cur) { const rel = (cur - ns) / Math.max(cur, 1e-300), small = step.every((st, a) => Math.abs(st) <= 1e-13 * (Math.abs(p[a]) + 1e-13));
          p = np; r = nr; cur = ns; lambda = Math.max(lambda / 10, 1e-15); improved = true; if (rel < 1e-15 || small) it = 1e9; break; }
        lambda *= 10;
      }
      if (!improved) break;
    }
    return { p, ssr: cur };
  }
  // Compare two 4PL curves by the extra sum-of-squares F test (as R anova(nls, nls) does):
  // (1) is logEC50 the same? separate curves vs curves sharing logEC50; (2) is one curve enough for both data sets?
  function compare4pl(x1, y1, x2, y2) {
    const f1 = fit4pl(x1, y1), f2 = fit4pl(x2, y2), n = x1.length + x2.length;
    const ssSep = f1.ssr + f2.ssr, dfSep = n - 8;
    // shared logEC50: p = [b1, t1, h1, b2, t2, h2, L]
    const P1 = q => [q[0], q[1], q[6], q[2]], P2 = q => [q[3], q[4], q[6], q[5]];
    const res = q => x1.map((x, i) => y1[i] - model4pl(P1(q), x)).concat(x2.map((x, i) => y2[i] - model4pl(P2(q), x)));
    const jac = q => x1.map(x => { const j = jac4pl(P1(q), x); return [j[0], j[1], j[3], 0, 0, 0, j[2]]; }).concat(x2.map(x => { const j = jac4pl(P2(q), x); return [0, 0, 0, j[0], j[1], j[3], j[2]]; }));
    const starts = [f1.logEC50, f2.logEC50, (f1.logEC50 + f2.logEC50) / 2];
    let sh = null; for (const L of starts) { const t = lmFit(res, jac, [f1.bottom, f1.top, f1.hill, f2.bottom, f2.top, f2.hill, L]); if (!sh || t.ssr < sh.ssr) sh = t; }
    const dfSh = n - 7, Fe = ((sh.ssr - ssSep) / 1) / (ssSep / dfSep);
    const all = fit4pl(x1.concat(x2), y1.concat(y2)), dfAll = n - 4, Fa = ((all.ssr - ssSep) / 4) / (ssSep / dfSep);
    return { test: "Extra sum-of-squares F test", fit1: f1, fit2: f2, ssSeparate: ssSep, dfSeparate: dfSep,
      ec50: { ssShared: sh.ssr, dfShared: dfSh, sharedLogEC50: sh.p[6], F: Fe, df1: 1, df2: dfSep, p: fUpper(Fe, 1, dfSep), logRatio: f2.logEC50 - f1.logEC50 },
      whole: { ssOne: all.ssr, dfOne: dfAll, F: Fa, df1: 4, df2: dfSep, p: fUpper(Fa, 4, dfSep) } };
  }
  function guess4pl(x, y) {
    const lo = Math.min(...y), hi = Math.max(...y), mid = (lo + hi) / 2;
    let best = 0; for (let i = 1; i < x.length; i++) if (Math.abs(y[i] - mid) < Math.abs(y[best] - mid)) best = i;
    const mx = mean(x), my = mean(y); let cov = 0; for (let i = 0; i < x.length; i++) cov += (x[i] - mx) * (y[i] - my);
    // Top is the plateau at high X when Hill>0, at low X when Hill<0; so Bottom=lo, Top=hi, sign(Hill)=trend
    return [lo, hi, x[best], cov >= 0 ? 1 : -1];
  }

  // ---------- regression and correlation (textbook formulas) ----------
  function qnorm(p) { // inverse normal CDF by bisection on pnorm, then one Newton step
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (pnorm(m) < p) lo = m; else hi = m; if (hi - lo < 1e-15) break; }
    return (lo + hi) / 2;
  }
  function sums(x, y) {
    const n = x.length, mx = mean(x), my = mean(y); let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    return { n, mx, my, sxx, syy, sxy };
  }
  function linReg(x, y) { // = R lm(y ~ x)
    const { n, mx, my, sxx, syy, sxy } = sums(x, y), df = n - 2;
    const slope = sxy / sxx, intercept = my - slope * mx;
    let sse = 0; for (let i = 0; i < n; i++) { const e = y[i] - intercept - slope * x[i]; sse += e * e; }
    const s2 = sse / df, seSlope = Math.sqrt(s2 / sxx), seInt = Math.sqrt(s2 * (1 / n + mx * mx / sxx)), tq = tQuantile(0.975, df);
    const t = slope / seSlope;
    return { test: "Simple linear regression", n, df, slope, intercept, seSlope, seInt,
      slopeCI: [slope - tq * seSlope, slope + tq * seSlope], intCI: [intercept - tq * seInt, intercept + tq * seInt],
      r2: 1 - sse / syy, syx: Math.sqrt(s2), t, F: t * t, p: tTwoSided(t, df), xIntercept: -intercept / slope };
  }
  function pearson(x, y) { // = R cor.test(x, y)
    const { n, sxx, syy, sxy } = sums(x, y), r = sxy / Math.sqrt(sxx * syy), df = n - 2;
    const t = r * Math.sqrt(df / (1 - r * r)), out = { test: "Pearson correlation", n, r, t, df, p: tTwoSided(t, df), r2: r * r };
    if (n > 3) { const z = Math.atanh(r), h = qnorm(0.975) / Math.sqrt(n - 3); out.ci95 = [Math.tanh(z - h), Math.tanh(z + h)]; }
    return out;
  }
  function spearman(x, y) { // = R cor.test(x, y, method = "spearman", exact = FALSE)
    const r = pearson(rank(x).r, rank(y).r).r, n = x.length, df = n - 2, t = r / Math.sqrt((1 - r * r) / df);
    return { test: "Spearman correlation", n, rho: r, t, df, p: tTwoSided(t, df) };
  }
  // ---------- contingency tables ----------
  function chiSquare(tab, yates) { // = R chisq.test(tab, correct = yates); yates applies to 2x2 only
    const R = tab.length, C = tab[0].length, rs = tab.map(r => sum(r)), cs = tab[0].map((_, j) => sum(tab.map(r => r[j]))), N = sum(rs);
    const corr = yates && R === 2 && C === 2; let X2 = 0;
    const E = tab.map((r, i) => r.map((_, j) => rs[i] * cs[j] / N));
    const Y = corr ? Math.min(0.5, ...tab.flatMap((r, i) => r.map((v, j) => Math.abs(v - E[i][j])))) : 0;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) X2 += Math.pow(Math.abs(tab[i][j] - E[i][j]) - Y, 2) / E[i][j];
    const df = (R - 1) * (C - 1), lowE = E.flat().filter(e => e < 5).length;
    return { test: "Chi-square test" + (corr ? " (Yates corrected)" : ""), X2, df, p: chisqUpper(X2, df), expected: E, lowExpected: lowE };
  }
  function lchoose(n, k) { return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1); }
  function fisher2x2(tab) { // two-sided P as R fisher.test: sum of tables no more likely than the observed
    const [[a, b], [c, d]] = tab, m = a + c, n = b + d, k = a + b, lo = Math.max(0, k - n), hi = Math.min(k, m);
    const lp = []; for (let x = lo; x <= hi; x++) lp.push(lchoose(m, x) + lchoose(n, k - x));
    const mx = Math.max(...lp), pr = lp.map(v => Math.exp(v - mx)), tot = sum(pr), obs = pr[a - lo];
    let p = 0; for (const v of pr) if (v <= obs * (1 + 1e-7)) p += v;
    const or = (a * d) / (b * c), out = { test: "Fisher's exact test", p: Math.min(1, p / tot), oddsRatio: or };
    if (a && b && c && d) { const s = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d), z = qnorm(0.975); out.orCI = [or * Math.exp(-z * s), or * Math.exp(z * s)];
      const p1 = a / (a + b), p2 = c / (c + d), rr = p1 / p2, s2 = Math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d));
      out.relativeRisk = rr; out.rrCI = [rr * Math.exp(-z * s2), rr * Math.exp(z * s2)]; }
    return out;
  }
  // ---------- survival: Kaplan-Meier and log-rank ----------
  function kaplanMeier(time, event) { // = R survfit(Surv(time, event) ~ 1): steps at event times, Greenwood SE
    const idx = time.map((_, i) => i).sort((i, j) => time[i] - time[j]), steps = [];
    let atRisk = time.length, S = 1, gw = 0, i = 0;
    while (i < idx.length) {
      const t = time[idx[i]]; let d = 0, c = 0;
      while (i < idx.length && time[idx[i]] === t) { if (event[idx[i]]) d++; else c++; i++; }
      if (d > 0) { S *= 1 - d / atRisk; if (atRisk > d) gw += d / (atRisk * (atRisk - d));
        // 95% CI on the log scale (R survfit default conf.type = "log"); undefined once S = 0, as in R
        const z = 1.959963984540054, lo = S > 0 ? S * Math.exp(-z * Math.sqrt(gw)) : NaN, hi = S > 0 ? Math.min(1, S * Math.exp(z * Math.sqrt(gw))) : NaN;
        steps.push({ t, nRisk: atRisk, nEvent: d, surv: S, se: S > 0 ? S * Math.sqrt(gw) : NaN, lower: lo, upper: hi }); } // SE undefined once S = 0 (as R)
      atRisk -= d + c;
    }
    // median: first time S <= 0.5; if S == 0.5 exactly on a flat stretch, R takes the midpoint to the next step
    let median = null;
    for (let s = 0; s < steps.length; s++) {
      if (Math.abs(steps[s].surv - 0.5) < 1e-10) { median = s + 1 < steps.length ? (steps[s].t + steps[s + 1].t) / 2 : steps[s].t; break; }
      if (steps[s].surv < 0.5) { median = steps[s].t; break; }
    }
    // median CI = where the CI curves cross 0.5 (R quantile.survfit): first time a curve is <= 0.5, midpoint on an exact tie
    const cross = key => { for (let s = 0; s < steps.length; s++) { const v = steps[s][key]; if (!Number.isFinite(v)) continue; // CI undefined once S = 0: R reports "not reached"
      if (Math.abs(v - 0.5) < 1e-10) return s + 1 < steps.length ? (steps[s].t + steps[s + 1].t) / 2 : steps[s].t; if (v < 0.5) return steps[s].t; } return null; };
    return { test: "Kaplan-Meier", n: time.length, events: sum(event.map(e => (e ? 1 : 0))), steps, median, medianLower: cross("lower"), medianUpper: cross("upper") };
  }
  function logRank(time, event, group) { // = R survdiff(Surv(time, event) ~ group)
    const g = [...new Set(group)], k = g.length, gi = group.map(v => g.indexOf(v));
    const times = [...new Set(time.filter((_, i) => event[i]))].sort((a, b) => a - b);
    const O = new Array(k).fill(0), E = new Array(k).fill(0), V = g.map(() => new Array(k).fill(0));
    for (const t of times) {
      const nr = new Array(k).fill(0), dr = new Array(k).fill(0);
      time.forEach((ti, i) => { if (ti >= t) nr[gi[i]]++; if (ti === t && event[i]) dr[gi[i]]++; });
      const N = sum(nr), D = sum(dr); if (N < 1) continue;
      for (let a = 0; a < k; a++) { O[a] += dr[a]; E[a] += D * nr[a] / N;
        if (N > 1) for (let b = 0; b < k; b++) V[a][b] += D * (N - D) / (N - 1) * nr[a] / N * ((a === b ? 1 : 0) - nr[b] / N); }
    }
    const diff = O.map((o, a) => o - E[a]).slice(0, k - 1), Vs = V.slice(0, k - 1).map(r => r.slice(0, k - 1));
    const x = solve(Vs, diff), chisq = sum(diff.map((v, a) => v * x[a]));
    return { test: "Log-rank (Mantel-Cox) test", groups: g, observed: O, expected: E, chisq, df: k - 1, p: chisqUpper(chisq, k - 1) };
  }

  // Cox proportional hazards with one grouping factor (= R coxph(Surv(time, event) ~ factor(group, levels)), Efron ties).
  // Hazard ratio of each group vs the first level, Wald 95% CI and P, likelihood ratio test overall.
  function coxph(time, event, group, levels) {
    const lv = levels || [...new Set(group)], p = lv.length - 1, n = time.length;
    if (p < 1) throw new Error("need at least two groups");
    const X = group.map(g => lv.slice(1).map(l => (g === l ? 1 : 0)));
    const mx = Array.from({ length: p }, (_, a) => X.reduce((s, r) => s + r[a], 0) / n), Xc = X.map(r => r.map((v, a) => v - mx[a]));
    const ord = time.map((_, i) => i).sort((i, j) => time[j] - time[i]); // descending time: risk sets grow
    const evTimes = [...new Set(time.filter((_, i) => event[i]))].sort((a, b) => b - a);
    function lik(beta) {
      const r = Xc.map(x => Math.exp(x.reduce((s, v, a) => s + v * beta[a], 0)));
      let ll = 0; const g = new Array(p).fill(0), I = Array.from({ length: p }, () => new Array(p).fill(0));
      let S0 = 0; const S1 = new Array(p).fill(0), S2 = Array.from({ length: p }, () => new Array(p).fill(0)); let k = 0;
      for (const t of evTimes) {
        while (k < n && time[ord[k]] >= t) { const i = ord[k], ri = r[i]; S0 += ri; for (let a = 0; a < p; a++) { S1[a] += ri * Xc[i][a]; for (let b = 0; b < p; b++) S2[a][b] += ri * Xc[i][a] * Xc[i][b]; } k++; }
        const D = time.map((_, i) => i).filter(i => time[i] === t && event[i]), d = D.length;
        let D0 = 0; const D1 = new Array(p).fill(0), D2 = Array.from({ length: p }, () => new Array(p).fill(0));
        for (const i of D) { const ri = r[i]; D0 += ri; ll += Math.log(ri); for (let a = 0; a < p; a++) { g[a] += Xc[i][a]; D1[a] += ri * Xc[i][a]; for (let b = 0; b < p; b++) D2[a][b] += ri * Xc[i][a] * Xc[i][b]; } }
        for (let l = 0; l < d; l++) { const f = l / d, s0 = S0 - f * D0, s1 = S1.map((v, a) => v - f * D1[a]);
          ll -= Math.log(s0); for (let a = 0; a < p; a++) { g[a] -= s1[a] / s0; for (let b = 0; b < p; b++) I[a][b] += (S2[a][b] - f * D2[a][b]) / s0 - s1[a] * s1[b] / (s0 * s0); } }
      }
      return { ll, g, I };
    }
    let beta = new Array(p).fill(0), cur = lik(beta); const ll0 = cur.ll;
    for (let it = 0; it < 30; it++) { // Newton-Raphson with step halving, as R's coxph.fit
      const step = solve(cur.I, cur.g); let nb = beta.map((v, a) => v + step[a]), nx = lik(nb), h = 0;
      while (!(nx.ll >= cur.ll - 1e-12) && h < 20) { nb = beta.map((v, a) => (v + nb[a]) / 2); nx = lik(nb); h++; }
      const done = Math.abs(nx.ll - cur.ll) <= 1e-12 * Math.max(1, Math.abs(cur.ll)); beta = nb; cur = nx; if (done && it > 0) break;
    }
    const V = Array.from({ length: p }, (_, a) => solve(cur.I, Array.from({ length: p }, (_, b) => (a === b ? 1 : 0))));
    const z = 1.959963984540054, lr = 2 * (cur.ll - ll0);
    return { test: "Cox proportional hazards", levels: lv, logLik: cur.ll, logLik0: ll0, lrChisq: lr, lrDf: p, lrP: chisqUpper(lr, p),
      terms: lv.slice(1).map((l, a) => { const se = Math.sqrt(V[a][a]), b = beta[a]; return { group: l, coef: b, se, hr: Math.exp(b), lower: Math.exp(b - z * se), upper: Math.exp(b + z * se), z: b / se, p: 2 * pnorm(-Math.abs(b / se)) }; }) };
  }

  // ---------- multiple-testing corrections (= R p.adjust) ----------
  function pAdjustBH(p) { // Benjamini-Hochberg false discovery rate
    const n = p.length, o = p.map((v, i) => i).sort((a, b) => p[b] - p[a]), q = new Array(n); let m = 1;
    o.forEach((i, k) => { m = Math.min(m, p[i] * n / (n - k)); q[i] = Math.min(1, m); });
    return q;
  }
  function pAdjustHolm(p) {
    const n = p.length, o = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), q = new Array(n); let m = 0;
    o.forEach((i, k) => { m = Math.max(m, (n - k) * p[i]); q[i] = Math.min(1, m); });
    return q;
  }

  // ---------- power and sample size (written from the definitions; matches R power.t.test / power.prop.test / power.anova.test) ----------
  function ptNoncentralUpper(t, df, ncp) {
    // P(T > t), T = (Z + ncp) / sqrt(V/df), V ~ chi-square(df). Integrate over w = sqrt(V) with Simpson's rule.
    const c = Math.sqrt(df), lo = Math.max(0, c - 10), hi = c + 10, N = 1000, h = (hi - lo) / N; // density of w has sd ~0.71, so +-10 covers it
    const lnorm = (df / 2 - 1) * Math.LN2 + logGamma(df / 2);
    let s = 0;
    for (let i = 0; i <= N; i++) {
      const w = lo + i * h, dens = w > 0 ? Math.exp((df - 1) * Math.log(w) - w * w / 2 - lnorm) : (df === 1 ? Math.exp(-lnorm) : 0);
      const f = dens * pnorm(ncp - t * w / c); // P(Z > t w / sqrt(df) - ncp)
      s += f * (i === 0 || i === N ? 1 : i % 2 ? 4 : 2);
    }
    return Math.min(1, Math.max(0, s * h / 3));
  }
  function fQuantileUpper(alpha, d1, d2) { // f with P(F > f) = alpha
    let lo = 0, hi = 1; while (fUpper(hi, d1, d2) > alpha) hi *= 2;
    for (let i = 0; i < 200 && hi - lo > 1e-14 * hi; i++) { const m = (lo + hi) / 2; if (fUpper(m, d1, d2) > alpha) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function pfNoncentralUpper(f, d1, d2, ncp) { // Poisson mixture of central F (beta) tails
    if (ncp === 0) return fUpper(f, d1, d2);
    const x = d2 / (d2 + d1 * f), mu = ncp / 2, jmax = Math.ceil(mu + 40 * Math.sqrt(mu) + 100); let s = 0;
    for (let j = 0; j <= jmax; j++) { const w = Math.exp(-mu + j * Math.log(mu) - logGamma(j + 1)); if (w < 1e-300 && j > mu) break; s += w * ibeta(x, d2 / 2, d1 / 2 + j); }
    return Math.min(1, s); // P(F' > f) = sum_j Pois(j) * I_{x}(d2/2, d1/2 + j)
  }
  function root(fn, lo, hi) { // fn increasing; Illinois (modified regula falsi) on log scale, then exact to ~1e-12
    let fa = fn(lo); if (fa >= 0) return lo;
    let top = Math.min(hi, lo * 2), fb = fn(top); while (fb <= 0 && top < hi) { top = Math.min(hi, top * 2); fb = fn(top); } // grow the bracket from small n
    if (fb <= 0) return hi;
    let a = Math.log(lo), b = Math.log(top), side = 0, prev = NaN;
    for (let i = 0; i < 200; i++) {
      const c = (a * fb - b * fa) / (fb - fa), fc = fn(Math.exp(c));
      if (fc === 0 || Math.abs(b - a) < 1e-13 || Math.abs(c - prev) < 1e-15) return Math.exp(c); prev = c;
      if (fc < 0) { a = c; fa = fc; if (side === -1) fb /= 2; side = -1; } else { b = c; fb = fc; if (side === 1) fa /= 2; side = 1; }
      if (Math.abs(fc) < 1e-15) return Math.exp(c);
    }
    return Math.exp((a + b) / 2);
  }
  // type: "two.sample" or "one.sample" (paired = one sample of differences); two-sided, like R's default (strict = FALSE)
  function powerT({ n, delta, sd = 1, alpha = 0.05, type = "two.sample" }) {
    const two = type === "two.sample", nu = two ? 2 * (n - 1) : n - 1, ncp = (two ? Math.sqrt(n / 2) : Math.sqrt(n)) * delta / sd;
    return ptNoncentralUpper(tQuantile(1 - alpha / 2, nu), nu, ncp);
  }
  function sampleSizeT({ power, delta, sd = 1, alpha = 0.05, type = "two.sample" }) {
    return root(n => powerT({ n, delta, sd, alpha, type }) - power, 2, 1e7);
  }
  function detectableT({ n, power, sd = 1, alpha = 0.05, type = "two.sample" }) {
    return root(d => powerT({ n, delta: d, sd, alpha, type }) - power, sd * 1e-7, sd * 1e3);
  }
  function powerProp({ n, p1, p2, alpha = 0.05 }) { // = R power.prop.test, strict = FALSE
    const q1 = 1 - p1, q2 = 1 - p2, z = qnorm(1 - alpha / 2);
    return pnorm((Math.sqrt(n * (p1 - p2) ** 2) - z * Math.sqrt((p1 + p2) * (q1 + q2) / 2)) / Math.sqrt(p1 * q1 + p2 * q2));
  }
  function sampleSizeProp({ power, p1, p2, alpha = 0.05 }) { return root(n => powerProp({ n, p1, p2, alpha }) - power, 2, 1e7); }
  function powerAnova({ groups, n, betweenVar, withinVar, alpha = 0.05 }) { // = R power.anova.test
    const d1 = groups - 1, d2 = (n - 1) * groups, ncp = (groups - 1) * n * betweenVar / withinVar; // as R: betweenVar = var(group means)
    return pfNoncentralUpper(fQuantileUpper(alpha, d1, d2), d1, d2, ncp);
  }
  function sampleSizeAnova(o) { return root(n => powerAnova({ ...o, n }) - o.power, 2, 1e7); }

  // ---------- two-way ANOVA (regression approach, sum-to-zero coding; Type III = R drop1 with contr.sum) ----------
  function rssOf(rows, y, cols) { // residual sum of squares of least squares on the chosen columns
    const p = cols.length, XtX = cols.map(() => new Array(p).fill(0)), Xty = new Array(p).fill(0);
    rows.forEach((r, k) => { for (let i = 0; i < p; i++) { const xi = r[cols[i]]; Xty[i] += xi * y[k]; for (let j = 0; j < p; j++) XtX[i][j] += xi * r[cols[j]]; } });
    const b = solve(XtX, Xty); let rss = 0;
    rows.forEach((r, k) => { let f = 0; for (let i = 0; i < p; i++) f += b[i] * r[cols[i]]; rss += (y[k] - f) ** 2; });
    return rss;
  }
  function twoWayAnova(A, B, y) { // A, B: level labels per value; y: values
    const la = [...new Set(A)], lb = [...new Set(B)], a = la.length, b = lb.length, N = y.length;
    if (a < 2 || b < 2) throw new Error("each factor needs at least 2 levels");
    const n = la.map(x => lb.map(z => 0)); A.forEach((v, k) => n[la.indexOf(v)][lb.indexOf(B[k])]++);
    if (n.some(r => r.some(c => c === 0))) throw new Error("every combination of the two factors needs at least one value");
    const replicated = n.some(r => r.some(c => c > 1)), code = (lev, k, j) => (lev === j ? 1 : lev === k - 1 ? -1 : 0);
    const rows = y.map((_, k) => { const ia = la.indexOf(A[k]), ib = lb.indexOf(B[k]), r = [1];
      for (let j = 0; j < a - 1; j++) r.push(code(ia, a, j));
      for (let j = 0; j < b - 1; j++) r.push(code(ib, b, j));
      if (replicated) for (let i = 0; i < a - 1; i++) for (let j = 0; j < b - 1; j++) r.push(code(ia, a, i) * code(ib, b, j));
      return r; });
    const all = rows[0].map((_, i) => i), cA = all.slice(1, a), cB = all.slice(a, a + b - 1), cAB = replicated ? all.slice(a + b - 1) : [];
    const my0 = mean(y), yc = y.map(v => v - my0); // centring keeps digits when values are large
    const rssFull = rssOf(rows, yc, all), dfRes = N - all.length;
    if (dfRes < 1) throw new Error("not enough values to estimate the error");
    const mse = rssFull / dfRes, my = mean(y), sst = sum(y.map(v => (v - my) ** 2));
    const term = (name, cols) => { const ss = rssOf(rows, yc, all.filter(c => !cols.includes(c))) - rssFull, df = cols.length, F = ss / df / mse;
      return { name, ss, df, ms: ss / df, F, p: fUpper(F, df, dfRes), pctTotal: 100 * ss / sst }; };
    const terms = [...(cAB.length ? [term("interaction", cAB)] : []), term("rows", cB), term("columns", cA)];
    const cell = la.map((x, i) => lb.map((z, j) => { const v = y.filter((_, k) => A[k] === x && B[k] === z); return { n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, values: v }; }));
    return { test: "Two-way ANOVA", colLevels: la, rowLevels: lb, terms, residual: { ss: rssFull, df: dfRes, ms: mse }, sst, cell, replicated, balanced: n.flat().every(c => c === n[0][0]) };
  }
  function twoWayCompare(res, within = "rows", alpha = 0.05) { // Sidak-adjusted t tests with the pooled error, family = all comparisons
    const { colLevels: la, rowLevels: lb, cell, residual: { ms, df } } = res, out = [];
    const outer = within === "rows" ? lb : la, inner = within === "rows" ? la : lb;
    outer.forEach((o, oi) => { for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) {
      const ci = within === "rows" ? cell[i][oi] : cell[oi][i], cj = within === "rows" ? cell[j][oi] : cell[oi][j];
      const diff = cj.mean - ci.mean, se = Math.sqrt(ms * (1 / ci.n + 1 / cj.n)), t = diff / se;
      out.push({ at: o, a: inner[i], b: inner[j], diff, se, t, pRaw: tTwoSided(t, df) }); } });
    const m = out.length, tq = tQuantile(1 - (1 - Math.pow(1 - alpha, 1 / m)) / 2, df);
    out.forEach(c => { c.p = Math.min(1, 1 - Math.pow(1 - c.pRaw, m)); if (c.pRaw < 1e-12) c.p = Math.min(1, m * c.pRaw); c.ci95 = [c.diff - tq * c.se, c.diff + tq * c.se]; });
    return { method: "Sidak", family: m, comparisons: out };
  }

  // ---------- Shapiro-Wilk normality test (Royston 1995, algorithm AS R94; same steps as R's swilk.c) ----------
  function poly(cc, x) { let r = 0; for (let i = cc.length - 1; i >= 0; i--) r = r * x + cc[i]; return r; }
  function shapiroWilk(values) {
    const x = values.filter(Number.isFinite).slice().sort((a, b) => a - b), n = x.length;
    if (n < 3) throw new Error("Shapiro-Wilk needs at least 3 values");
    if (n > 5000) throw new Error("Shapiro-Wilk is defined for at most 5000 values");
    if (x[n - 1] - x[0] < 1e-19 * Math.max(1, Math.abs(x[0]))) throw new Error("all values are identical");
    const nn2 = Math.floor(n / 2), a = new Array(nn2 + 1).fill(0); // a[1..nn2]
    if (n === 3) a[1] = Math.SQRT1_2;
    else {
      const an25 = n + 0.25, m = [0]; let summ2 = 0;
      for (let i = 1; i <= nn2; i++) { m[i] = qnorm((i - 0.375) / an25); summ2 += m[i] * m[i]; }
      summ2 *= 2; const ssumm2 = Math.sqrt(summ2), rsn = 1 / Math.sqrt(n);
      const a1 = poly([0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], rsn) - m[1] / ssumm2;
      let i1, fac;
      if (n > 5) { i1 = 3; const a2 = -m[2] / ssumm2 + poly([0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], rsn);
        fac = Math.sqrt((summ2 - 2 * m[1] * m[1] - 2 * m[2] * m[2]) / (1 - 2 * a1 * a1 - 2 * a2 * a2)); a[2] = a2; }
      else { i1 = 2; fac = Math.sqrt((summ2 - 2 * m[1] * m[1]) / (1 - 2 * a1 * a1)); }
      a[1] = a1; for (let i = i1; i <= nn2; i++) a[i] = -m[i] / fac;
    }
    // W = squared correlation between the ordered values and the full antisymmetric coefficient vector
    const coef = x.map((_, i) => { const j = n - 1 - i; return i === j ? 0 : (i < j ? -a[i + 1] : a[j + 1]); });
    const mc = mean(coef), mx = mean(x); let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < n; i++) { const p = coef[i] - mc, q = x[i] - mx; sab += p * q; saa += p * p; sbb += q * q; }
    const W = Math.min(1, sab * sab / (saa * sbb)), w1 = 1 - W;
    let p;
    if (n === 3) p = Math.max(0, 1.90985931710274 * (Math.asin(Math.sqrt(W)) - 1.04719755119660));
    else {
      let y = Math.log(w1), mu, sd;
      if (n <= 11) { const gamma = poly([-2.273, 0.459], n); if (y >= gamma) return { test: "Shapiro-Wilk normality test", W, p: 1e-99, n };
        y = -Math.log(gamma - y); mu = poly([0.544, -0.39978, 0.025054, -6.714e-4], n); sd = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n)); }
      else { const ln = Math.log(n); mu = poly([-1.5861, -0.31082, -0.083751, 0.0038915], ln); sd = Math.exp(poly([-0.4803, -0.082676, 0.0030302], ln)); }
      p = pnorm(-(y - mu) / sd);
    }
    return { test: "Shapiro-Wilk normality test", W, p, n };
  }

  // ---------- repeated measures: one-way RM ANOVA (+ sphericity), Friedman, pairwise paired tests ----------
  function det(A) { const n = A.length, M = A.map(r => r.slice()); let d = 1;
    for (let c = 0; c < n; c++) { let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (M[piv][c] === 0) return 0; if (piv !== c) { [M[c], M[piv]] = [M[piv], M[c]]; d = -d; } d *= M[c][c];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; } }
    return d; }
  function rmAnova(rows) { // rows: subjects; each row = values under the k conditions (complete)
    const n = rows.length, k = rows[0].length;
    if (k < 2) throw new Error("need at least 2 conditions"); if (n < 2) throw new Error("need at least 2 subjects with every value");
    const all = rows.flat(), g = mean(all), cm = rows[0].map((_, j) => mean(rows.map(r => r[j]))), rm = rows.map(r => mean(r));
    const sst = sum(all.map(v => (v - g) ** 2)), ssSubj = k * sum(rm.map(v => (v - g) ** 2)), ssTr = n * sum(cm.map(v => (v - g) ** 2));
    const ssErr = Math.max(0, sst - ssSubj - ssTr), df1 = k - 1, df2 = (n - 1) * (k - 1), F = (ssTr / df1) / (ssErr / df2), p = fUpper(F, df1, df2);
    const out = { test: "Repeated measures one-way ANOVA", n, k, ssTreat: ssTr, ssSubjects: ssSubj, ssError: ssErr, sst, df1, df2, msTreat: ssTr / df1, msError: ssErr / df2, F, p,
      pctTreat: 100 * ssTr / sst, pctSubjects: 100 * ssSubj / sst, condMeans: cm };
    if (k >= 3 && n > k - 1) { // sphericity: covariance of conditions projected on orthonormal (Helmert) contrasts
      const S = cm.map((_, i) => cm.map((_, j) => sum(rows.map(r => (r[i] - cm[i]) * (r[j] - cm[j]))) / (n - 1)));
      const C = []; for (let j = 1; j < k; j++) { const s = Math.sqrt(j * (j + 1)); C.push(cm.map((_, i) => (i < j ? 1 / s : i === j ? -j / s : 0))); }
      const M = C.map(ci => C.map(cj => { let t = 0; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) t += ci[a] * S[a][b] * cj[b]; return t; }));
      const pp = k - 1, tr = M.reduce((s, r, i) => s + r[i], 0), tr2 = sum(M.map((r, i) => sum(r.map((v, j) => v * M[j][i]))));
      const gg = tr * tr / (pp * tr2), rdf = n - 1, hf = ((rdf + 1) * pp * gg - 2) / (pp * (rdf - pp * gg));
      out.epsilonGG = gg; out.epsilonHF = hf;
      out.pGG = fUpper(F, gg * df1, gg * df2); const hfc = Math.min(1, hf); out.pHF = fUpper(F, hfc * df1, hfc * df2);
      const logW = Math.log(det(M)) - pp * Math.log(tr / pp), rho = 1 - (2 * pp * pp + pp + 2) / (6 * pp * rdf);
      const w2 = (pp + 2) * (pp - 1) * (pp - 2) * (2 * pp ** 3 + 6 * pp * pp + 3 * k + 2) / (288 * (rdf * pp * rho) ** 2) /* "3 * k" (not k - 1) as in R's mauchly.test source; the term is a small second-order correction */, z = -rdf * rho * logW, f = pp * (pp + 1) / 2 - 1;
      const P1 = chisqUpper(z, f), P2 = chisqUpper(z, f + 4);
      out.mauchly = { W: Math.exp(logW), p: P1 + w2 * (P2 - P1) };
    }
    return out;
  }
  function friedman(rows) { // = R friedman.test(matrix)
    const n = rows.length, k = rows[0].length, R = new Array(k).fill(0); let tieSum = 0;
    for (const row of rows) { const { r, ties } = rank(row); r.forEach((v, j) => (R[j] += v)); tieSum += ties.reduce((s, t) => s + t ** 3 - t, 0); }
    const Q = 12 * sum(R.map(v => (v - n * (k + 1) / 2) ** 2)) / (n * k * (k + 1) - tieSum / (k - 1));
    return { test: "Friedman test", Q, df: k - 1, p: chisqUpper(Q, k - 1), rankSums: R };
  }
  function pairwisePaired(rows, kind = "t") { // = R pairwise.t.test(paired = TRUE) / pairwise.wilcox.test(paired = TRUE), Holm
    const k = rows[0].length, col = j => rows.map(r => r[j]), out = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const r = kind === "t" ? tTestPaired(col(j), col(i)) : wilcoxonSigned(col(j), col(i));
      out.push({ i, j, diff: mean(col(j).map((v, s) => v - col(i)[s])), pRaw: r.p, exact: r.exact }); }
    const adj = pAdjustHolm(out.map(c => c.pRaw)); out.forEach((c, m) => (c.p = adj[m]));
    return { method: "Holm", pairs: out };
  }

  // Standard curve: the X at which the fitted 4PL curve reaches response y (inverse of model4pl)
  function interpolate4pl(fit, y) {
    const { bottom: b, top: t, logEC50: l, hill: h } = fit, lo = Math.min(b, t), hi = Math.max(b, t);
    if (!(y > lo && y < hi)) return { x: NaN, reason: y >= hi ? "above the top plateau" : "below the bottom plateau" };
    return { x: l - Math.log10((t - b) / (y - b) - 1) / h };
  }
  // ---------- two-way ANOVA with one repeated factor (split-plot: groups between subjects, time within) ----------
  // groups[s] = group label of subject s; Y[s] = that subject's values at the k time points (complete).
  // Between stratum: subject means on group. Within stratum: Type III by least squares with sum-to-zero coding
  // (equals R's aov(y ~ group * time + Error(subject / time)) when group sizes are equal).
  function mixedAnova(groups, Y) {
    const S = Y.length, k = Y[0].length, lv = [...new Set(groups)], a = lv.length, gi = groups.map(g => lv.indexOf(g));
    if (a < 2) throw new Error("need at least 2 groups"); if (k < 2) throw new Error("need at least 2 time points");
    const nG = lv.map((_, i) => gi.filter(x => x === i).length); if (nG.some(n => n < 2)) throw new Error("each group needs at least 2 subjects");
    const all = Y.flat(), gm = mean(all), sm = Y.map(r => mean(r)), sst = sum(all.map(v => (v - gm) ** 2));
    // between subjects
    const gMean = lv.map((_, i) => mean(sm.filter((_, s) => gi[s] === i)));
    const ssA = k * sum(sm.map((m, s) => (gMean[gi[s]] - gm) ** 2)), ssSubj = k * sum(sm.map((m, s) => (m - gMean[gi[s]]) ** 2));
    const dfA = a - 1, dfSubj = S - a, msSubj = ssSubj / dfSubj;
    // within subjects: subject-centred values regressed on time and group x time (sum coding, centred within subject)
    const code = (l, n, j) => (l === j ? 1 : l === n - 1 ? -1 : 0), yc = [], rows = [];
    Y.forEach((r, s) => r.forEach((v, t) => { yc.push(v - sm[s]);
      const tc = Array.from({ length: k - 1 }, (_, j) => code(t, k, j) - (j === k - 1 ? 0 : 0)), tcm = Array.from({ length: k - 1 }, (_, j) => mean(Array.from({ length: k }, (_, u) => code(u, k, j))));
      const tcc = tc.map((x, j) => x - tcm[j]), row = [...tcc];
      for (let i = 0; i < a - 1; i++) for (let j = 0; j < k - 1; j++) row.push(code(gi[s], a, i) * tcc[j]);
      rows.push(row); }));
    const cols = rows[0].map((_, i) => i), cT = cols.slice(0, k - 1), cAT = cols.slice(k - 1);
    const rssFull = rssOf(rows, yc, cols), ssT = rssOf(rows, yc, cAT) - rssFull, ssAT = rssOf(rows, yc, cT) - rssFull;
    const dfT = k - 1, dfAT = (a - 1) * (k - 1), dfErr = (S - a) * (k - 1), msErr = rssFull / dfErr;
    const F = (ss, df, ms) => ss / df / ms, out = {
      test: "Two-way ANOVA, repeated measures on one factor", groupLevels: lv, nPerGroup: nG, k, subjects: S, sst, balanced: nG.every(n => n === nG[0]),
      terms: [
        { name: "interaction", ss: ssAT, df: dfAT, ms: ssAT / dfAT, F: F(ssAT, dfAT, msErr), stratum: "within" },
        { name: "time", ss: ssT, df: dfT, ms: ssT / dfT, F: F(ssT, dfT, msErr), stratum: "within" },
        { name: "group", ss: ssA, df: dfA, ms: ssA / dfA, F: F(ssA, dfA, msSubj), stratum: "between" },
        { name: "subjects", ss: ssSubj, df: dfSubj, ms: msSubj, stratum: "between" }],
      residual: { ss: rssFull, df: dfErr, ms: msErr } };
    out.terms.forEach(t => { if (t.F !== undefined) t.p = t.stratum === "between" ? fUpper(t.F, t.df, dfSubj) : fUpper(t.F, t.df, dfErr); t.pctTotal = 100 * t.ss / sst; });
    if (k >= 3) { // Greenhouse-Geisser from the pooled within-group covariance of the time points (as R's anova.mlm)
      const resid = Y.map((r, s) => r.map((v, t) => v - mean(Y.filter((_, u) => gi[u] === gi[s]).map(q => q[t]))));
      const Sg = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => sum(resid.map(r => r[i] * r[j])) / dfSubj));
      const C = []; for (let j = 1; j < k; j++) { const q = Math.sqrt(j * (j + 1)); C.push(Array.from({ length: k }, (_, i) => (i < j ? 1 / q : i === j ? -j / q : 0))); }
      const M = C.map(ci => C.map(cj => { let t = 0; for (let x = 0; x < k; x++) for (let y = 0; y < k; y++) t += ci[x] * Sg[x][y] * cj[y]; return t; }));
      const pp = k - 1, tr = M.reduce((s, r, i) => s + r[i], 0), tr2 = sum(M.map((r, i) => sum(r.map((v, j) => v * M[j][i]))));
      const gg = tr * tr / (pp * tr2), hf = ((dfSubj + 1) * pp * gg - 2) / (pp * (dfSubj - pp * gg));
      out.epsilonGG = gg; out.epsilonHF = hf;
      out.terms.filter(t => t.stratum === "within").forEach(t => { t.pGG = fUpper(t.F, gg * t.df, gg * dfErr); const h = Math.min(1, hf); t.pHF = fUpper(t.F, h * t.df, h * dfErr); });
    }
    // means per group and time
    out.cell = lv.map((_, i) => Array.from({ length: k }, (_, t) => { const v = Y.filter((_, s) => gi[s] === i).map(r => r[t]), n = v.length, sd = Math.sqrt(variance(v));
      return { n, mean: mean(v), sd, sem: sd / Math.sqrt(n), values: v }; }));
    return out;
  }
  // Follow-up: groups compared at each time point (t-test using the spread of all groups at that time, Sidak over all
  // comparisons) - or time points compared within each group (paired t-tests, Holm).
  function mixedCompare(groups, Y, how = "groupsAtTime") {
    const lv = [...new Set(groups)], k = Y[0].length, out = [];
    if (how === "groupsAtTime") {
      for (let t = 0; t < k; t++) {
        const g = lv.map(l => Y.filter((_, s) => groups[s] === l).map(r => r[t])), N = g.flat().length, df = N - lv.length;
        const ms = sum(g.map(v => { const m = mean(v); return sum(v.map(x => (x - m) ** 2)); })) / df;
        for (let i = 0; i < lv.length; i++) for (let j = i + 1; j < lv.length; j++) {
          const diff = mean(g[j]) - mean(g[i]), se = Math.sqrt(ms * (1 / g[i].length + 1 / g[j].length)), tt = diff / se;
          out.push({ at: t, a: lv[i], b: lv[j], diff, se, t: tt, df, pRaw: tTwoSided(tt, df) }); } }
      const m = out.length; out.forEach(c => { c.p = Math.min(1, 1 - Math.pow(1 - c.pRaw, m)); if (c.pRaw < 1e-12) c.p = Math.min(1, m * c.pRaw);
        const tq = tQuantile(1 - (1 - Math.pow(0.95, 1 / m)) / 2, c.df); c.ci95 = [c.diff - tq * c.se, c.diff + tq * c.se]; });
      return { method: "Sidak", how, comparisons: out };
    }
    lv.forEach(l => { const R = Y.filter((_, s) => groups[s] === l), pw = pairwisePaired(R, "t");
      pw.pairs.forEach(c => out.push({ group: l, i: c.i, j: c.j, diff: c.diff, pRaw: c.pRaw, p: c.p })); });
    return { method: "Holm (within each group)", how, comparisons: out };
  }

  return { compare4pl, lmFit, mixedAnova, mixedCompare, interpolate4pl, shapiroWilk, rmAnova, friedman, pairwisePaired, twoWayAnova, twoWayCompare, ptNoncentralUpper, pfNoncentralUpper, fQuantileUpper, powerT, sampleSizeT, detectableT, powerProp, sampleSizeProp, powerAnova, sampleSizeAnova,
    pAdjustBH, pAdjustHolm, logGamma, ibeta, ibetaUpper, tTwoSided, tCdf, tQuantile, fUpper, pnorm, qnorm, ptukey, qtukey, mean, variance, describe,
    tTestStudent, tTestWelch, tTestPaired, anovaOneWay, tukeyHSD, model4pl, fit4pl,
    rank, chisqUpper, mannWhitney, wilcoxonSigned, kruskalWallis, normalityDP, dunn, quantile6,
    linReg, pearson, spearman, chiSquare, fisher2x2, kaplanMeier, logRank, coxph };
})();
if (typeof module !== "undefined") module.exports = Stats;
