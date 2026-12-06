suppressMessages({library(jsonlite); library(survival)}); set.seed(20261208)
pick <- function(v) v[sample.int(length(v), 1)]
num <- function(v) ifelse(is.na(v), NA, v)
# ---- survival: KM median + 95% CI (log), number at risk, Cox HR (Efron) ----
surv <- list()
for (i in 1:60) {
  k <- pick(2:4); ns <- sample(5:25, k, replace = TRUE); g <- rep(sprintf("G%d", 1:k), ns)
  rate <- exp(rnorm(k, 0, 0.6))[as.integer(sub("G", "", g))]
  t <- rexp(length(g), rate) * 20; cens <- runif(length(g), 0, 60)
  if (i %% 2 == 0) t <- ceiling(t) # ties
  time <- pmin(t, cens); if (i %% 2 == 0) time <- ceiling(time); time <- signif(time, 8)
  ev <- as.integer(t <= cens)
  if (any(tapply(ev, g, sum) == 0)) next
  lv <- unique(g); gf <- factor(g, levels = lv)
  fit <- survfit(Surv(time, ev) ~ gf); tab <- summary(fit)$table
  ticks <- pretty(c(0, max(time)))
  ar <- lapply(lv, function(l) { s <- summary(survfit(Surv(time[g == l], ev[g == l]) ~ 1), times = ticks, extend = TRUE); s$n.risk })
  cx <- coxph(Surv(time, ev) ~ gf, ties = "efron"); sm <- summary(cx)
  surv[[length(surv) + 1]] <- list(time = time, event = ev, group = g, levels = lv,
    median = num(tab[, "median"]), lcl = num(tab[, "0.95LCL"]), ucl = num(tab[, "0.95UCL"]),
    ticks = ticks, atRisk = ar,
    coef = unname(coef(cx)), se = unname(sqrt(diag(vcov(cx)))), hr = unname(sm$conf.int[, 1]), lower = unname(sm$conf.int[, 3]), upper = unname(sm$conf.int[, 4]),
    p = unname(sm$coefficients[, 5]), lr = unname(sm$logtest[1]), lrdf = unname(sm$logtest[2]), lrp = unname(sm$logtest[3]), loglik = cx$loglik)
}
# ---- two 4PL curves: extra sum-of-squares F test ----
f4 <- function(x, b, t, l, h) b + (t - b) / (1 + 10^((l - x) * h))
ctl0 <- nls.control(maxiter = 1000, tol = 1e-10, minFactor = 1e-12); ctl1 <- nls.control(maxiter = 1000, tol = 1e-8, minFactor = 1e-12)
errs <- character(0)
relist2 <- function(v, start) { out <- list(); i <- 0; for (nm in names(start)) { k <- length(start[[nm]]); out[[nm]] <- unname(v[(i + 1):(i + k)]); i <- i + k }; out }
fitn <- function(f, start, data) tryCatch(nls(f, data = data, start = start, control = ctl0), error = function(e)
  tryCatch(nls(f, data = data, start = start, control = ctl1), error = function(e) tryCatch(nls(f, data = data, start = start, control = nls.control(maxiter = 1000)), error = function(e) {
    # last resort: port (bounded-free) then polish with Gauss-Newton from its answer
    p <- nls(f, data = data, start = start, algorithm = "port", control = list(maxiter = 1000, eval.max = 2000, rel.tol = 1e-12))
    tryCatch(nls(f, data = data, start = relist2(coef(p), start), control = ctl1), error = function(e) p) })))
curves <- list()
for (i in 1:60) {
  x <- seq(-10, -4, length.out = pick(8:12)); reps <- pick(2:3); X1 <- rep(x, each = reps)
  b <- runif(1, -5, 10); t <- runif(1, 80, 120); l <- runif(1, -7.8, -6.7); h <- pick(c(-1, 1)) * runif(1, 0.8, 1.6)
  dl <- pick(c(0, 0.15, 0.5)); sdv <- runif(1, 1.5, 7)
  Y1 <- signif(f4(X1, b, t, l, h) + rnorm(length(X1), 0, sdv), 6)
  Y2 <- signif(f4(X1, b + rnorm(1, 0, 2), t + rnorm(1, 0, 3), l + dl, h * runif(1, 0.85, 1.15)) + rnorm(length(X1), 0, sdv), 6)
  r <- tryCatch({
    D1 <- data.frame(x = X1, y = Y1); D2 <- data.frame(x = X1, y = Y2)
    s1 <- fitn(y ~ B + (T - B) / (1 + 10^((L - x) * H)), list(B = b, T = t, L = l, H = h), D1)
    s2 <- fitn(y ~ B + (T - B) / (1 + 10^((L - x) * H)), list(B = b, T = t, L = l + dl, H = h), D2)
    DD <- data.frame(x = c(X1, X1), y = c(Y1, Y2), k = rep(1:2, each = length(X1))); c1 <- coef(s1); c2 <- coef(s2)
    sh <- fitn(y ~ B[k] + (T[k] - B[k]) / (1 + 10^((L - x) * H[k])), list(B = c(c1[["B"]], c2[["B"]]), T = c(c1[["T"]], c2[["T"]]), L = (c1[["L"]] + c2[["L"]]) / 2, H = c(c1[["H"]], c2[["H"]])), DD)
    one <- fitn(y ~ B + (T - B) / (1 + 10^((L - x) * H)), as.list(c1), DD)
    ssSep <- deviance(s1) + deviance(s2); dfSep <- 2 * length(X1) - 8
    Fe <- (deviance(sh) - ssSep) / (ssSep / dfSep); Fa <- ((deviance(one) - ssSep) / 4) / (ssSep / dfSep)
    list(x1 = X1, y1 = Y1, x2 = X1, y2 = Y2, ss1 = deviance(s1), ss2 = deviance(s2), l1 = c1[["L"]], l2 = c2[["L"]],
      ssShared = deviance(sh), lShared = coef(sh)[["L"]], ssOne = deviance(one), dfSep = dfSep,
      Fe = Fe, pe = pf(Fe, 1, dfSep, lower.tail = FALSE), Fa = Fa, pa = pf(Fa, 4, dfSep, lower.tail = FALSE))
  }, error = function(e) { errs <<- c(errs, conditionMessage(e)); NULL })
  if (!is.null(r)) curves[[length(curves) + 1]] <- r
}
writeLines(toJSON(list(r_version = R.version.string, survival = as.character(packageVersion("survival")), surv = surv, curves = curves, errs = head(errs, 20)), digits = NA, auto_unbox = TRUE, na = "null"), "./cases8.json")
cat("surv", length(surv), "curves", length(curves), "\n")
