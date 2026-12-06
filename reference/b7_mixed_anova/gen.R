suppressMessages(library(jsonlite)); set.seed(20261207)
pick <- function(v) v[sample.int(length(v), 1)]
cases <- list()
for (i in 1:36) {
  a <- pick(2:4); k <- pick(2:6); bal <- i %% 3 != 0
  nG <- if (bal) rep(pick(c(3, 4, 6, 8)), a) else sample(3:8, a, replace = TRUE)
  g <- rep(sprintf("G%d", 1:a), nG); S <- length(g)
  subj <- rnorm(S, 0, pick(c(1, 3))); ge <- rnorm(a, 0, 1); te <- cumsum(rnorm(k, 0.5, 1)); ie <- matrix(rnorm(a * k, 0, 0.7), a, k)
  sdk <- if (i %% 4 == 0) seq(0.6, 2.5, length.out = k) else rep(1, k)
  Y <- t(sapply(1:S, function(s) { gi <- as.integer(sub("G", "", g[s])); signif(20 + subj[s] + ge[gi] + te + ie[gi, ] + rnorm(k, 0, sdk), 10) }))
  if (k == 1) next
  d <- data.frame(y = as.vector(t(Y)), s = factor(rep(1:S, each = k)), t = factor(rep(1:k, S)), g = factor(rep(g, each = k)))
  # between stratum (subjects): group F
  sm <- rowMeans(Y); bt <- anova(lm(sm ~ factor(g))); ssA <- k * bt[1, "Sum Sq"]; ssSubj <- k * bt[2, "Sum Sq"]
  # within stratum, Type III by explicit least squares with subject dummies (contr.sum codes)
  mm <- model.matrix(~ g * t, d, contrasts.arg = list(g = "contr.sum", t = "contr.sum"))
  Tc <- mm[, grepl("^t[0-9]+$", colnames(mm)), drop = FALSE]; GT <- mm[, grepl(":", colnames(mm)), drop = FALSE]
  full <- lm(d$y ~ d$s + Tc + GT); rss <- deviance(full)
  ssT <- deviance(lm(d$y ~ d$s + GT)) - rss; ssGT <- deviance(lm(d$y ~ d$s + Tc)) - rss
  dfErr <- (S - a) * (k - 1); msErr <- rss / dfErr
  res <- list(g = g, Y = Y, balanced = bal, ssA = ssA, ssSubj = ssSubj, ssT = ssT, ssGT = ssGT, rss = rss, dfErr = dfErr,
    FA = (ssA / (a - 1)) / (ssSubj / (S - a)), pA = pf((ssA / (a - 1)) / (ssSubj / (S - a)), a - 1, S - a, lower.tail = FALSE),
    FT = (ssT / (k - 1)) / msErr, pT = pf((ssT / (k - 1)) / msErr, k - 1, dfErr, lower.tail = FALSE),
    FGT = (ssGT / ((a - 1) * (k - 1))) / msErr, pGT = pf((ssGT / ((a - 1) * (k - 1))) / msErr, (a - 1) * (k - 1), dfErr, lower.tail = FALSE))
  if (bal) { # balanced: R's classic split-plot aov must agree
    sa <- summary(aov(y ~ g * t + Error(s / t), d)); w <- sa[["Error: s:t"]][[1]]; b <- sa[["Error: s"]][[1]]
    res$aov_FT <- w[grep("^t", trimws(rownames(w)))[1], "F value"]; res$aov_FGT <- w[grep("g:t", rownames(w)), "F value"]; res$aov_FA <- b[1, "F value"]
    if (k >= 3) { sp <- anova(lm(Y ~ factor(g)), X = ~1, test = "Spherical"); cn <- colnames(sp)
      res$pGG_T <- sp[1, grep("G-G", cn)]; res$pHF_T <- sp[1, grep("H-F", cn)]; res$pGG_GT <- sp[2, grep("G-G", cn)]; res$pHF_GT <- sp[2, grep("H-F", cn)] } }
  # follow-up 1: groups at each time point, spread of all groups at that time, Sidak over all
  out <- NULL; for (tt in 1:k) { f <- lm(Y[, tt] ~ factor(g)); ms <- sigma(f)^2; df <- df.residual(f); m <- tapply(Y[, tt], g, mean); n <- tapply(Y[, tt], g, length)
    for (i1 in 1:(a - 1)) for (i2 in (i1 + 1):a) { dif <- m[i2] - m[i1]; se <- sqrt(ms * (1 / n[i1] + 1 / n[i2]))
      out <- rbind(out, data.frame(t = tt - 1, a = names(m)[i1], b = names(m)[i2], diff = dif, p = 2 * pt(-abs(dif / se), df))) } }
  out$ps <- pmin(1, 1 - (1 - out$p)^nrow(out)); res$cmpGroups <- out
  # follow-up 2: time points within each group, paired t-tests, Holm within group
  res$cmpTime <- lapply(sprintf("G%d", 1:a), function(l) { R <- Y[g == l, , drop = FALSE]; p <- pairwise.t.test(as.vector(R), factor(rep(1:k, each = nrow(R))), paired = TRUE, p.adjust.method = "holm")$p.value
    unlist(lapply(1:(k - 1), function(x) sapply((x + 1):k, function(y) p[y - 1, x]))) })
  cases[[length(cases) + 1]] <- res }
writeLines(toJSON(list(r_version = R.version.string, mixed = cases), digits = NA, auto_unbox = TRUE, dataframe = "rows"), "./cases7.json")
cat("mixed", length(cases), "\n")
