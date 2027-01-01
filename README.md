# Import Check

Catch import mistakes before an export reaches your inventory or operations system.
Choose a CSV, apply a reusable rules file, and optionally compare it with yesterday's
export by stable keys. Row order does not count as a change.

## Run locally

No install, account, API key or build step is needed. Python serves static files only:

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory .
```

Open `http://127.0.0.1:8080/`. Modern browsers support the native JavaScript modules.
CSV contents stay in browser memory. The app has no upload endpoint, analytics,
external libraries, fonts, remote scripts, cookies or local-storage persistence.
Closing/reloading the page discards the current session. Download rules to reuse them.
Downloaded reports can contain original cell values and filenames: review before sharing.

## Workflow

1. Select the current UTF-8 CSV with a header row and its delimiter (comma, semicolon or tab). If a source has no headers, add the documented column names to a separate copy first. [See the NOAA station example](docs/noaa-headerless-csv-qa.md).
2. Enter exact key and required column names, one per line. Composite keys are supported.
3. Optionally configure column rules in the JSON editor or import a saved rules file.
4. Select a baseline export to compare additions, removals and changed values.
5. Run preflight. Fix reported physical line/column problems in the source export.
6. Export the complete JSON report. The screen shows at most 100 entries per section.

PASS means the current file satisfies the selected rules, not that an external system
will accept it. Baseline comparison has a separate result. Missing or duplicate keys
block comparison rather than guessing matches. A schema mismatch blocks comparison;
column order differences alone do not. Empty rules check CSV structure only. The current-export summary and JSON report expose the parsed column count; compare it with the intended schema. A valid one-column file is not automatically an error. [See the Census delimiter QA case](docs/parsed-column-count-qa.md). For annual relationship files with valid isolated records, [see the county adjacency QA case](docs/county-adjacency-grain-qa.md).

## Rules

```json
{
  "version": 1,
  "key": ["sku"],
  "required": ["sku", "name", "quantity"],
  "columns": {
    "quantity": {"type": "integer", "min": 0},
    "price": {"type": "number", "min": 0},
    "status": {"type": "string", "enum": ["active", "discontinued"]},
    "updated": {"type": "date"}
  }
}
```

Supported types: string, finite number, safe integer and strict calendar date
`YYYY-MM-DD`. Numeric min/max bounds and exact string enums are supported. Optional
blank values skip type checks; add them to `required` to disallow blanks. Unknown
rule options and missing referenced columns fail closed. Keys and comparisons use
exact cell strings, preserving leading zeros, case and whitespace. Whitespace-only
keys/required fields are treated as missing. No automatic cleanup rewrites your data.
Integer rules accept decimal and scientific notation for exact whole values
(e.g. `1.0`, `1e3`, `100e-2`). They reject a nonzero fractional part even if
JavaScript would round it to an integer. Number rules remain approximate.

### Optional unique values

To reject duplicate populated values in a column without making it an identity
key, add `"unique": true` to that column's rule. For example, keep the airport
`id` as the comparison key and use `{"iata_code":{"type":"string","unique":true}}`
in Column rules (JSON). Blank and whitespace-only values are ignored unless
the column is also required. Values are compared as exact text, so leading
zeros and case remain significant. Duplicate reports point to the first occurrence.
Use the rule only when your destination expects populated values to be unique.

### Mixed date exports

Date rules are ISO-only unless explicitly configured. For a column that intentionally
uses either ISO or U.S. month-first dates, use this in Column rules (JSON):

```json
{"publication_date": {"type":"date","formats":["YYYY-MM-DD","M/D/YYYY"]}}
```

`M/D/YYYY` accepts one or two digits for month and day (including `07/09/2023`),
always month first. The tool checks the calendar date without guessing a locale,
changing the source text, or treating equivalent text forms as equal in comparisons.
Formats are preserved in the existing version 1 rules file.

## Focused comparison

Optionally enter exact column names in “Compare only these columns”, one per line.
For example, `Unit Price` filters out date-only changes in monthly price lists.
Leave it blank to compare all columns, as older saved rules do. Saved JSON rules
may include `"compare": ["Unit Price"]`; omitted means all columns, while an empty
array is rejected to avoid accidentally comparing nothing.

This only filters changed-value comparisons. Added/removed rows, mismatched column
sets, ambiguous keys and every validation rule remain active. “Unchanged” means
unchanged **within the selected scope**, not byte-identical rows. The report includes
`comparedColumns` and `comparisonScope` alongside the saved rules.

## Verification

```sh
npm test
node tests/public-data.mjs /path/to/original-public-exports
```

Unit tests use small internal cases for boundary behavior. Release checks separately
use original USDA FoodData Central and OurAirports exports sourced by an independent
research worker, not generated CSV documents. See `docs/public-data-results.json` and
the release provenance notes. Public files are not bundled into this repository. The [large duplicate-key browser check](docs/usda-large-key-qa.md) shows that the full report survives more than 155,000 key issues on an original USDA export.

### Real-data example: monthly price changes

Download the full numeric CSVs from Oregon OLCC's [current-month page](https://www.oregon.gov/olcc/liquorstores/pages/current_month_productandpricing.aspx) and [next-month page](https://www.oregon.gov/olcc/liquorstores/pages/next_month_productandpricing.aspx). Use the older file as the baseline and the newer one as the current export. Enter `Item Code` as the key, `Description` as the required column, and `Unit Price` under “Compare only these columns.” Run preflight.

The Firefox test used the original November and December 2026 exports:

| Effective date | Rows | SHA-256 |
| --- | ---: | --- |
| 2026-11-01 | 3,654 | `c37b2e35a3151481a1da12ddb3a4e1ecb678eb68f9f827190001e15c753585ec` |
| 2026-12-01 | 3,651 | `8ac194fc24a3910355c0cd9c20a1572a1430b0796a30344ba84fc2bf10e8650b` |

The report showed **211 price changes, 2 additions, 5 removals, and 3,438 shared items with unchanged prices**. For example, `0140B` went from $14.95 to $19.95 and `0120B` went from $18.95 to $16.95. With the column filter cleared, all 3,649 shared rows show as changed because their effective date changed. The download pages roll forward monthly; check the dates and hashes before expecting these exact totals. Oregon's separate price-change report also tracks catalog events beyond price changes, so its totals need not match.

### Real-data example: choosing a composite key

[Compare two official INSEE commune registers](docs/insee-composite-key.md) to see why a commune code alone can give ambiguous matches and how to isolate name changes.

### Real-data example: inspection records and business identifiers

[NYC restaurant inspection records](docs/dohmh-inspection-grain-qa.md) show why a business identifier is not necessarily a row key. Chromium testing of a 226-row sample reported 204 current-file duplicate-key findings; a deliberately grouped 22-establishment summary matched unchanged after reordering.

### Real-data example: stable identifiers across schedule exports

[Metro-North GTFS snapshot comparison](docs/gtfs-snapshot-qa.md) shows how unique trip IDs can be disjoint between exports and why that result alone does not establish changes in train service.

## Limits

- UTF-8 only, maximum 20 MiB per file and 200,000 data rows. No XLSX/PDF, locale
  number parsing, currency conversion, fuzzy matching, regex rules or SQL execution.
- CSV quotes must be valid; duplicate/blank headers and ragged rows are rejected.
  Empty trailing rows are not silently discarded. Header spelling is exact.
- Parsing, validation and comparison run in a dedicated local Web Worker. Changing
  inputs or clearing the workspace terminates the active worker. Files are still
  processed entirely in memory; there is no streaming or crash recovery.
- The screen limits preview size, not total issue/report size. Large reports may
  consume substantial memory. Numeric rules use IEEE-754 numbers, not decimal money.
- No import is performed. There is no database connector, scheduled monitoring,
  cloud sync, billing, multi-user storage or guarantee of destination compatibility.
- Date rules reject any format not explicitly allowed;
  a rule failure is not proof that the publisher's data is wrong.

## Layout

`core.js` is a reusable pure-JavaScript parser/validator/diff engine. `app.js` handles
browser files, stale-result invalidation and report downloads. `index.html` and
`styles.css` provide the local interface. Core functions also run in Node.js.

## License

Provided for code review. No open-source license is granted.

### Headers with line breaks

Open **Pick exact names from your CSV** after choosing a current export. Select
an original header and add it to the key, required fields, or comparison scope.
Headers are shown as quoted strings: `\n` marks a line break, not a replacement
character in the source. Selecting a multiline name switches the three name
fields to JSON arrays so the exact value survives editing and rule-file downloads.
Existing one-name-per-line entry still works for ordinary headers. Imported rules
with multiline names also work before files are selected. To return to line-based
editing, remove multiline names first. The picker reads headers only; run preflight
to validate the whole export. No source file is changed or uploaded.
