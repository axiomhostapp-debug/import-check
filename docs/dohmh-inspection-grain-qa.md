# NYC restaurant inspections: choose the grain before choosing the key

An importer may receive multiple rows for the same business because the source lists observations or citations rather than one record per business. Treating a business identifier as a row key can cause an import to overwrite legitimate records. This check uses real restaurant inspection data to show why a duplicate-key finding should block comparison rather than silently collapse rows.

## Source and scope

The [NYC DOHMH dataset](https://data.cityofnewyork.us/d/43nn-pn8j) covers active establishments and a rolling inspection history. The data includes citations, inspections without violations, and establishments not yet inspected, represented by an inspection date of January 1, 1900. These are different types of source records.

The live city export was unavailable during testing, so the test uses the [October 16, 2026 archive documented by SpatialWorkflow](https://www.spatialworkflow.io/inspection-data-survivorship-explained/). The archive contains 296,514 data rows and 31,531 distinct CAMIS values; its record date is October 15, 2026.

Download the [original compressed archive](https://data.spatialworkflow.io/nyc-restaurant-inspections-2026-10-16-v2.csv.xz). SHA-256: `8ceca489dff2fd48b427ce4f4036df2f6f8f0696a2ee13f9db7b7b6822f695b2`. Keep the source unchanged.

The full archive exceeds Import Check's 200,000-row limit. The following bounded test uses all rows for 22 selected establishment identifiers and five original columns. It does not select names, addresses, or contact information.

## Prepare the comparison files

Run the Python script in the directory containing the downloaded archive (requires pandas). It selects the first 20 lexical CAMIS values, the most frequent CAMIS, the lowest CAMIS with a 1900 sentinel, and the lowest CAMIS with a no-violation record not already selected. Ties are resolved lexically. All matching source rows are retained. The two raw files differ only in row order; the summary files explicitly change the grain to one row per CAMIS and likewise differ only in row order.

```python
import hashlib
from pathlib import Path

import pandas as pd

source = Path("nyc-restaurant-inspections-2026-10-16-v2.csv.xz")
assert hashlib.sha256(source.read_bytes()).hexdigest() == (
    "8ceca489dff2fd48b427ce4f4036df2f6f8f0696a2ee13f9db7b7b6822f695b2"
)
cols = ["CAMIS", "INSPECTION DATE", "INSPECTION TYPE", "ACTION", "VIOLATION CODE"]
df = pd.read_csv(source, dtype=str, keep_default_na=False, usecols=cols)
counts = df.CAMIS.value_counts()
assert len(df) == 296514 and len(counts) == 31531

selected = set(sorted(counts.index)[:20])
selected.add(min(counts[counts == counts.max()].index))
selected.add(min(df.loc[df["INSPECTION DATE"].eq("01/01/1900"), "CAMIS"]))
no_violation = df.ACTION.str.contains("No violations", case=False, regex=False)
selected.add(min(set(df.loc[no_violation, "CAMIS"]) - selected))
raw = df.loc[df.CAMIS.isin(selected), cols].copy()
assert len(selected) == 22 and len(raw) == 226
assert (raw.CAMIS.value_counts() > 1).sum() == 15

raw.to_csv("raw.csv", index=False)
raw.iloc[::-1].to_csv("raw-reversed.csv", index=False)

citation = raw["VIOLATION CODE"].ne("")
no_violation = raw.ACTION.str.contains("No violations", case=False, regex=False)
sentinel = raw["INSPECTION DATE"].eq("01/01/1900")
assert not (sentinel & no_violation).any()
assert not (citation & (sentinel | no_violation)).any()
raw["citation_rows"] = citation.astype(int)
raw["no_violation_rows"] = no_violation.astype(int)
raw["uninspected_rows"] = sentinel.astype(int)
raw["other_rows"] = (~(citation | no_violation | sentinel)).astype(int)
metrics = ["citation_rows", "no_violation_rows", "uninspected_rows", "other_rows"]
summary = raw.groupby("CAMIS", sort=True)[metrics].sum().reset_index()
assert len(summary) == 22 and summary[metrics].sum().tolist() == [217, 2, 7, 0]
summary.to_csv("permit-summary.csv", index=False)
summary.iloc[::-1].to_csv("permit-summary-reversed.csv", index=False)
```

## Run Import Check

Start [Import Check v0.1.0](https://github.com/axiomhostapp-debug/import-check/releases/tag/v0.1.0) locally as described in the [README](../README.md). Set the delimiter to comma and choose `CAMIS` as the key. Leave additional rules and comparison filters empty. Use each original file as baseline and its reversed counterpart as current. Clear the workspace between runs, and download the JSON report for each.

| Input pair | Current rows | Current duplicate-key findings | Comparison | Comparison issues | Unchanged |
| --- | ---: | ---: | --- | ---: | ---: |
| Raw / reversed raw | 226 | 204 | Blocked | 408 | Not reported |
| Summary / reversed summary | 22 | 0 | Comparable | 0 | 22 |

The raw file has 15 groups with repeated CAMIS values and 204 occurrences beyond the first row for each key. The comparison reports those issues in both files. It does not infer an added, removed, or changed row. The summary comparison has no additions, removals or changes.

The summary counts 217 rows containing citation codes, 2 no-violation observations, 7 sentinel observations and no other rows in this sample. These are counts of source rows, **not** counts of actual inspections, unique violations, closures, or businesses that are currently open. A one-row-per-establishment summary is suitable only when the destination explicitly calls for that grain. Do not use it as a substitute for detailed inspection history.

## Verification

Tested December 27, 2026, using the released runtime blobs (v0.1.0, commit `04d8db1370fa5aad898f877cee144aabb55b8a85`) and Chromium 143. Both downloaded JSON reports matched independent Python expectations, including all 204 current duplicate-key findings and all 408 comparison issues. No browser page errors or external requests were observed. The existing 27 unit and worker tests passed. No dataset or establishment records are bundled in this repository.
