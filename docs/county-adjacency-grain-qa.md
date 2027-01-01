# Comparing county adjacency without losing isolated counties

A geography analyst importing annual county-to-county relationships has two
different kinds of records to preserve: edges and counties with no listed
neighbor. A blank neighbor identifier is not a usable edge key, but the
county itself still belongs in the inventory. A zero-length edge is also
valid: the counties can touch at a point.

## Source and independent check

On January 1, 2027 UTC, both original pipe-delimited Census Bureau files were
downloaded without edits:

- [2025 county adjacency file](https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2025.txt)
- [2026 county adjacency file](https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2026.txt)
- [2026 file layout and relationship notes](https://www.census.gov/geographies/reference-files/2026/geo/county-adjacency.html)

| Original file | SHA-256 |
| --- | --- |
| 2025 | `8233d2aed342f62eb02bae9f9002ad1d8fc6bd82d739185eba8bad832bf8fc87` |
| 2026 | `a8ad0d26f5a17deebcc2907633a70dfaf73c4c953c42a74ead4748f076c22015` |

Python's CSV reader independently counted the following in each vintage:

| Check | 2025 | 2026 |
| --- | ---: | ---: |
| Data records (five fields) | 18,968 | 18,968 |
| Blank neighbor records | 10 | 10 |
| Directed edges | 18,958 | 18,958 |
| Duplicate directed keys | 0 | 0 |
| Missing reverse edges | 0 | 0 |
| Reverse length disagreements | 0 | 0 |
| Directed edges with length zero | 700 | 700 |

The ten isolated entries match across years, including St. Croix Island
(GEOID 78010). Every edge key uses two five-digit identifiers; all edge
lengths are nonnegative integers. For example, Colorado's Montezuma County
(08083) and Arizona's Apache County (04001) have both directed entries at
length zero in both downloads.

The two years have exactly the same 18,958 directed edge keys. Comparing
only Length finds 6,872 changed directed records, or 3,436 undirected
pairs, and 12,086 unchanged directed records. There are zero added or
removed keys. Autauga and Chilton Counties in Alabama (01001 and 01021)
have 52,283 meters in 2025 and 52,284 meters in 2026 in both directions.
These are changes in published measurements, not proof that a county
boundary moved.

## Browser verification

Import Check accepts comma, semicolon or tab, not pipes. The inputs below
are separately converted CSV copies, preserving the parsed cells including
the leading zeros in identifiers and quoted commas in county names.
The original text files remain unchanged.

Tested against commit `0f823fb47d7d8914cc8f414a536c448e8de33d99`
in headless Chromium on January 1:

| Input | Keys and scope | Browser result |
| --- | --- | --- |
| All records, both years | County GEOID + Neighbor GEOID; Length only | 18,968 rows, five columns, 10 missing-key issues in current; comparison blocked (20 key issues across both files) |
| Edge-only copies | Same composite key; require Length, integer minimum 0; compare Length only | PASS; 18,958 rows, five columns, no issues; 6,872 changed, 12,086 unchanged, 0 added, 0 removed |
| Isolated inventory | County GEOID; all columns | PASS; 10 rows, five columns, no issues; 10 unchanged |

The exported JSON for the edge run matched every independent Python
changed-key and before/after value, not just the counts. The isolated
inventory also compared successfully. There were no external browser
requests or page errors. All 28 existing unit and worker tests passed.

The first comparison is blocked because the chosen edge key cannot identify
all rows. That does not make the Census file invalid. Keep isolated counties
in a separate inventory instead of inventing neighbor IDs, and do not use a
positive-length filter that would discard real point contacts.

## Reproduce the preparation

Use the published field layout and a CSV writer for the separate copies.
These commands never edit the downloaded originals.

```python
import csv
from pathlib import Path

for year in (2025, 2026):
    source = Path(f"county_adjacency{year}.txt")
    with source.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter="|")
        headers = reader.fieldnames
        assert headers == [
            "County Name", "County GEOID", "Neighbor Name",
            "Neighbor GEOID", "Length"
        ]
        rows = list(reader)

    assert all(None not in r and all(v is not None for v in r.values())
               for r in rows)
    edges = [r for r in rows if r["Neighbor GEOID"] != ""]
    isolated = [r for r in rows if r["Neighbor GEOID"] == ""]
    assert len(edges) + len(isolated) == len(rows)
    assert all(r["Neighbor Name"] == r["Length"] == "" for r in isolated)

    for label, records in (
        ("all", rows), ("edges", edges), ("isolated", isolated)
    ):
        with Path(f"{label}-{year}.csv").open(
            "x", encoding="utf-8", newline=""
        ) as out:
            writer = csv.DictWriter(out, fieldnames=headers)
            writer.writeheader()
            writer.writerows(records)
```

Choose the 2026 copy as current and its 2025 counterpart as baseline.
For edges, enter County GEOID and Neighbor GEOID as separate key lines.
Require Length, add its integer/minimum-zero rule, and compare Length
only. For isolated records, use County GEOID alone. If you later need one
row per unordered pair, first verify unique directed keys, reciprocal
records and equal reciprocal lengths. A PASS does not establish that the
source's geography is correct; it establishes that the selected checks
passed on the input.

No source datasets are bundled. No parser, runtime, or release changes
were made for this case.
