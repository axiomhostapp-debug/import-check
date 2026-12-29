# Parsed column count: Census tract relationship export

A structural pass with empty rules does not demonstrate that the intended
columns were parsed. This matters when a spreadsheet or GIS import expects a
specific schema.

## Input and independent check

- Source: U.S. Census Bureau, [2020-to-2010 Census tract relationship file, New York](https://www2.census.gov/geo/docs/maps-data/data/rel2020/tract/tab20_tract20_tract10_st36.txt), downloaded December 29, 2026.
- Original filename: `tab20_tract20_tract10_st36.txt`, 974,273 bytes, SHA-256
  `ef1c2bdf996f9b41d2bc428960db6585cfdbbdd5f6a09e808b1021a813ec0aa9`.
- Independent Python CSV parsing with UTF-8 BOM handling and pipe separator
  found 6,818 data records, each with 16 columns including `GEOID_TRACT_20`.
  Parsing with comma instead yielded one field per record. The source itself
  was not changed. A separate comma-delimited conversion is used only as a
  control, not presented as an original Census CSV.

## Browser results

With the default comma delimiter and no key, required, or column rules,
both the original pipe file and the converted control returned the same
validation summary and report before this change: 6,818 rows, zero issues, PASS.
The original parsed as one column, the conversion as 16. Requiring
`GEOID_TRACT_20` correctly rejected the original with a missing-column error.

The current export summary now shows **1 parsed column** for the unconverted
file, **16 parsed columns** for the conversion, and the exported version 1
report includes `validation.columnCount`. A genuine single-column control
containing pipe characters still passes and reports one column. A structural
pass is still a structural pass, not proof of schema validity. No separator
guessing, new parsing mode, header disclosure in the JSON report, or change
to rule evaluation has been introduced.

## Reproduce

Download the exact original from the Census link above. Check its hash; if
it changes, independently recalculate the expected dimensions before using
this fixed regression case. Convert a copy using Python, without editing the
original:

```python
import csv
with open("tab20_tract20_tract10_st36.txt", encoding="utf-8-sig", newline="") as source:
    records = list(csv.reader(source, delimiter="|"))
assert len(records) - 1 == 6818
assert {len(record) for record in records} == {16}
with open("derived.csv", "w", encoding="utf-8", newline="") as out:
    csv.writer(out).writerows(records)
```

Run with Playwright and a provisioned Chromium executable where needed:

```sh
node tests/parsed-width-e2e.cjs . tab20_tract20_tract10_st36.txt derived.csv
```

Set `CHROMIUM_PATH` to an alternate Chromium executable if needed. The
harness checks the rendered result, downloaded JSON, required-column failure,
single-column control, mobile width, unchanged original hash, and absence of
external requests or page exceptions. The original data is not bundled.

An additional unchanged public comma-delimited USGS [daily earthquake feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.csv) was checked in Chromium on December 29, 2026. Independent Python parsing counted 195 rows and 22 columns; the report matched both, with zero structural issues. SHA-256: `939a9ed24ebe979b9a95bff0aa03a37c245a586746806668790c30c4d3943007`. The feed changes regularly, so these numbers describe that snapshot only. To repeat the optional control, append the CSV path and a JSON path containing independently calculated `rowCount`, `columnCount` and `sha256` after the argument `after`.

Users who expect a specific schema should still supply exact required column
names and convert pipe-delimited exports to a supported separator before import.
