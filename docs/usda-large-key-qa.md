# Report large sets of duplicate keys without crashing

A column can look like an identifier and still repeat across records. In the USDA Foundation Foods export, `nutrient_id` identifies a nutrient, not a food-nutrient record. Import Check previously stopped with “Maximum call stack size exceeded” when too many rows shared the selected key. Now the browser shows the first 100 issues and includes the full list in the JSON report.

The regression uses the unchanged `food_nutrient.csv` member of the [USDA April 2025 Foundation Foods archive](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2025-04-24.zip). The test checks both the wrong key and the record ID without modifying the source.

| Key | Distinct values | Expected report |
| --- | ---: | --- |
| `nutrient_id` | 228 | 155,015 duplicate rows, first on line 15 and last on line 155,244 |
| `id` | 155,243 | All 155,243 rows pass |

Counts and line numbers were checked independently with Python's CSV reader. The browser test checks the on-screen result, download, and source SHA-256. The original dataset is not bundled.

```sh
curl -fL https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2025-04-24.zip -o /tmp/foundation-foods.zip
unzip -p /tmp/foundation-foods.zip FoodData_Central_foundation_food_csv_2025-04-24/food_nutrient.csv > /tmp/food_nutrient.csv
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/usda-large-key-e2e.cjs . /tmp/food_nutrient.csv
```
