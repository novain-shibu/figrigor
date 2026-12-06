# Runs the exact R code the app shows for three two-factor datasets and compares with the app's numbers.
worst <- 0; cmpv <- function(got, want, lab) { r <- abs(got - want) / max(abs(want), 1e-300); if (abs(got - want) > 1e-14) worst <<- max(worst, r); if (r > 1e-6 && abs(got - want) > 1e-14) cat("MISMATCH", lab, got, want, "\n") }
run_case <- function(code, terms, cmp) {
  out <- NULL; eval(parse(text = code), envir = environment())
  t3 <- drop1(fit, . ~ ., test = "F"); nm <- c(interaction = "col:row", rows = "row", columns = "col")
  for (t in terms) { r <- nm[[t[[1]]]]; cmpv(t3[r, "Sum of Sq"], t[[2]], paste(r, "SS")); cmpv(t3[r, "F value"], t[[3]], paste(r, "F")); cmpv(t3[r, "Pr(>F)"], t[[4]], paste(r, "P")) }
  for (k in seq_along(cmp)) { e <- cmp[[k]]; i <- which(out$at == e[[1]] & out$a == e[[2]] & out$b == e[[3]])
    if (length(i) != 1) { cat("MISSING", unlist(e[1:3]), "\n"); next }
    cmpv(out$diff[i], e[[4]], "diff"); cmpv(out$p_raw[i], e[[5]], "p_raw"); cmpv(out$p_sidak[i], e[[6]], "p_sidak") }
  cat("case done, rows of out:", nrow(out), "\n")
}
cases <- jsonlite::fromJSON("/tmp/app_cases.json", simplifyVector = FALSE)
for (c in cases) run_case(c$code, c$terms, c$cmp)
cat("WORST relative difference:", worst, "\n")
