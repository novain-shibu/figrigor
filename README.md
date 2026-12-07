# figrigor

**Paste your lab data. Get a journal-ready graph, the right statistical test, and a sentence you can put in your paper.**
Free, in your browser, and your data never leaves your computer.

### [→ Open the app](https://novain-shibu.github.io/figrigor/)

No account. No install. No upload. Works offline.

[![figrigor: three groups compared, with every data point, mean and SD, and significance brackets](docs/screenshot.png)](https://novain-shibu.github.io/figrigor/)

---

## Try it in 30 seconds

1. [Open the app](https://novain-shibu.github.io/figrigor/).
2. Copy a table from Excel or Google Sheets (one column per group, names in the first row) and paste it in.
   Or open an .xlsx / .csv file, or click **Load example**.
3. That's it. You get the graph, the test the app chose and why, the result in plain words, methods text for your
   paper, and R code that reproduces every number.

## What you can do

| You have | You get |
|---|---|
| Control vs treated groups | t-test or ANOVA chosen for you, with follow-up comparisons and significance stars |
| Two factors, or the same animals over time | Two-way ANOVA, including repeated measures |
| A dose-response or standard curve | EC50 / IC50 with 95% CI; read unknown samples off an ELISA or BCA curve |
| One measurement against another | Regression and correlation |
| Yes/no counts | Fisher's exact test, odds ratio, relative risk |
| Survival or time to event | Kaplan-Meier curve, log-rank test, hazard ratio |
| Cells from several experiments | A SuperPlot, tested the right way (one mean per experiment) |
| Many measurements at once | One test each, corrected for false discoveries |
| An experiment to plan | Sample size and power |

<details>
<summary>The full list of tests</summary>

- **Groups:** Welch, Student and paired t-tests; one-way ANOVA + Tukey; Kruskal-Wallis + Dunn; Mann-Whitney;
  Wilcoxon; repeated-measures ANOVA (Greenhouse-Geisser, Huynh-Feldt, Mauchly); Friedman; Shapiro-Wilk.
- **Two factors:** two-way ANOVA (Type III); two-way with a repeated factor (split-plot / mixed design) with
  follow-up comparisons.
- **Curves:** 4-parameter logistic fit; compare two curves (extra sum-of-squares F test); standard-curve
  interpolation.
- **Relationships:** linear regression, Pearson and Spearman correlation.
- **Counts:** Fisher's exact test, chi-square, odds ratio (Woolf CI), relative risk (Katz CI).
- **Survival:** Kaplan-Meier with median survival and 95% CI, log-rank test, Cox hazard ratio, number-at-risk table.
- **Many measurements:** Benjamini-Hochberg false discovery rate.

</details>

## Graphs ready for the journal

- Every data point shown, with mean ± SD, SEM or 95% CI, or median and quartiles.
- Exact figure widths (85, 114 or 174 mm) with true point-size fonts.
- Colour-blind-safe colours by default.
- Export SVG, PNG, TIFF (300 or 600 dpi) or PDF.
- Build a multi-panel figure (A, B, C…).
- Click any label on the graph to edit it.

## Why you can trust the numbers

Don't take our word for it. Every check runs in your own browser, in one click:

- **[43,000+ checks against R and SciPy](https://novain-shibu.github.io/figrigor/test.html):** every statistic
  is compared with R 4.6.1 and SciPy, to one part in a million.
- **[Published datasets](https://novain-shibu.github.io/figrigor/index.html?check=real):** real data from R's
  datasets go through the app exactly as a user would paste them, and 216 of 216 numbers match R.
- **[Messy spreadsheets](https://novain-shibu.github.io/figrigor/index.html?check=messy):** 33 real-world messes
  (title rows, merged headers, "ND" cells, hidden rows, units typed in cells…) are read the way a careful person
  would, and the app tells you what it changed.
- **R code for every result**, so you or a reviewer can rerun it.

Found a number that disagrees with R? [Open an issue](https://github.com/novain-shibu/figrigor/issues) with the
data. It's the most useful thing you can send.

## Your data stays yours

- Everything is computed on your computer. The page is not allowed to send anything to any other site.
- No account, no analytics, no cookies.
- **Share links carry your data inside the link.** Use them only for data you may share; for anything confidential,
  use **Save project** instead.

## Works offline

Click **Offline copy** in the app to download the whole app as one HTML file. Open it from your disk, with no
internet, on any computer. You can also install it from your browser.

---

## Feedback and citing

- Bugs, wrong numbers and requests: [open an issue](https://github.com/novain-shibu/figrigor/issues). Code
  contributions are not accepted for now ([why](CONTRIBUTING.md)).
- If figrigor helped your research, please cite it. GitHub's **Cite this repository** button gives the reference
  (from `CITATION.cff`).

For research and teaching. Not for clinical diagnosis or patient care.

<details>
<summary><b>How every check works</b></summary>

- `test.html` runs the statistics engine against reference values produced by R 4.6.1 (survival 3.8.12) and SciPy:
  more than 43,000 checks, tolerance one part in a million.
- `index.html?check=real` pastes published datasets from R's built-in `datasets` package into the app, and opens them
  as .xlsx files, exactly as a user would, then looks for R's answer on screen.
- `index.html?check=messy` opens 33 deliberately messy spreadsheets covering every tab (title rows, merged headers,
  "ND" cells, units typed in cells, Mean/SD rows under the data, dates, long format, hidden rows and columns,
  formulas saved without results…) and checks the app reads what a careful person would, and says what it changed.
- `index.html?check=security` puts hostile text (HTML and script snippets) into every tab's data, graph titles,
  labels, the group editor and a share link, and checks that none of it runs or becomes live markup, that a link
  holding more than 20 MB is refused, that a table too large for the page is refused with a message, and that the
  page cannot send anything to another site.
- The R and Python scripts that produced every reference value are in `reference/`. Run them with R (and the
  `survival` and `jsonlite` packages) to make the reference files yourself.

</details>

<details>
<summary><b>Privacy in full</b></summary>

The app has no server-side code, no account and no analytics, sets no cookies and makes no outside requests. The
page's security policy (`connect-src 'self'`) blocks the browser from sending anything to any other site, and the
offline copy blocks all network access.

- **Share links:** the data sit in the link after the `#`, which browsers do not send to the web server. But
  anywhere you paste the link (email, chat, your synced browser history) keeps a copy, and anyone with the link can
  read the data. Never put patient or confidential data in a share link. When you open a share link, the app removes
  the data from the address bar.
- **What stays in your browser:** your current analysis, kept for this browser tab only so a refresh does not lose
  it (deleted when you close the tab; a new tab starts empty); whether you have seen the welcome note; graphs you
  added to the multi-panel figure (remove them with "Clear figure"; on a shared computer, clear them when you
  finish); and, if you install the app, a copy of the app's own files so it works offline. None of it is sent
  anywhere.
- **Hosting:** the pages are served by GitHub Pages, under GitHub's privacy policy; like every web host it keeps
  ordinary access logs. The app itself records nothing.

</details>

<details>
<summary><b>Run it yourself</b></summary>

Open `index.html` through any static web server, for example:

```
python -m http.server 8000
```

then visit http://localhost:8000. There is no build step and nothing to install: the app is plain HTML and
JavaScript with no outside libraries.

</details>

<details>
<summary><b>Known limits</b></summary>

- Tukey P values for more than 25,000 degrees of freedom follow R's shortcut (differs from SciPy by about 1e-5).
- No three-way ANOVA, and no curve models beyond the 4-parameter logistic yet.
- Repeated measures use complete subjects only (a subject with a missing value is left out, and the app says so).
- Two-way ANOVA needs at least one value in every combination of the two factors.
- Old .xls, .ods and .numbers files are not read: save them as .xlsx or CSV.

</details>

<details>
<summary><b>Credits and licence</b></summary>

- Statistics follow R's documented methods; the studentized range (Tukey) code is a port of R's `ptukey`
  (GPL-2 or later), which is why the whole app is GPL-3.0-or-later.
  Studentized range algorithm: Copenhaver and Holland, 1988. Outlier flag (modified z-score above 3.5): Iglewicz
  and Hoaglin, 1993.
- Example ELISA standards: R `datasets::DNase` (Davidian and Giltinan, 1995). Real-data checks use R's `datasets`
  package. Other examples are made-up numbers.
- SuperPlots: Lord SJ et al., J Cell Biol 2020.
- Colour-blind-safe palette: Okabe and Ito.
- Built with the help of an AI coding assistant; every statistic is verified against R as described above.
- Not affiliated with, or endorsed by, any maker of commercial statistics or graphing software.

</details>

Version 0.9.0 · Copyright (C) 2026 Novain Shibu · Free software under the GNU General Public License, version 3 or
(at your option) any later version; the full text is in `LICENSE`. This program is distributed in the hope that it
will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU General Public License for details.
