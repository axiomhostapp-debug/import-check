# Importing a headerless NOAA station export

Not every legitimate CSV begins with column names. NOAA's Global Historical
Climatology Network Daily (GHCN-Daily) station files contain an observation on
each line, without a header. Import Check expects the first record to name
the columns so its rules can refer to exact names.

## Source and independent check

Downloaded December 30, 2026 UTC:

- [Station ACW00011604 (gzip)](https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_station/ACW00011604.csv.gz)
- [NOAA's station-file field definitions](https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_station/readme-by_station.txt)

The decompressed station file was unchanged when tested. Python's CSV reader
independently counted 1,231 element-day records, each with eight fields. The
first record is an observation, with empty measurement and quality flags and
empty observation time, not a header. The archive is updated by NOAA and a
later download may differ.

| File | SHA-256 |
| --- | --- |
| Downloaded gzip | `1aa8af7ae886a7de93a811807059a5240580404caf7d420e50a4cd5941483e7f` |
| Decompressed original | `200efb9b8a7c4ebfc530e9a4726a6b8d6b132fb0bb3551e5aa6dcf136910f6c9` |
| Field definitions | `5b5bbbe20b24d54448a69a521e86b684004f8bf29b412f08c20fb1149bac725a` |
| Header-added control | `894f08cfbced9939ed2d0d06ae0ded6a2445b702e2a3f6c6438a717deb1f99a4` |

## Browser results

Tested against commit `5681bd099e57a497d7696a33ee5653b50ee11ddd` in headless Chromium, repeated December 31:

| Input | Selected rule | Observed result |
| --- | --- | --- |
| Original NOAA CSV | None | Rejected: `Current CSV: Every header must have a name.` |
| Original NOAA CSV | Require `station_id` | Same rejection |
| Header-added control | None | PASS; 1,231 rows, eight columns, zero issues |
| Header-added control | Require `station_id` | PASS; 1,231 rows, eight columns, zero issues |
| Normally headed USGS all-day export (captured Dec 29) | None | PASS; 195 rows, 22 columns, zero issues |

The exported JSON for the NOAA control matched the on-screen row and column
counts and issue count. There were no external requests or page errors.
All 28 existing unit and worker tests passed.

The original NOAA file was rejected rather than silently losing its first
observation. This is an input-format limitation of Import Check, not an error
in NOAA's data. A PASS with empty rules is a structure check, not a scientific
validation of the measurements.

## Prepare a separate copy

After reviewing NOAA's ordered field definitions, assign explicit local names
to the eight columns. In this example, the following Python command
decompresses the downloaded archive, checks the record width, and creates a
separate copy. It does not rewrite or reorder any observation bytes.

```python
import csv
import gzip
import io
from pathlib import Path

source = gzip.decompress(Path("ACW00011604.csv.gz").read_bytes())
rows = list(csv.reader(io.StringIO(source.decode("utf-8"), newline="")))
assert rows and all(len(row) == 8 for row in rows)

header = b"station_id,date,element,data_value,m_flag,q_flag,s_flag,obs_time\n"
target = Path("station-with-header.csv")
with target.open("xb") as out:
    out.write(header + source)

assert target.read_bytes()[len(header):] == source
print(len(rows), "observations preserved")
```

Select the new file with comma as the delimiter, run preflight, and compare
the parsed count against the documented eight fields. Add only the validation
rules that match the intended use; NOAA's date field is `YYYYMMDD`, not the
default ISO date format. The station ID alone is not a unique observation key.

The source files are not bundled in the repository. No automatic header
guessing, parser changes, or release changes were made for this case.
