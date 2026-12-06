suppressMessages(library(jsonlite)); set.seed(20261207)
pick <- function(v) v[sample.int(length(v), 1)]
pt_cases <- lapply(1:80, function(i) { df <- pick(c(1, 2, 3, 5, 10, 30, 100, 1000)); t <- round(rnorm(1, 2, 2), 3); ncp <- round(runif(1, -2, 8), 3)
  list(t = t, df = df, ncp = ncp, p = pt(t, df, ncp, lower.tail = FALSE)) })
pf_cases <- lapply(1:60, function(i) { d1 <- pick(1:6); d2 <- pick(c(4, 10, 30, 100)); f <- round(runif(1, 0.2, 8), 3); ncp <- round(runif(1, 0, 40), 3)
  list(f = f, d1 = d1, d2 = d2, ncp = ncp, p = pf(f, d1, d2, ncp, lower.tail = FALSE)) })
tt <- lapply(1:60, function(i) { type <- if (i %% 2) "two.sample" else "one.sample"; n <- pick(c(3, 4, 5, 8, 12, 20, 50)); d <- round(runif(1, 0.2, 3), 2); sd <- round(runif(1, 0.5, 2), 2)
  a <- pick(c(0.05, 0.01, 0.1)); pw <- pick(c(0.8, 0.9, 0.95))
  list(type = type, n = n, delta = d, sd = sd, alpha = a, power_at_n = power.t.test(n = n, delta = d, sd = sd, sig.level = a, type = type)$power,
       target = pw, n_for_power = power.t.test(power = pw, delta = d, sd = sd, sig.level = a, type = type, tol = 1e-10)$n,
       delta_for_power = power.t.test(n = n, power = pw, sd = sd, sig.level = a, type = type, tol = 1e-10)$delta) })
pp <- lapply(1:40, function(i) { p1 <- round(runif(1, 0.05, 0.6), 2); p2 <- min(0.97, p1 + round(runif(1, 0.05, 0.35), 2)); n <- pick(c(10, 30, 50, 100)); pw <- pick(c(0.8, 0.9))
  list(p1 = p1, p2 = p2, n = n, power_at_n = power.prop.test(n = n, p1 = p1, p2 = p2)$power, target = pw,
       n_for_power = power.prop.test(power = pw, p1 = p1, p2 = p2, tol = 1e-10)$n) })
pa <- lapply(1:40, function(i) { g <- pick(3:6); n <- pick(c(3, 5, 8, 15)); m <- round(rnorm(g, 10, 1.5), 1); w <- round(runif(1, 1, 6), 2); pw <- pick(c(0.8, 0.9))
  list(groups = g, n = n, means = m, between = var(m), within = w, power_at_n = power.anova.test(groups = g, n = n, between.var = var(m), within.var = w)$power,
       target = pw, n_for_power = power.anova.test(groups = g, between.var = var(m), within.var = w, power = pw)$n) })
writeLines(toJSON(list(R = R.version.string, pt = pt_cases, pf = pf_cases, tt = tt, pp = pp, pa = pa), digits = NA, auto_unbox = TRUE), "./cases4.json")
cat(deparse(body(power.anova.test))[1:40], sep = "\n")
