suppressMessages(library(jsonlite)); set.seed(20261206)
pick <- function(v) v[sample.int(length(v), 1)]
# Shapiro-Wilk across sizes and shapes (incl. ties and n = 3..5000)
sw <- list()
for (n in c(3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 20, 30, 50, 100, 500, 2000, 5000)) for (shape in c("normal", "exp", "unif", "t3", "ties")) {
  x <- switch(shape, normal = rnorm(n, 10, 2), exp = rexp(n), unif = runif(n), t3 = rt(n, 3), ties = round(rnorm(n, 5, 1.5)))
  x <- signif(x, 10); if (length(unique(x)) < 2) next
  r <- shapiro.test(x); sw[[length(sw) + 1]] <- list(x = x, W = unname(r$statistic), p = r$p.value) }
# repeated measures: rows = subjects, cols = conditions
rm_cases <- list()
for (i in 1:40) {
  n <- pick(c(3, 4, 5, 6, 8, 10, 15, 25)); k <- pick(2:6); if (k >= 3 && n <= k - 1) n <- k + 1
  subj <- rnorm(n, 0, pick(c(0.5, 2, 5))); eff <- rnorm(k, 0, pick(c(0, 0.5, 1.5)))
  sdk <- if (i %% 3 == 0) seq(0.5, 3, length.out = k) else rep(1, k) # some violate sphericity
  Y <- sapply(1:k, function(j) signif(10 + subj + eff[j] + rnorm(n, 0, sdk[j]) + if (i %% 5 == 0) 0.8 * subj * j else 0, 10))
  if (i %% 7 == 0) Y <- round(Y) # ties
  d <- data.frame(y = as.vector(Y), cond = factor(rep(1:k, each = n)), subj = factor(rep(1:n, k)))
  a <- summary(aov(y ~ cond + Error(subj / cond), d))[["Error: subj:cond"]][[1]]
  res <- list(Y = Y, F = a[1, "F value"], p = a[1, "Pr(>F)"], df1 = a[1, "Df"], df2 = a[2, "Df"], ssTreat = a[1, "Sum Sq"], ssError = a[2, "Sum Sq"],
              friedman_Q = unname(friedman.test(Y)$statistic), friedman_p = friedman.test(Y)$p.value)
  if (k >= 3) { fit <- lm(Y ~ 1); sp <- anova(fit, X = ~1, test = "Spherical"); cn <- colnames(sp)
    res$pGG <- sp[1, grep("G-G", cn)]; res$pHF <- sp[1, grep("H-F", cn)]
    mt <- mauchly.test(fit, X = ~1); res$mauchW <- unname(mt$statistic); res$mauchP <- mt$p.value
    if (i == 3) cat("spherical columns:", cn, "\n") }
  g <- factor(rep(1:k, each = n))
  pt_ <- pairwise.t.test(as.vector(Y), g, paired = TRUE, p.adjust.method = "holm")$p.value
  pw_ <- suppressWarnings(pairwise.wilcox.test(as.vector(Y), g, paired = TRUE, p.adjust.method = "holm")$p.value)
  res$pair_t <- lapply(1:(k - 1), function(a) lapply((a + 1):k, function(b) pt_[b - 1, a]))
  res$pair_w <- lapply(1:(k - 1), function(a) lapply((a + 1):k, function(b) pw_[b - 1, a]))
  rm_cases[[length(rm_cases) + 1]] <- res }
writeLines(toJSON(list(r_version = R.version.string, sw = sw, rm = rm_cases), digits = NA, auto_unbox = TRUE), "./cases6.json")
cat("sw", length(sw), "rm", length(rm_cases), "\n")
