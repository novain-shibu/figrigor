# Reference scripts

Every reference value in `../cases*.json` and `../testdata/` was produced by one of these scripts, run with
R 4.6.1 (packages `survival` 3.8.12 and `jsonlite`) and Python 3 (numpy, scipy). Each writes its JSON into the
current folder. Folders starting with `b` make the test-page batches (b1 = cases.json, b2 = cases2.json, ...);
`real_datasets` makes the published-data check; `check_*` re-run the R code the app writes and compare.
