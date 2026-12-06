# Real, published datasets that ship with R (anonymous, public). For each: the text a user would paste into the app,
# the app settings, and R's own analysis. kind: "p" = shown as "P = x", "pa" = adjusted P shown without "P = ", "n" = number.
suppressMessages({ library(jsonlite); library(survival) })
cases <- list(); add <- function(name, source, tab, set, text, expect) cases[[length(cases) + 1]] <<- list(name = name, source = source, tab = tab, set = set, text = text, expect = expect)
E <- function(label, kind, value) list(label = label, kind = kind, value = unname(value))
cols_text <- function(lst) { n <- max(lengths(lst)); m <- sapply(lst, function(v) c(format(v, digits = 15, trim = TRUE), rep("", n - length(v))))
  paste(c(paste(names(lst), collapse = "\t"), apply(matrix(m, nrow = n), 1, paste, collapse = "\t")), collapse = "\n") }

# --- sleep (Student 1908): two drugs, same 10 patients
s1 <- sleep$extra[sleep$group == 1]; s2 <- sleep$extra[sleep$group == 2]; txt <- cols_text(list("Drug 1" = s1, "Drug 2" = s2))
w <- t.test(s2, s1); add("sleep, Welch t-test", "R datasets::sleep (Student 1908)", "groups", list(test = "welch"), txt,
  list(E("diff", "n", mean(s2) - mean(s1)), E("t", "n", w$statistic), E("df", "n", w$parameter), E("P", "p", w$p.value), E("CI lo", "n", w$conf.int[1]), E("CI hi", "n", w$conf.int[2])))
pt_ <- t.test(s2, s1, paired = TRUE); add("sleep, paired t-test", "R datasets::sleep (Student 1908)", "groups", list(test = "paired"), txt,
  list(E("diff", "n", pt_$estimate), E("t", "n", pt_$statistic), E("P", "p", pt_$p.value), E("CI lo", "n", pt_$conf.int[1]), E("CI hi", "n", pt_$conf.int[2])))
ws <- suppressWarnings(wilcox.test(s2, s1, paired = TRUE)); add("sleep, Wilcoxon signed rank (ties + zero)", "R datasets::sleep", "groups", list(test = "wilcoxon"), txt,
  list(E("V", "n", ws$statistic), E("P", "p", ws$p.value)))
# --- PlantGrowth: 3 groups
pg <- split(PlantGrowth$weight, PlantGrowth$group); txt <- cols_text(pg)
st <- t.test(pg$trt1, pg$ctrl, var.equal = TRUE); add("PlantGrowth ctrl vs trt1, Student t", "R datasets::PlantGrowth (Dobson 1983)", "groups", list(test = "student"), cols_text(pg[1:2]),
  list(E("diff", "n", mean(pg$trt1) - mean(pg$ctrl)), E("t", "n", st$statistic), E("P", "p", st$p.value)))
a <- summary(aov(weight ~ group, PlantGrowth))[[1]]; tk <- TukeyHSD(aov(weight ~ group, PlantGrowth))$group
add("PlantGrowth, one-way ANOVA + Tukey", "R datasets::PlantGrowth", "groups", list(test = "anova"), txt,
  c(list(E("F", "n", a$`F value`[1]), E("P", "p", a$`Pr(>F)`[1])), lapply(rownames(tk), function(r) E(paste("Tukey", r), "pa", tk[r, "p adj"])), lapply(rownames(tk), function(r) E(paste("diff", r), "n", tk[r, "diff"]))))
# --- chickwts: 6 groups, unequal sizes
cw <- split(chickwts$weight, chickwts$feed); a <- summary(aov(weight ~ feed, chickwts))[[1]]; tk <- TukeyHSD(aov(weight ~ feed, chickwts))$feed
add("chickwts, one-way ANOVA + Tukey (unequal n)", "R datasets::chickwts (Anonymous 1948)", "groups", list(test = "anova"), cols_text(cw),
  c(list(E("F", "n", a$`F value`[1]), E("P", "p", a$`Pr(>F)`[1])), lapply(rownames(tk), function(r) E(paste("Tukey", r), "pa", tk[r, "p adj"]))))
# --- InsectSprays: counts, ties
is <- split(InsectSprays$count, InsectSprays$spray); kw <- kruskal.test(count ~ spray, InsectSprays)
add("InsectSprays, Kruskal-Wallis", "R datasets::InsectSprays (Beall 1942)", "groups", list(test = "kw"), cols_text(is), list(E("H", "n", kw$statistic), E("P", "p", kw$p.value)))
mw <- suppressWarnings(wilcox.test(is$C, is$A)); add("InsectSprays A vs C, Mann-Whitney (ties)", "R datasets::InsectSprays", "groups", list(test = "mw"), cols_text(is[c("A", "C")]),
  list(E("U", "n", min(mw$statistic, 144 - mw$statistic)), E("P", "p", mw$p.value)))
# --- cars: regression + correlation
f <- lm(dist ~ speed, cars); sf <- summary(f); pr <- cor.test(cars$speed, cars$dist); sp <- suppressWarnings(cor.test(cars$speed, cars$dist, method = "spearman"))
add("cars, linear regression + correlation", "R datasets::cars (Ezekiel 1930)", "xy", list(), paste(c("speed\tdist", paste(cars$speed, cars$dist, sep = "\t")), collapse = "\n"),
  list(E("slope", "n", coef(f)[2]), E("intercept", "n", coef(f)[1]), E("R2", "n", sf$r.squared), E("F", "n", sf$fstatistic[1]), E("P", "p", pf(sf$fstatistic[1], 1, 48, lower.tail = FALSE)),
       E("Pearson r", "n", pr$estimate), E("Pearson CI lo", "n", pr$conf.int[1]), E("Spearman rho", "n", sp$estimate), E("Spearman P", "p", sp$p.value)))
# --- UC Berkeley admissions 1973 (aggregated): 2x2
ucb <- t(apply(UCBAdmissions, c(1, 2), sum)); cs <- chisq.test(ucb, correct = FALSE); cy <- chisq.test(ucb); fi <- fisher.test(ucb)
add("UC Berkeley admissions 1973, 2x2", "R datasets::UCBAdmissions (Bickel et al. 1975)", "table", list(), paste(c("\tAdmitted\tRejected", paste(rownames(ucb), ucb[, 1], ucb[, 2], sep = "\t")), collapse = "\n"),
  list(E("chi2", "n", cs$statistic), E("chi2 Yates", "n", cy$statistic), E("Fisher P", "p", fi$p.value), E("OR", "n", ucb[1, 1] * ucb[2, 2] / (ucb[1, 2] * ucb[2, 1]))))
tea <- matrix(c(3, 1, 1, 3), 2); ft <- fisher.test(tea)
add("Fisher's tea tasting, 2x2", "Fisher 1935, as in R's fisher.test examples", "table", list(), "\tSaid milk first\tSaid tea first\nMilk first\t3\t1\nTea first\t1\t3", list(E("Fisher P", "p", ft$p.value)))
hec <- apply(HairEyeColor, c(1, 2), sum); ch <- chisq.test(hec)
add("Hair x eye colour, 4x4 chi-square", "R datasets::HairEyeColor (Snee 1974)", "table", list(), paste(c(paste(c("", colnames(hec)), collapse = "\t"), apply(cbind(rownames(hec), hec), 1, paste, collapse = "\t")), collapse = "\n"),
  list(E("chi2", "n", ch$statistic), E("P", "p", ch$p.value)))
# --- survival: aml and lung
sv <- function(d, name, src) { fit <- survfit(Surv(time, status) ~ g, d); sd <- survdiff(Surv(time, status) ~ g, d); med <- summary(fit)$table[, "median"]
  add(name, src, "surv", list(), paste(c("Time\tEvent\tGroup", paste(d$time, d$status, d$g, sep = "\t")), collapse = "\n"),
    c(list(E("chi2", "n", sd$chisq), E("P", "p", pchisq(sd$chisq, length(sd$n) - 1, lower.tail = FALSE))), lapply(seq_along(med), function(i) E(paste("median", names(med)[i]), "n", med[i])))) }
sv(data.frame(time = aml$time, status = aml$status, g = as.character(aml$x)), "aml leukaemia, Kaplan-Meier + log-rank", "survival::aml (Miller 1997)")
sv(data.frame(time = lung$time, status = lung$status - 1, g = ifelse(lung$sex == 1, "Male", "Female")), "lung cancer by sex, Kaplan-Meier + log-rank", "survival::lung (Loprinzi et al. 1994)")
# --- two-way: ToothGrowth and warpbreaks (grouped layout, as a user would type it)
options(contrasts = c("contr.sum", "contr.poly"))
tw <- function(d, rowf, colf, within, name, src) { d$r <- factor(d[[rowf]], levels = unique(d[[rowf]])); d$c <- factor(d[[colf]], levels = unique(d[[colf]]))
  k <- max(table(d$r, d$c)); head <- c(rowf, unlist(lapply(levels(d$c), function(l) c(l, rep("", k - 1)))))
  body <- sapply(levels(d$r), function(rl) paste(c(rl, unlist(lapply(levels(d$c), function(cl) format(d$y[d$r == rl & d$c == cl], digits = 15, trim = TRUE)))), collapse = "\t"))
  fit <- lm(y ~ c * r, d); t3 <- drop1(fit, . ~ ., test = "F"); ms <- sigma(fit)^2; df <- df.residual(fit)
  m <- tapply(d$y, list(d$c, d$r), mean); n <- tapply(d$y, list(d$c, d$r), length); if (within == "cols") { m <- t(m); n <- t(n) }
  out <- NULL; for (g in colnames(m)) for (i in 1:(nrow(m) - 1)) for (j in (i + 1):nrow(m)) { dif <- m[j, g] - m[i, g]; se <- sqrt(ms * (1 / n[i, g] + 1 / n[j, g]))
    out <- rbind(out, data.frame(at = g, a = rownames(m)[i], b = rownames(m)[j], diff = dif, p = 2 * pt(-abs(dif / se), df))) }
  out$ps <- pmin(1, 1 - (1 - out$p)^nrow(out))
  add(name, src, "two", list(tfcmp = within, tflayout = "auto"), paste(c(paste(head, collapse = "\t"), body), collapse = "\n"),
    c(list(E("F interaction", "n", t3["c:r", "F value"]), E("P interaction", "p", t3["c:r", "Pr(>F)"]), E("F rows", "n", t3["r", "F value"]), E("P rows", "p", t3["r", "Pr(>F)"]),
           E("F cols", "n", t3["c", "F value"]), E("P cols", "p", t3["c", "Pr(>F)"])),
      lapply(seq_len(nrow(out)), function(i) E(paste("Sidak", out$at[i], out$a[i], out$b[i]), "p", out$ps[i])), lapply(seq_len(nrow(out)), function(i) E(paste("diff", out$at[i], out$a[i], out$b[i]), "n", out$diff[i])))) }
tg <- ToothGrowth; tg$y <- tg$len; tg$supp <- as.character(tg$supp); tg$dose <- as.character(tg$dose)
tw(tg, "supp", "dose", "cols", "ToothGrowth (vitamin C source x dose), two-way ANOVA", "R datasets::ToothGrowth (Crampton 1947)")
wb <- warpbreaks; wb$y <- wb$breaks; wb$wool <- as.character(wb$wool); wb$tension <- as.character(wb$tension)
tw(wb, "wool", "tension", "rows", "warpbreaks (wool x tension), two-way ANOVA", "R datasets::warpbreaks (Tippett 1950)")
# --- dose-response: DNase ELISA run 1 (2 replicates per concentration), 4PL on log10(conc)
dn <- DNase[DNase$Run == 1, ]; cc <- unique(dn$conc); reps <- sapply(cc, function(x) dn$density[dn$conc == x])
x <- log10(dn$conc); y <- dn$density; ss <- nls(y ~ SSfpl(x * log(10), A, B, xmid, scal))
cf <- summary(ss)$coefficients  # R default convergence (the documented DNase example)
# exact reparametrisation: A = Bottom, B = Top, LogEC50 = xmid / ln(10), Hill = 1 / scal (SE by the delta method)
l <- cf["xmid", 1] / log(10); h <- 1 / cf["scal", 1]
add("DNase ELISA run 1, 4-parameter logistic", "R datasets::DNase (Davidian & Giltinan 1995)", "dose", list(dlog = TRUE), paste(c("Concentration\tRep 1\tRep 2", paste(format(cc, digits = 15, trim = TRUE), reps[1, ], reps[2, ], sep = "\t")), collapse = "\n"),
  list(E("EC50", "n", 10^l), E("Hill", "n", h), E("Bottom", "n", cf["A", 1]), E("Top", "n", cf["B", 1]), E("LogEC50", "n", l),
       E("SE LogEC50", "n", cf["xmid", 2] / log(10)), E("SE Hill", "n", cf["scal", 2] / cf["scal", 1]^2), E("SE Top", "n", cf["B", 2]), E("SS", "n", deviance(ss))))
writeLines(toJSON(list(r_version = R.version.string, survival = as.character(packageVersion("survival")), cases = cases), digits = NA, auto_unbox = TRUE), "./real_cases.json")
cat("cases", length(cases), "\n")
