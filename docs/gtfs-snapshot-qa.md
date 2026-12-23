# GTFS snapshot comparison: a unique key is not always a stable key

A schedule importer needs two different checks: whether identifiers are unique in each file, and whether those identifiers still refer to the same entity in a later export. Import Check can test the first and compare exact keys; it cannot infer a semantic match across regenerated IDs.

This example uses two unchanged Metro-North Railroad GTFS schedule archives recorded by the [Mobility Database](https://mobilitydatabase.org/feeds/gtfs/mdb-524). It is a regression check for [Import Check v0.1.0](https://github.com/axiomhostapp-debug/import-check/releases/tag/v0.1.0), not a judgment about the railroad's service quality.

## Reproduce

Download the two original archives, then extract the CSV-formatted files without modifying their contents:

- [2026-12-15 UTC snapshot](https://files.mobilitydatabase.org/mdb-524/mdb-524-202612150152/mdb-524-202612150152.zip) — SHA-256 `2faba359a3ff19e1bcb04317517c7a0f22804328f803ae8f9fbaa18ad4484195`.
- [2026-12-22 UTC snapshot](https://files.mobilitydatabase.org/mdb-524/mdb-524-202612220158/mdb-524-202612220158.zip) — SHA-256 `0786d3899b72abcfdf7b454f8f11eb39544a34d53ecb9afa06ef54630e571a62`.

Run the app locally as described in the [README](../README.md). If the browser's file picker only shows CSV files, copy each selected GTFS file to a filename ending in `.csv`; do not re-save it in a spreadsheet. Select the older file as baseline and the newer file as current, use comma delimiter, enter the indicated key fields one per line, and run preflight. Leave comparison columns unrestricted. Download the JSON report.

| File | Key | Old rows | New rows | Added keys | Removed keys | Changed rows | Unchanged rows |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `trips.txt` | `trip_id` | 26,134 | 23,772 | 23,772 | 26,134 | 0 | 0 |
| `calendar_dates.txt` | `service_id`, `date` | 1,704 | 1,577 | 374 | 501 | 0 | 1,203 |
| `stops.txt` | `stop_id` | 114 | 114 | 0 | 0 | 0 | 114 |

Negative control: run the calendar comparison again with only `service_id`; comparison is blocked with duplicate-key issues. A composite key is needed here.

### Independent check

Run this Python script against directories named `old` and `new` containing the extracted original files. It uses Python's CSV parser, not Import Check's JavaScript implementation.

```python
import csv
from pathlib import Path

def load(path, columns):
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        rows = list(reader)
        index = {tuple(row[c] for c in columns): row for row in rows}
        assert len(rows) == len(index)
        assert all(all(key) for key in index)
        return reader.fieldnames, index

for file, keys in [
    ("trips.txt", ("trip_id",)),
    ("calendar_dates.txt", ("service_id", "date")),
    ("stops.txt", ("stop_id",)),
]:
    h1, a = load(Path("old") / file, keys)
    h2, b = load(Path("new") / file, keys)
    assert h1 == h2
    common = a.keys() & b.keys()
    changed = sum(a[k] != b[k] for k in common)
    print(file, len(a), len(b), len(b.keys() - a.keys()),
          len(a.keys() - b.keys()), changed, len(common) - changed)
```

## What the result means

The two trip tables have disjoint ID sets (49,906 added/removed keys in total). That does **not** establish that 49,906 train services changed, were introduced, or were canceled. Different feed versions can assign different IDs and cover different date windows. Do not use this report as a service-change count without a separate, domain-specific trip mapping.

In contrast, the stop records matched exactly by `stop_id`. For calendar exceptions, the compound identity `service_id + date` lets the tool match existing rows and flag new or missing keys. These results illustrate why the import policy needs a stable, documented business identity rather than merely a unique column. See the [GTFS schedule reference](https://gtfs.org/documentation/schedule/reference/) and [best practices](https://gtfs.org/documentation/schedule/schedule-best-practices/).

Verified on December 23, 2026: local Chromium UI, original archive files, independent Python comparison of every key and changed field, exported JSON matching all three expected results, duplicate-key negative control, zero page errors or external browser requests, and all 27 unit/worker tests passing. The tested runtime files match the released v0.1.0 blobs. No source data is bundled in this repository.
