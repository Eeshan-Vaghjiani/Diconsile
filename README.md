# Diconsile

**[Open Diconsile](https://eeshan-vaghjiani.github.io/Diconsile/)** · [Example ledger](public/examples/Diconsile-File-1.xlsx) · [Example statement](public/examples/Diconsile-File-2.xlsx)

Diconsile compares two spreadsheets in your browser. Find the records missing from a ledger, check amount discrepancies and download a combined workbook in the column order of your choice. No account, server-side processing or installation is required.

![The Diconsile import screen with two file targets and matching controls](docs/import.png)

## Reconcile two files

1. Drop an XLSX, XLS or CSV file into each panel, or choose **Use sample data**. The two fictional example files have nine records each, eight in common and ten distinct clients.
2. Check each worksheet and header row. Enter `0` if the data has no headings. The preview shows up to ten non-empty records and highlights your selected columns.
3. Check the suggested amount and identifier columns independently. Use **More columns & formats** to include additional fields in the comparison view or specify a decimal separator.
4. Choose a matching mode, tolerance and main document. Click **Reconcile**.
5. Check **Missing from Main**, **Amount Discrepancies**, **Duplicates** and any **Invalid rows**. Use the **Review** column to keep either candidate or both. Scroll horizontally for more fields.
6. Check **Combined Records → Map File …** before exporting. Map differently named secondary fields to the main schema; unmapped fields on additions are left blank.

![Diconsile sample results: 80 percent reconciled with one record exclusive to each file](docs/results.png)

### Matching rules

| Mode                | Comparison                                                                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Amount only         | Pairs amounts once, independently of their row order. Repeated amounts and competing tolerance candidates are marked for review.                                        |
| Identifier + amount | Groups by an identifier such as an account, client or invoice. Unpaired amounts within a group become discrepancy pairs before any remaining rows are marked exclusive. |
| Custom              | Uses the selected identifier, if present, and each additional column pair as a composite key. Amounts are compared within each group.                                   |

Identifiers are Unicode-normalized, case-insensitive and insensitive to leading, trailing and repeated whitespace. Grouping uses maps; a sorted sweep pairs amounts within the inclusive tolerance without reusing a row. Where more than one pairing is possible, the sweep prioritizes the earliest feasible amounts in ascending order. Ties use source row order. Repeated keys are flagged rather than removed.

Amounts use scaled `BigInt` arithmetic with up to six fractional digits. **Exact match** is the default. Other tolerances are `0.01`, `0.05`, `0.10`, `1.00` or a non-negative custom value. Grouping separators, currency marks, negatives in parentheses and decimal commas are supported. A string like `1,234` is ambiguous: choose a period for `1234` or a comma for `1.234`. Blank amounts, invalid amounts and missing required identifiers do not match. Totals include parseable amounts even if another field is invalid.

### Main file and review decisions

The main file determines the target schema and the direction of additions. With File 1 as main, **Missing from Main** lists File 2's exclusive records. Swapping the main file reverses the recommendation and the sign of the net difference, while retaining decisions by original file number. Files on disk are never modified.

The **Matched** view includes proposed amount matches. Only unambiguous or confirmed matches contribute to the percentage:

`confirmed matches / (File 1 rows + File 2 rows − confirmed matches) × 100`

The examples give `8 / (9 + 9 − 8) = 80%`. The combined view keeps both sides of unresolved pairs. Choosing **Keep both** preserves two independent records. A confirmed amount discrepancy remains a discrepancy in the audit report. A repeated key with no partner remains a separate row.

### Downloads

- **Complete workbook**: Summary, Matched, Only in File 1, Only in File 2, Amount Discrepancies, Duplicates and Combined Records, plus Invalid rows when applicable. Report sheets include filters, frozen headings, source references, numeric amounts and totals where applicable.
- **Missing, matched or discrepancy workbooks**: individual views without the rest of the report.
- **Combined records**: the union with source and review columns. Unresolved candidates and invalid rows are visible.
- **Updated main document**: a new, values-only worksheet in main-column order, without report metadata or totals. Resolve pending pairs first. Invalid main rows are retained; invalid secondary rows are excluded. Unmapped secondary data is not added.
- **CSV and Copy**: use the current table's search, filters and sort order across pages. Excel exports cover the full relevant view.

## Privacy

Your files are processed locally on your device. Nothing is uploaded or stored.

GitHub Pages serves static app assets and, on request, the two bundled examples. Parsing, comparisons and Excel generation run in browser workers. The app has no analytics, file-upload endpoint or financial-data persistence. Refresh or reset to release session data. Only the appearance preference uses local storage. Copies and downloads you explicitly create remain on your device.

Spreadsheet text is rendered as text. Diconsile does not run macros or formulas. Excel exports use explicit string cells for untrusted text, and CSV/clipboard exports prefix formula-like strings with an apostrophe.

## Development

Use Node.js 24 and npm. The SheetJS tarball is pinned to the official distribution; `npm ci` verifies lockfile integrity.

```sh
git clone https://github.com/Eeshan-Vaghjiani/Diconsile.git
cd Diconsile
npm ci
npx playwright install chromium
npm run dev
```

Visit `http://localhost:5173/Diconsile/`. Vite prints the exact URL at startup.

| Command           | Purpose                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `npm run lint`    | ESLint and React hook checks                                                                   |
| `npm run format`  | Prettier                                                                                       |
| `npm test`        | Vitest: import, precision, pairing, decisions, direction, union and workbook round trips       |
| `npm run build`   | Strict TypeScript check and production bundle in `dist/`                                       |
| `npm run preview` | Serve the production bundle locally                                                            |
| `npm run e2e`     | Playwright desktop and mobile Chromium tests against the production build; run the build first |

For live verification, set `DICONSILE_URL` to the deployed URL including the trailing slash before running `npm run e2e`. Set `CAPTURE_DOCS=1` for the desktop tests to refresh the screenshots.

The application uses React, TypeScript, Vite and Lucide. `src/App.tsx` owns the in-memory session, `src/components/` holds the interface, `src/core/` contains spreadsheet and reconciliation logic, and `src/worker.ts` runs the heavy tasks. Tests live in `tests/`.

### Deployment

The project base is `/Diconsile/` in `vite.config.ts`. In GitHub **Settings → Pages**, select **GitHub Actions** as the publishing source. Each push to `main` runs [the Pages workflow](.github/workflows/deploy.yml): install locked dependencies, lint, run unit tests, type-check, build, run Playwright, upload `dist/` and deploy the successful artifact. A manual run is also available in Actions. No deployment token needs to be added to the repository.

## Limits

- Use one worksheet from each workbook. Import limits per file: 25 MiB, 100,000 non-empty rows, 512 columns and 2 million cells across sheet rectangles. Browser memory and workbook complexity may impose lower practical limits.
- Password-protected workbooks are unsupported. Exports do not replicate original macros, formulas, workbook styling, merged cells, prefixes above the header or other sheets. Recalculate and save formulas in Excel before importing so their cached values are current.
- Compare one currency at a time. There is no exchange-rate conversion. Different detected currency labels block reconciliation. Unmarked amounts are assumed to share a unit; symbols such as `$` are not reliable country identifiers.
- Text dates and identifiers must be comparable across files. Excel dates are read as ISO values. Excel itself limits numeric precision; use text for long account numbers. Exact financial results exceeding Excel's 15 significant digits are exported as text.
- These are one-to-one matches, not split payments, fuzzy name matches or many-to-one allocations. Review suggestions, totals and mappings before using a generated file.

## Credits and licences

Runtime licence texts are distributed in [public/licenses](public/licenses/).

| Library                                                                                                                  | Purpose               | Licence                             |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------- | ----------------------------------- |
| [React, React DOM and Scheduler](https://github.com/facebook/react)                                                      | Interface             | MIT                                 |
| [SheetJS CE](https://docs.sheetjs.com/)                                                                                  | XLS and XLSX input    | Apache-2.0                          |
| [Papa Parse](https://www.papaparse.com/)                                                                                 | CSV input             | MIT                                 |
| [write-excel-file](https://gitlab.com/catamphetamine/write-excel-file) and [fflate](https://github.com/101arrowz/fflate) | Formatted XLSX output | MIT                                 |
| [Lucide React](https://lucide.dev/)                                                                                      | Interface icons       | ISC and MIT (Feather-derived icons) |
| [QuickLiquid](https://github.com/amarnath3003/quickLiquid)                                                               | Main-file lens        | MIT                                 |

The main-file selector uses `quick-liquid/core` for a small refractive lens in Chromium, with CSS frost and rim lighting where SVG backdrop displacement is unavailable. Tables use solid backgrounds. The logo, spreadsheet illustration and background are original SVGs.

### Glass implementation review

The five reference projects were reviewed on 13 December 2026. All five declared MIT licences. The dates below are repository push dates at review time, not release guarantees.

| Reference                                                                         | Last push  | Implementation and compatibility                                                                             |
| --------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react)             | 2025-06-13 | Shader-generated displacement maps and SVG filters; partial Safari and Firefox support.                      |
| [numbing/apple-liquid-glass-ui](https://github.com/numbing/apple-liquid-glass-ui) | 2025-11-25 | Broad React and CSS toolkit using backdrop blur and saturation.                                              |
| [0kzh/glisse](https://github.com/0kzh/glisse)                                     | 2026-12-01 | React control suite with CSS surfaces and specialized lens rendering, including browser-specific fallbacks.  |
| [iyinchao/liquid-glass-studio](https://github.com/iyinchao/liquid-glass-studio)   | 2026-12-11 | WebGL2/WebGPU shader playground requiring a graphics renderer.                                               |
| [amarnath3003/quickLiquid](https://github.com/amarnath3003/quickLiquid)           | 2026-12-04 | Selected: standalone engine, precomputed refraction maps, automatic CSS fallback and reduced-motion support. |
