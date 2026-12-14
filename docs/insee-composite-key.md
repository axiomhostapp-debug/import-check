# Comparing France's commune registers

For analysts updating address or service-area reference tables, a commune's code alone is not a unique row key in these full releases. A commune and a delegated commune can share a code. A spreadsheet lookup by code alone may silently select one of them.

Download the original CSV bundles from [INSEE 2025](https://www.insee.fr/fr/information/8377162) and [INSEE 2026](https://www.insee.fr/fr/information/8740222). Extract `v_commune_2025.csv` and `v_commune_2026.csv` without resaving them. Select 2025 as the baseline and 2026 as current. Under key columns, enter `TYPECOM` and `COM` on separate lines. Keep codes as text: leading zeroes are part of the identifier.

| Selection | Result |
|---|---|
| `COM` alone | Comparison blocked: 599 duplicate rows in the baseline and 584 in the current file |
| `TYPECOM` and `COM` | 1 added, 53 removed, 36 changed, 37,459 unchanged |
| Same key, compare only `LIBELLE` | 1 added, 53 removed, 19 changed, 37,476 unchanged |

For example, commune `30195` changes from **Peyrolles** to **Peyrolles-en-Cévennes**. Additions and removals describe records in these files, not necessarily municipalities created or abolished.

For maintainers, [the browser regression](../tests/insee-composite-key-e2e.cjs) checks the screen and downloaded reports against the unmodified source files. The expected counts were calculated independently with Python's standard CSV reader. With Playwright and Chromium available:

```sh
node tests/insee-composite-key-e2e.cjs /path/to/v_commune_2025.csv /path/to/v_commune_2026.csv
```
