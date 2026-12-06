"""Reference values for the figrigor statistics engine (stats.js).
Generates deterministic test datasets, computes expected results with scipy AND (if present) base R,
writes cases.json in the current folder. Run it with Python (numpy, scipy) and, if present, R. No external data."""
import json, subprocess, shutil, os, sys
import numpy as np
from scipy import stats, optimize

rng = np.random.default_rng(20261204)
cases = {"meta": {}, "dist": [], "describe": [], "student": [], "welch": [], "paired": [], "anova": [], "fit4pl": [], "pnorm": [], "ptukey": [], "tukey": [], "mw": [], "sr": [], "kw": [], "normal": []}

# distribution spot checks, including extreme tails
for t, df in [(0.1, 1), (1.5, 2), (2.0, 5), (2.776, 4), (10, 3), (40, 30), (60, 100), (0.5, 1000.5), (8, 7.3)]:
    cases["dist"].append({"kind": "t2", "t": t, "df": df, "p": float(2 * stats.t.sf(t, df))})
for f, d1, d2 in [(0.5, 2, 10), (3.1, 3, 20), (25, 4, 40), (300, 5, 100), (1.0, 1, 1)]:
    cases["dist"].append({"kind": "F", "f": f, "d1": d1, "d2": d2, "p": float(stats.f.sf(f, d1, d2))})
for p, df in [(0.975, 2), (0.975, 10), (0.975, 3.7), (0.995, 1), (0.6, 50)]:
    cases["dist"].append({"kind": "tq", "pr": p, "df": df, "q": float(stats.t.ppf(p, df))})

def sample(n, scale, loc):
    return (loc + scale * rng.standard_normal(n)).round(6).tolist()

for i in range(20):
    n = int(rng.integers(3, 50)); loc = [0, 5, 1e3, 1e6, -20][i % 5]; scale = [1, 0.01, 50, 0.5, 3][i % 5]
    a = np.array(sample(n, scale, loc))
    s = stats.describe(a); tq = stats.t.ppf(0.975, n - 1); sem = stats.sem(a)
    cases["describe"].append({"a": a.tolist(), "mean": float(a.mean()), "sd": float(a.std(ddof=1)), "sem": float(sem),
        "median": float(np.median(a)), "ci95": [float(a.mean() - tq * sem), float(a.mean() + tq * sem)]})

for kind in ["student", "welch", "paired"]:
    for i in range(30):
        na = int(rng.integers(3, 30)); nb = na if kind == "paired" else int(rng.integers(3, 30))
        eff = [0, 0.3, 1, 3][i % 4]; sa, sb = (1, [1, 3, 0.2][i % 3])
        a = np.array(sample(na, sa, 10)); b = np.array(sample(nb, sb, 10 - eff))
        if kind == "paired":
            b = (a + rng.normal(-eff, 0.7, na)).round(6)
            r = stats.ttest_rel(a, b); df = na - 1; d = float((a - b).mean())
            ci = r.confidence_interval(0.95)
        else:
            r = stats.ttest_ind(a, b, equal_var=(kind == "student")); d = float(a.mean() - b.mean())
            df = float(r.df); ci = r.confidence_interval(0.95)
        cases[kind].append({"a": a.tolist(), "b": b.tolist(), "t": float(r.statistic), "p": float(r.pvalue),
                            "df": float(df), "diff": d, "ci95": [float(ci.low), float(ci.high)]})

for i in range(20):
    k = int(rng.integers(3, 7)); groups = [sample(int(rng.integers(3, 15)), 1 + j % 2, 10 + [0, 0.5, 2][i % 3] * j) for j in range(k)]
    r = stats.f_oneway(*groups)
    cases["anova"].append({"groups": groups, "F": float(r.statistic), "p": float(r.pvalue)})

def m4(x, b, t, l, h): return b + (t - b) / (1 + 10 ** ((l - x) * h))
for i in range(20):
    truth = [float(rng.uniform(-5, 10)), float(rng.uniform(60, 120)), float(rng.uniform(-8, -5)), float(rng.choice([-1, 1]) * rng.uniform(0.6, 2.5))]
    xs = np.repeat(np.linspace(truth[2] - 2.5, truth[2] + 2.5, int(rng.integers(6, 12))), int(rng.integers(1, 4)))
    y = (m4(xs, *truth) + rng.normal(0, [1, 3, 6][i % 3], xs.size)).round(6)
    p, cov = optimize.curve_fit(m4, xs, y, p0=truth, method="lm", xtol=1e-15, ftol=1e-15, maxfev=100000)
    se = np.sqrt(np.diag(cov)); df = xs.size - 4; tq = stats.t.ppf(0.975, df)
    ssr = float(((y - m4(xs, *p)) ** 2).sum())
    cases["fit4pl"].append({"x": xs.round(10).tolist(), "y": y.tolist(), "params": p.tolist(), "se": se.tolist(),
                            "ssr": ssr, "df": df, "ci95": [[float(p[j] - tq * se[j]), float(p[j] + tq * se[j])] for j in range(4)]})


for x in [-38, -12, -5, -1.5, 0, 0.3, 2.5, 8, 20]:
    cases["pnorm"].append({"x": x, "p": float(stats.norm.cdf(x))})
for q, k, df in [(0.5, 3, 10), (3.5, 3, 12), (4.2, 5, 20), (2.0, 2, 5), (6.0, 6, 30), (3.0, 4, 200), (5.5, 10, 50), (8.0, 3, 6), (3.3, 3, 1000), (4.0, 4, 30000)]:
    cases["ptukey"].append({"q": q, "k": k, "df": df, "p_scipy": float(stats.studentized_range.cdf(q, k, df))})
for i in range(15):
    k = int(rng.integers(3, 7)); groups = [sample(int(rng.integers(3, 12)), 1.5, 10 + [0, 0.8, 2][i % 3] * j) for j in range(k)]
    r = stats.tukey_hsd(*groups); ci = r.confidence_interval(0.95)
    pairs = []
    for a in range(k):
        for b in range(a + 1, k):
            pairs.append({"i": a, "j": b, "diff": float(np.mean(groups[b]) - np.mean(groups[a])), "p": float(r.pvalue[b, a]),
                          "lwr": float(ci.low[b, a]), "upr": float(ci.high[b, a])})
    cases["tukey"].append({"groups": groups, "pairs": pairs})


for i in range(30):  # Mann-Whitney: mixes of small/large n, with and without ties
    na, nb = [(5, 6), (8, 8), (12, 7), (3, 4), (55, 60), (20, 25)][i % 6]
    dec = 6 if i % 2 == 0 else 1  # rounding to 1 decimal creates ties
    a = (10 + 2 * rng.standard_normal(na)).round(dec).tolist(); b = (10 + [0, 1, 2.5][i % 3] + 2 * rng.standard_normal(nb)).round(dec).tolist()
    cases["mw"].append({"a": a, "b": b})
for i in range(30):  # signed rank: paired, some ties / zeros
    n = [6, 10, 15, 25, 60][i % 5]; dec = 6 if i % 2 == 0 else 1
    a = (10 + 2 * rng.standard_normal(n)).round(dec); b = (a + rng.normal([0, 0.5, 1.5][i % 3], 1, n)).round(dec)
    if i % 7 == 3: b[0] = a[0]  # force a zero difference
    cases["sr"].append({"a": a.tolist(), "b": b.tolist()})
for i in range(20):
    k = int(rng.integers(3, 6)); dec = 6 if i % 2 == 0 else 1
    groups = [(10 + [0, 1][i % 2] * j + 2 * rng.standard_normal(int(rng.integers(4, 15)))).round(dec).tolist() for j in range(k)]
    r = stats.kruskal(*groups)
    cases["kw"].append({"groups": groups, "H": float(r.statistic), "p": float(r.pvalue)})
for i in range(20):
    n = [8, 12, 20, 50, 200][i % 5]; kind = i % 4
    a = [rng.standard_normal(n), rng.exponential(1, n), rng.uniform(0, 1, n), rng.standard_t(3, n)][kind].round(6)
    r = stats.normaltest(a)
    cases["normal"].append({"a": a.tolist(), "K2": float(r.statistic), "p": float(r.pvalue)})


# ---- real published datasets shipped with R (Student 1908 'sleep', PlantGrowth, InsectSprays, chickwts, ToothGrowth)
REAL_R = r'''
library(jsonlite)
g <- function(v, f) unname(lapply(split(v, f), as.numeric))
d <- list(
  sleep = list(a = sleep$extra[sleep$group == 1], b = sleep$extra[sleep$group == 2]),
  PlantGrowth = g(PlantGrowth$weight, PlantGrowth$group),
  InsectSprays = g(InsectSprays$count, InsectSprays$spray),
  chickwts = g(chickwts$weight, chickwts$feed),
  ToothGrowth = list(a = ToothGrowth$len[ToothGrowth$supp == "OJ"], b = ToothGrowth$len[ToothGrowth$supp == "VC"]))
res <- list(
  sleep_t = { r <- t.test(d$sleep$b, d$sleep$a, paired = TRUE); c(r$statistic, r$p.value) },
  sleep_w = { r <- suppressWarnings(wilcox.test(d$sleep$b, d$sleep$a, paired = TRUE)); c(r$statistic, r$p.value) },
  tooth_welch = { r <- t.test(d$ToothGrowth$a, d$ToothGrowth$b); c(r$statistic, r$p.value, r$parameter) },
  tooth_mw = { r <- suppressWarnings(wilcox.test(d$ToothGrowth$a, d$ToothGrowth$b)); c(r$statistic, r$p.value) })
for (nm in c("PlantGrowth", "InsectSprays", "chickwts")) {
  gr <- d[[nm]]; y <- unlist(gr); f <- factor(rep(seq_along(gr), sapply(gr, length)))
  s <- summary(aov(y ~ f))[[1]]; k <- kruskal.test(y, f); t <- TukeyHSD(aov(y ~ f))$f
  res[[nm]] <- list(F = s$`F value`[1], pF = s$`Pr(>F)`[1], H = unname(k$statistic), pH = k$p.value, tukey_p = unname(t[, 4]))
}
q <- lapply(list(c(3.1, 1.2, 5.5, 2.2, 9.9), d$sleep$a, d$chickwts[[1]], c(1, 2, 3, 4)), function(v) unname(quantile(v, c(.25, .5, .75), type = 6)))
cat(toJSON(list(data = d, res = res, q6 = q, qin = list(c(3.1, 1.2, 5.5, 2.2, 9.9), d$sleep$a, d$chickwts[[1]], c(1, 2, 3, 4))), digits = NA, auto_unbox = TRUE))
'''
Rb = shutil.which("Rscript")
if Rb:
    open("/tmp/real.R", "w").write(REAL_R)
    out = subprocess.run([Rb, "/tmp/real.R"], capture_output=True, text=True)
    try: cases["real"] = json.loads(out.stdout)
    except Exception: cases["meta"]["real_err"] = (out.stderr + out.stdout)[-2000:]
# ---- Dunn's test reference: scikit-posthocs (installed only for this run)
try:
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "scikit-posthocs"], check=True)
    import scikit_posthocs as sp
    cases["meta"]["scikit_posthocs"] = sp.__version__ if hasattr(sp, "__version__") else "installed"
    def dunn_ref(groups):
        m = sp.posthoc_dunn(groups, p_adjust="bonferroni").values
        return [[float(m[j][i]) for j in range(i + 1, len(groups))] for i in range(len(groups))]
    cases["dunn"] = [{"groups": c_["groups"], "p": dunn_ref(c_["groups"])} for c_ in cases["kw"]]
    if "real" in cases:
        cases["dunn_real"] = {nm: dunn_ref(cases["real"]["data"][nm]) for nm in ["PlantGrowth", "InsectSprays", "chickwts"]}
except Exception as e:
    cases["meta"]["dunn_err"] = repr(e)

# second reference: base R, if this image has it
R = shutil.which("Rscript")
cases["meta"]["R"] = R or "absent"
if R:
    json.dump(cases, open("/tmp/c.json", "w"))
    rcode = r'''
suppressMessages(ok <- require(jsonlite, quietly=TRUE))
if (!ok) { cat("NOJSONLITE"); quit() }
c <- fromJSON("/tmp/c.json", simplifyVector=FALSE)
u <- function(x) unlist(x)
out <- list(
 student = lapply(c$student, function(d) { r <- t.test(u(d$a), u(d$b), var.equal=TRUE); c(r$statistic, r$p.value) }),
 welch   = lapply(c$welch,   function(d) { r <- t.test(u(d$a), u(d$b)); c(r$statistic, r$p.value, r$parameter) }),
 paired  = lapply(c$paired,  function(d) { r <- t.test(u(d$a), u(d$b), paired=TRUE); c(r$statistic, r$p.value) }),
 anova   = lapply(c$anova,   function(d) { g <- d$groups; y <- unlist(g); f <- factor(rep(seq_along(g), sapply(g, length)))
                     s <- summary(aov(y ~ f))[[1]]; c(s$`F value`[1], s$`Pr(>F)`[1]) }),
 ptukey  = lapply(c$ptukey, function(d) c(ptukey(d$q, d$k, d$df), qtukey(0.95, d$k, d$df))),
 pnorm   = lapply(c$pnorm, function(d) pnorm(d$x)),
 tukey   = lapply(c$tukey, function(d) { g <- d$groups; y <- unlist(g); f <- factor(rep(seq_along(g), sapply(g, length)))
                     t <- TukeyHSD(aov(y ~ f))$f; unname(as.list(as.data.frame(t))) }),
 rversion = R.version.string,
 wsrc = paste(deparse(stats:::wilcox.test.default), collapse="
"),
 wsrc2 = paste(unlist(lapply(c(".wilcox_test_one_stat_exact", ".wilcox_test_one_pval_exact", ".wilcox_test_two_stat_exact",
   ".wilcox_test_two_pval_exact", ".wilcox_test_one_stat_asymp", ".wilcox_test_one_pval_asymp", ".wilcox_test_two_stat_asymp",
   ".wilcox_test_two_pval_asymp"), function(f) c(paste("####", f), deparse(get(f, envir=asNamespace("stats")))))), collapse="
"),
 wsrc3 = paste(unlist(lapply(ls(asNamespace("stats"), all.names=TRUE, pattern="wilcox|signrank|cwilcox|csignrank"), function(f) {
   g <- get(f, envir=asNamespace("stats")); if (is.function(g)) c(paste("####", f), deparse(g)) else NULL })), collapse="
"),
 mw_approx = lapply(c$mw, function(d) { r <- suppressWarnings(wilcox.test(u(d$a), u(d$b), exact=FALSE)); c(r$statistic, r$p.value) }),
 sr_approx = lapply(c$sr, function(d) { r <- suppressWarnings(wilcox.test(u(d$a), u(d$b), paired=TRUE, exact=FALSE)); c(r$statistic, r$p.value) }),
 mw = lapply(c$mw, function(d) { r <- suppressWarnings(wilcox.test(u(d$a), u(d$b))); c(r$statistic, r$p.value) }),
 sr = lapply(c$sr, function(d) { r <- suppressWarnings(wilcox.test(u(d$a), u(d$b), paired=TRUE)); c(r$statistic, r$p.value) }),
 kw = lapply(c$kw, function(d) { g <- d$groups; y <- unlist(g); f <- factor(rep(seq_along(g), sapply(g, length))); r <- kruskal.test(y, f); c(r$statistic, r$p.value) }),
 fit4pl  = lapply(c$fit4pl,  function(d) { x <- u(d$x); y <- u(d$y); p <- u(d$params)
                     m <- try(nls(y ~ b + (t-b)/(1+10^((l-x)*h)), start=list(b=p[1]*1.03+0.1,t=p[2]*0.97,l=p[3]+0.05,h=p[4]*1.05),
                                  control=nls.control(tol=1e-7, maxiter=200, scaleOffset=1)), silent=TRUE)
                     if (inherits(m, "try-error")) return(as.character(m))
                     s <- summary(m)$coefficients; c(s[,1], s[,2]) }))
cat(toJSON(out, digits=NA, auto_unbox=TRUE))
'''
    open("/tmp/r.R", "w").write(rcode)
    res = subprocess.run([R, "/tmp/r.R"], capture_output=True, text=True)
    cases["meta"]["R_stderr"] = res.stderr[-2000:]
    try: cases["R"] = json.loads(res.stdout)
    except Exception: cases["meta"]["R_stdout"] = res.stdout[-2000:]

os.makedirs(".", exist_ok=True)
json.dump(cases, open("./cases.json", "w"))
print({k: len(v) for k, v in cases.items() if isinstance(v, list)}, cases["meta"].get("R"), "R results" if "R" in cases else "no R")
