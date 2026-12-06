suppressMessages(library(jsonlite)); set.seed(20261205)
options(contrasts = c("contr.sum", "contr.poly"))
mk <- function(a, b, nfun, offset = 0, scale = 1) {
  A <- c(); B <- c(); y <- c()
  ea <- rnorm(a, 0, 2); eb <- rnorm(b, 0, 2); eab <- matrix(rnorm(a * b, 0, 1), a, b)
  for (j in 1:b) for (i in 1:a) { n <- nfun(); for (k in seq_len(n)) {
    A <- c(A, sprintf("C%d", i)); B <- c(B, sprintf("R%d", j))
    y <- c(y, signif(offset + scale * (10 + ea[i] + eb[j] + eab[i, j] + rnorm(1, 0, 1.5)), 12)) } }
  list(A = A, B = B, y = y)
}
one <- function(d) {
  A <- factor(d$A, levels = unique(d$A)); B <- factor(d$B, levels = unique(d$B))
  rep <- any(table(A, B) > 1)
  fit <- if (rep) lm(d$y ~ A * B) else lm(d$y ~ A + B)
  t3 <- drop1(fit, . ~ ., test = "F")
  terms <- lapply(rownames(t3)[-1], function(r) list(term = r, ss = t3[r, "Sum of Sq"], df = t3[r, "Df"], F = t3[r, "F value"], p = t3[r, "Pr(>F)"]))
  ms <- sigma(fit)^2; df <- df.residual(fit)
  cm <- tapply(d$y, list(A, B), mean); cn <- tapply(d$y, list(A, B), length)
  cmp <- function(within) { out <- list()
    if (within == "rows") { for (j in levels(B)) for (i1 in 1:(nlevels(A) - 1)) for (i2 in (i1 + 1):nlevels(A)) out[[length(out) + 1]] <- list(at = j, a = levels(A)[i1], b = levels(A)[i2], diff = cm[i2, j] - cm[i1, j], se = sqrt(ms * (1 / cn[i1, j] + 1 / cn[i2, j]))) }
    else { for (i in levels(A)) for (j1 in 1:(nlevels(B) - 1)) for (j2 in (j1 + 1):nlevels(B)) out[[length(out) + 1]] <- list(at = i, a = levels(B)[j1], b = levels(B)[j2], diff = cm[i, j2] - cm[i, j1], se = sqrt(ms * (1 / cn[i, j1] + 1 / cn[i, j2]))) }
    m <- length(out); tq <- qt(1 - (1 - (0.95)^(1 / m)) / 2, df)
    lapply(out, function(o) { t <- o$diff / o$se; pr <- 2 * pt(-abs(t), df); o$t <- t; o$pRaw <- pr; o$p <- min(1, 1 - (1 - pr)^m)
      o$lo <- o$diff - tq * o$se; o$hi <- o$diff + tq * o$se; o }) }
  list(A = d$A, B = d$B, y = d$y, replicated = rep, terms = terms, resid_ss = sum(resid(fit)^2), resid_df = df, ms = ms,
       rows = cmp("rows"), cols = cmp("cols"))
}
cases <- list()
designs <- list(c(2, 2), c(2, 3), c(3, 2), c(3, 4), c(4, 3), c(2, 6), c(5, 2))
for (dz in designs) {
  cases[[length(cases) + 1]] <- c(list(kind = "balanced"), one(mk(dz[1], dz[2], function() 4)))
  cases[[length(cases) + 1]] <- c(list(kind = "balanced n=2"), one(mk(dz[1], dz[2], function() 2)))
  cases[[length(cases) + 1]] <- c(list(kind = "unbalanced"), one(mk(dz[1], dz[2], function() sample(1:5, 1))))
  cases[[length(cases) + 1]] <- c(list(kind = "unreplicated"), one(mk(dz[1], dz[2], function() 1)))
}
cases[[length(cases) + 1]] <- c(list(kind = "large offset"), one(mk(3, 3, function() 3, offset = 1e6)))
cases[[length(cases) + 1]] <- c(list(kind = "tiny scale"), one(mk(3, 3, function() 3, scale = 1e-6)))
cases[[length(cases) + 1]] <- c(list(kind = "unbalanced big"), one(mk(4, 5, function() sample(1:9, 1))))
writeLines(toJSON(list(r_version = R.version.string, twoway = cases), digits = NA, auto_unbox = TRUE), "./cases5.json")
cat("cases", length(cases), "\n")
