# The R code and numbers shown by the app (Two factors tab, 2026-12-05), copied from the browser.
TAIL = '''d$row <- factor(d$row, levels = unique(d$row)); d$col <- factor(d$col, levels = unique(d$col))
options(contrasts = c("contr.sum", "contr.poly"))   # needed for Type III
fit <- lm(y ~ MODEL, data = d)
drop1(fit, . ~ ., test = "F")                        # Type III ANOVA table
# Sidak comparisons of WHAT, pooled error
ms <- sigma(fit)^2; df <- df.residual(fit); m <- tapply(d$y, list(d$col, d$row), mean); n <- tapply(d$y, list(d$col, d$row), length)
TRANSPOSEout <- NULL; for (g in colnames(m)) for (i in 1:(nrow(m) - 1)) for (j in (i + 1):nrow(m)) {
  dif <- m[j, g] - m[i, g]; se <- sqrt(ms * (1 / n[i, g] + 1 / n[j, g]))
  out <- rbind(out, data.frame(at = g, a = rownames(m)[i], b = rownames(m)[j], diff = dif, p_raw = 2 * pt(-abs(dif / se), df))) }
out$p_sidak <- pmin(1, 1 - (1 - out$p_raw)^nrow(out)); out'''
def code(data, model, within):
    t = TAIL.replace("MODEL", model).replace("WHAT", "col within each row" if within == "rows" else "row within each col")
    t = t.replace("TRANSPOSE", "" if within == "rows" else "m <- t(m); n <- t(n)\n")
    return "# Same analysis in base R\n" + data + "\n" + t
cases = [
 {"code": code('d <- data.frame(row = c("Male", "Male", "Male", "Male", "Male", "Male", "Male", "Male", "Female", "Female", "Female", "Female", "Female", "Female", "Female", "Female"), col = c("Vehicle", "Vehicle", "Vehicle", "Vehicle", "Drug", "Drug", "Drug", "Drug", "Vehicle", "Vehicle", "Vehicle", "Vehicle", "Drug", "Drug", "Drug", "Drug"), y = c(12.1, 13.4, 11.8, 12.9, 17.2, 18.9, 16.4, 18.1, 11.6, 12.2, 10.9, 12.8, 12.5, 13.9, 12, 13.1))', "col * row", "rows"),
  "terms": [["interaction", 16.809999999999985, 22.082101806239706, 0.0005150475699477707], ["rows", 29.702499999999993, 39.01806239737271, 0.00004277172356157875], ["columns", 37.20999999999999, 48.88013136288994, 0.00001451672645435785]],
  "cmp": [["Male", "Vehicle", "Drug", 5.1, 0.0000026840688918718457, 0.000005368130579608277], ["Female", "Vehicle", "Drug", 1, 0.13100625708075378, 0.244849874767199]]},
 {"code": code('d <- data.frame(row = c("WT", "WT", "WT", "WT", "WT", "WT", "WT", "KO", "KO", "KO", "KO", "KO", "Het", "Het", "Het", "Het", "Het", "Het", "Het"), col = c("T0", "T0", "T1", "T1", "T2", "T2", "T2", "T0", "T1", "T1", "T2", "T2", "T0", "T0", "T0", "T1", "T2", "T2", "T2"), y = c(1.1, 1.4, 2, 2.3, 2.9, 3.1, 3, 1, 3.9, 4.4, 5, 5.6, 1.2, 1.1, 1.5, 2.8, 4.1, 3.9, 4.4))', "col * row", "cols"),
  "terms": [["interaction", 3.130239579725205, 12.454534136837683, 0.0006742687449008116], ["rows", 4.933885135135135, 39.26168542547852, 0.0000183954444572682], ["columns", 26.508959044368595, 210.94662369524073, 6.6545383197054745e-9]],
  "cmp": [["T0", "WT", "KO", -0.25, 0.4344205162700885, 0.9940783487799777], ["T0", "WT", "Het", 0.016666666666666607, 0.943373105160072, 0.999999999994013], ["T0", "KO", "Het", 0.2666666666666666, 0.3785808196294239, 0.986181468772404], ["T1", "WT", "KO", 2.0000000000000004, 0.000012052373141884174, 0.00010846612907444708], ["T1", "WT", "Het", 0.6499999999999999, 0.06030180639993994, 0.4286588191793458], ["T1", "KO", "Het", -1.3500000000000005, 0.0013405549036414068, 0.012000500942138115], ["T2", "WT", "KO", 2.3, 0.0000015166568626866856, 0.000013649828955242249], ["T2", "WT", "Het", 1.1333333333333337, 0.00024842361715630566, 0.0022335921271866566], ["T2", "KO", "Het", -1.166666666666666, 0.0004650444750942804, 0.004177623129033248]]},
 {"code": code('d <- data.frame(row = c("D1", "D1", "D1", "D2", "D2", "D2", "D3", "D3", "D3"), col = c("A", "B", "C", "A", "B", "C", "A", "B", "C"), y = c(5.1, 6.2, 7.9, 4.8, 6, 7.1, 5.5, 6.9, 8.3))', "col + row", "rows"),
  "terms": [["rows", 1.30888888888889, 19.966101694915213, 0.008289990092973678], ["columns", 10.415555555555558, 158.88135593220295, 0.00015454272136191627]],
  "cmp": [["D1", "A", "B", 1.1000000000000005, 0.012683366841868358, 0.10852723030207923], ["D1", "A", "C", 2.8000000000000007, 0.0003971076962429719, 0.0035682975204716083], ["D1", "B", "C", 1.7000000000000002, 0.0026705174558586866, 0.023779510625491884], ["D2", "A", "B", 1.2000000000000002, 0.009400060696109656, 0.081488341013912], ["D2", "A", "C", 2.3, 0.0008499726017902772, 0.007623796608659639], ["D2", "B", "C", 1.0999999999999996, 0.012683366841868392, 0.10852723030208011], ["D3", "A", "B", 1.4000000000000004, 0.0054416849676435786, 0.04792256081344248], ["D3", "A", "C", 2.8000000000000007, 0.0003971076962429719, 0.0035682975204716083], ["D3", "B", "C", 1.4000000000000004, 0.0054416849676435786, 0.04792256081344248]]},
]
