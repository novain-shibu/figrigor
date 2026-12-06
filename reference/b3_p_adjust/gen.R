suppressMessages(library(jsonlite)); set.seed(20261206)
cases <- lapply(1:60, function(i) {
  n <- sample(c(1:5, 10, 20, 50, 200, 1000), 1)
  p <- if (i %% 3 == 0) round(runif(n), 2) else if (i %% 3 == 1) c(runif(n %/% 2 + 1)^4, runif(n - n %/% 2 - 1))[1:n] else 10^-runif(n, 0, 12)
  list(p = p, bh = p.adjust(p, "BH"), holm = p.adjust(p, "holm"))
})
writeLines(toJSON(list(R = R.version.string, padj = cases), digits = NA, auto_unbox = FALSE), "./cases3.json")
