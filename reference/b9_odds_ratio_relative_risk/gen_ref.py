"""Reference values for the counts table's effect sizes (cases9.json).

Odds ratio with Woolf's interval  = scipy.stats.contingency.odds_ratio(kind="sample")
Relative risk with Katz's interval = scipy.stats.contingency.relative_risk
Fisher's exact two-sided P        = scipy.stats.fisher_exact
Table layout [[a, b], [c, d]]: rows = exposed / not exposed, columns = event / no event.
Tables with a zero cell must get no interval (the app says so instead). Writes cases9.json in the current folder.
"""
import json
import numpy as np
from scipy.stats import fisher_exact
from scipy.stats.contingency import odds_ratio, relative_risk

rng = np.random.default_rng(20261206)
tables = [[[3, 1], [1, 3]], [[12, 5], [7, 14]], [[1, 1], [1, 1]], [[50, 150], [30, 170]], [[2, 9], [8, 3]],
          [[0, 5], [4, 6]], [[5, 0], [3, 3]], [[7, 3], [0, 9]], [[1000, 20], [980, 45]]]
while len(tables) < 60:
    tables.append(rng.integers(1, 60, size=(2, 2)).tolist())
cases = []
for t in tables:
    (a, b), (c, d) = t
    case = {"table": t, "fisher_p": float(fisher_exact(t)[1])}
    if a and b and c and d:
        o = odds_ratio(t, kind="sample"); ci = o.confidence_interval(0.95)
        r = relative_risk(a, a + b, c, c + d); rci = r.confidence_interval(0.95)
        case.update(or_=float(o.statistic), or_ci=[float(ci.low), float(ci.high)], rr=float(r.relative_risk), rr_ci=[float(rci.low), float(rci.high)])
    else:
        case.update(or_=None, or_ci=None, rr=None, rr_ci=None)
    cases.append(case)
import scipy
json.dump({"source": f"scipy {scipy.__version__}", "cases": cases}, open("cases9.json", "w"), indent=1)
print(len(cases), "cases")
