# Check integer rules against a real Census export

Census exports can contain both whole-number population counts and decimal migration rates. The same column rule should not accept both indiscriminately. This browser check uses the original [Vintage 2024 population estimates CSV](https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/state/totals/NST-EST2024-ALLDATA.csv) without editing or committing the data.

| Column | Rule | Expected result |
| --- | --- | --- |
| `POPESTIMATE2024` | `integer` | All 66 records pass |
| `RDOMESTICMIG2024` | `integer` | 64 fractional values flagged on CSV lines 3–66 |
| `RDOMESTICMIG2024` | `number` | All 66 records pass |

The expected results were checked separately with Python's CSV reader and decimal arithmetic. The browser test verifies the rendered result, downloaded JSON report, absence of external requests, and fit at a phone viewport. It verifies the source file's SHA-256 before and after each run.

Run from the repository root:

```sh
curl -fL https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/state/totals/NST-EST2024-ALLDATA.csv -o /tmp/NST-EST2024-ALLDATA.csv
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/census-integer-e2e.cjs . /tmp/NST-EST2024-ALLDATA.csv
```
