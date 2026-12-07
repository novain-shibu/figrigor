# figrigor

Free graphs and statistics for lab data, in your web browser. No account, no installation, no upload:
the app never sends your data anywhere (only a share link that you choose to send carries it). The statistics are
checked against R and SciPy by a test page anyone can run.

Version 0.9.0. Free software under the GNU General Public License, version 3 or later (GPL-3.0-or-later).
For research and teaching; not for clinical diagnosis or patient care.

## What it does

| You measured | The app gives you |
|---|---|
| Groups (control vs treated) | t-tests (Welch, classic, paired), one-way ANOVA + Tukey, Kruskal-Wallis + Dunn, Mann-Whitney, Wilcoxon, repeated measures ANOVA (Greenhouse-Geisser, Huynh-Feldt, Mauchly), Friedman; Shapiro-Wilk normality check |
| Two factors, or the same animals over time | Two-way ANOVA (Type III); two-way with a repeated factor (split-plot / mixed design) with follow-up comparisons |
| Dose-response | 4-parameter logistic fit, EC50/IC50 with 95% CI; compare two curves (extra sum-of-squares F test); standard curve that reads unknown concentrations (ELISA, BCA) |
| One measurement against another | Linear regression, Pearson and Spearman correlation |
| Yes/no counts | Fisher's exact test, chi-square, odds ratio, relative risk |
| Time to event | Kaplan-Meier with median survival and 95% CI, log-rank test, Cox hazard ratio with 95% CI, number-at-risk table |
| Cells from several experiments | SuperPlot: every cell shown, one mean per experiment tested |
| Many measurements at once | One test per measurement with false discovery rate (Benjamini-Hochberg) |
| Planning | Sample size and power |

For every result: a plain-language sentence, warnings a reviewer would raise, methods text for your paper,
and R code that reproduces the numbers.

**Graphs for papers:** width in mm (85 / 114 / 174), true point-size fonts, colour-blind-safe colours, axis range and
log axis, group order and colours, choose which significance brackets show, click any label to edit it.
Export SVG, PNG and TIFF (300/600 dpi) and PDF. Build a multi-panel figure (A, B, C...) at one text size.

**Data in and out:** paste from Excel or Google Sheets, open .xlsx and .csv files, edit in a table, normalise
(% of control, fold change, log, average technical replicates). Share link (the data travel inside the link,
after the `#`, which browsers never send to a server), or save a project file.

**Works offline:** install it from the browser, or download the whole app as one HTML file and open it from disk.

## How it is checked

- `test.html` runs the statistics engine against reference values produced by R 4.6.1 (survival 3.8.12) and SciPy:
  more than 43,000 checks, tolerance one part in a million.
- `index.html?check=real` pastes published datasets from R's built-in `datasets` package into the app, and opens them
  as .xlsx files, exactly as a user would, then looks for R's answer on screen.
- `index.html?check=messy` opens 33 deliberately messy spreadsheets, covering every tab (title rows, merged headers, "ND" cells,
  units typed in cells, Mean/SD rows under the data, dates, long format, hidden rows and columns, formulas saved
  without results...) and checks the app reads what a careful
  person would, and says what it changed.
- `index.html?check=security` puts hostile text (HTML and script snippets) into every tab's data, graph titles,
  labels, the group editor and a share link, and checks that none of it runs or becomes live markup, that a link
  holding more than 20 MB is refused, that a table too large for the page is refused with a message, and that the
  page cannot send anything to another site.
- The R and Python scripts that produced every reference value are in `reference/`; run them with R (and the
  `survival` and `jsonlite` packages) to make the reference files yourself.

Open either page in your browser to see the result yourself. If a number ever disagrees with R, please open an issue
with the data.

## Issues and citing

Bug reports and requests are welcome as issues; code contributions are not accepted for now (see `CONTRIBUTING.md`).
If figrigor helps your research, please cite it: GitHub shows a "Cite this repository" button from `CITATION.cff`.

## Privacy

The app never uploads your data: everything is computed in your browser. It has no server-side code, no account,
no analytics, sets no cookies and makes no outside requests: the page's security policy (`connect-src 'self'`) blocks
the browser from sending anything to any other site, and the offline copy blocks all network access.

- **Share links carry your data.** The data sit in the link after the `#`, which browsers do not send to the web
  server, but anywhere you paste the link (email, chat, your synced browser history) keeps a copy, and anyone with the
  link can read the data. Never put patient or confidential data in a share link; use "Save project" instead. When
  you open a share link, the app removes the data from the address bar.
- **What stays in your browser:** your current analysis, kept for this browser tab only so a refresh does not lose
  it (the browser deletes it when you close the tab; a new tab starts empty); whether you have seen the welcome note;
  the graphs you added to the multi-panel
  figure (remove them with "Clear figure"; on a shared computer, clear them when you finish); and, if you install the
  app, a copy of the app's own files so it works offline. None of it is sent anywhere.
- **Hosting:** the pages are served by GitHub Pages, under GitHub's privacy policy; like every web host it keeps
  ordinary access logs. The app itself records nothing.

## Run it

Open `index.html` through any static web server, for example:

```
python -m http.server 8000
```

then visit http://localhost:8000. There is no build step and nothing to install; the app is plain HTML and
JavaScript with no outside libraries.

## Known limits

- Odds-ratio and relative-risk intervals use the standard Woolf and Katz formulas; not yet cross-checked against an
  outside tool.
- Tukey P values for more than 25,000 degrees of freedom follow R's shortcut (differs from SciPy by about 1e-5).
- No two-way ANOVA with a repeated factor, no three-way ANOVA, and no curve models beyond the 4-parameter logistic yet.
- Repeated measures use complete subjects only (a subject with a missing value is left out, and the app says so).
- Two-way ANOVA needs at least one value in every combination of the two factors.
- Old .xls, .ods and .numbers files are not read: save them as .xlsx or CSV.

## Credits and licence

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

Copyright (C) 2026 Novain Shibu. Licensed under the GNU General Public License, version 3 or (at your
option) any later version; the full text is in `LICENSE`.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for details.
