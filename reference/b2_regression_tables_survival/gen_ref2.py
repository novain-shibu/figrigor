# Reference values for batch 2: regression, correlation, contingency, survival. Base R (+ survival, a recommended package) and scipy.
import json, subprocess, shutil, os
import numpy as np
from scipy import stats as ss

rng = np.random.default_rng(20261205)
C = {"meta": {}}

# regression / correlation
C["reg"] = []
for i in range(40):
    n = int(rng.integers(4, 60)); scale = [1, 1e-3, 100, 5][i % 4]
    x = (rng.uniform(0, 10, n) * scale).round(6)
    if i % 7 == 0: x = np.repeat(np.arange(1, n // 3 + 2), 3)[:n].astype(float)  # tied x values
    y = (2 + [0, 0.5, -1.3, 3][i % 4] * x / scale + rng.normal(0, [0.2, 1, 3][i % 3], n)).round([6, 1, 3][i % 3])
    lr = ss.linregress(x, y); pr = ss.pearsonr(x, y); sp = ss.spearmanr(x, y)
    C["reg"].append({"x": x.tolist(), "y": y.tolist(), "scipy": [lr.slope, lr.intercept, lr.rvalue ** 2, lr.pvalue, lr.stderr, lr.intercept_stderr,
                     float(pr.statistic), float(pr.pvalue), float(sp.statistic), float(sp.pvalue)]})
# contingency
C["tab"] = []
for i in range(40):
    R, K = (2, 2) if i < 24 else (int(rng.integers(2, 5)), int(rng.integers(2, 5)))
    tab = rng.integers(1 if i % 5 else 0, [8, 30, 200][i % 3], (R, K)).tolist()
    if i % 5 == 0: tab[0][0] = max(tab[0][0], 1); tab[1][1] = max(tab[1][1], 1)
    if any(sum(r) == 0 for r in tab) or any(sum(c) == 0 for c in zip(*tab)): tab[0][0] += 1; tab[1][1] += 1
    c0 = ss.chi2_contingency(tab, correction=False); ref = {"tab": tab, "scipy_chi": [float(c0.statistic), float(c0.pvalue)]}
    if R == 2 and K == 2: ref["scipy_fisher"] = float(ss.fisher_exact(tab).pvalue)
    C["tab"].append(ref)
# survival
C["surv"] = []
for i in range(30):
    k = [1, 2, 2, 3][i % 4]; n = int(rng.integers(6, 80))
    g = rng.integers(0, k, n); t = rng.exponential(10 * (1 + 0.6 * g)) if i % 2 else rng.exponential(10, n)
    t = np.ceil(t).astype(float) if i % 3 == 0 else t.round(3)   # ties in time on some cases
    e = (rng.uniform(0, 1, n) < 0.75).astype(int)
    if k > 1 and len(set(g.tolist())) < k: g[:k] = np.arange(k)
    C["surv"].append({"time": t.tolist(), "event": e.tolist(), "group": ["G" + str(v) for v in g.tolist()], "k": k})

R = shutil.which("Rscript"); C["meta"]["R"] = R or "absent"
json.dump(C, open("/tmp/c.json", "w"))
rcode = r'''
suppressMessages({library(jsonlite); library(survival)})
c <- fromJSON("/tmp/c.json", simplifyVector=FALSE); u <- function(x) unlist(x)
out <- list(rversion = R.version.string, survival = as.character(packageVersion("survival")),
 reg = lapply(c$reg, function(d) { x <- u(d$x); y <- u(d$y); m <- summary(lm(y ~ x)); co <- m$coefficients; ci <- confint(lm(y ~ x))
   p <- cor.test(x, y); s <- suppressWarnings(cor.test(x, y, method="spearman", exact=FALSE))
   list(slope=co[2,1], int=co[1,1], seS=co[2,2], seI=co[1,2], t=co[2,3], p=co[2,4], r2=m$r.squared, syx=m$sigma,
        sCI=unname(ci[2,]), iCI=unname(ci[1,]), r=unname(p$estimate), pr=p$p.value, rCI=if (length(x) > 3) unname(p$conf.int[1:2]) else NULL,
        rho=unname(s$estimate), prho=s$p.value) }),
 tab = lapply(c$tab, function(d) { m <- do.call(rbind, lapply(d$tab, u))
   a <- suppressWarnings(chisq.test(m, correct=FALSE)); out <- list(X2=unname(a$statistic), df=unname(a$parameter), p=a$p.value)
   if (all(dim(m) == 2)) { y <- suppressWarnings(chisq.test(m, correct=TRUE)); f <- fisher.test(m)
     out$X2y <- unname(y$statistic); out$py <- y$p.value; out$pf <- f$p.value }
   out }),
 surv = lapply(c$surv, function(d) { t <- u(d$time); e <- u(d$event); g <- u(d$group)
   f <- survfit(Surv(t, e) ~ 1); ev <- f$n.event > 0
   out <- list(t=f$time[ev], s=f$surv[ev], se=(f$std.err * f$surv)[ev], med=unname(summary(f)$table["median"]))
   if (d$k > 1) { sd <- survdiff(Surv(t, e) ~ g); out$chisq <- sd$chisq; out$p <- pchisq(sd$chisq, length(sd$n) - 1, lower.tail=FALSE)
     out$lev <- names(sd$n); out$obs <- unname(sd$obs); out$exp <- unname(sd$exp) }
   out }))
cat(toJSON(out, digits=NA, auto_unbox=TRUE, null="null"))
'''
open("/tmp/r.R", "w").write(rcode)
res = subprocess.run([R, "/tmp/r.R"], capture_output=True, text=True)
C["meta"]["R_stderr"] = res.stderr[-2000:]
try: C["R"] = json.loads(res.stdout)
except Exception: C["meta"]["R_stdout"] = res.stdout[-3000:]
os.makedirs(".", exist_ok=True)
json.dump(C, open("./cases2.json", "w"))
print("R" in C, C["meta"].get("R_stderr", "")[-500:])
