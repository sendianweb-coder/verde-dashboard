# Inventory grid product search

- Checked 2026-12-15; installed `ag-grid-community` / `ag-grid-react` both 36.3.0 (npm ls / lockfile). React 19 / Vite, existing editing sheet, Community only. No dependencies, migrations, backend changes, or grid replacement.
- Approved intent: search all loaded categories by current product name OR SKU, case-insensitive, trimmed, literal partial substring. Multiple words remain one phrase (no token splitting).

## Feature matrix and evidence
| Requirement | Tier | API/module | Documentation |
| --- | --- | --- | --- |
| Name/SKU-only filtering, combined with column filters | Community | `isExternalFilterPresent`, `doesExternalFilterPass`, `ExternalFilterModule`; stable React callbacks change only with search | https://www.ag-grid.com/archive/36.3.0/react-data-grid/filter-external/ |
| Draft visibility | Community | Existing `pinnedTopRowData`, `PinnedRowModule`; provided pinned rows are not filtered | https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-pinning/ |
| Tier confirmation | Community / MIT | External Filter is included in Community | https://www.ag-grid.com/license-pricing/ |

Runnable external-filter example opened as HTML; source read in archived documentation (not interactively exercised): https://www.ag-grid.com/archive/36.3.0/examples/filter-external/external-filter/reactFunctionalTs/ . Archived docs explicitly support supplying new callback references to re-run filtering, without an imperative effect. Example includes unrelated Enterprise demo modules; this implementation uses only the Community external-filter module. Official ag-dev skill is not installed; not installed for this work.

## Architecture and safety
- `InventoryGridPage.tsx`: small labeled house Input with Search icon and Clear search action above existing tabs; memoized all-sheet persisted-product counts; workbook-wide summary, zero-match guidance; existing user/role/route-scoped page-session state for search.
- `InventoryDataGrid.tsx`: retain original body/pinned rows, stable IDs, readOnlyEdit, layout and per-category column filter state. External matcher consumes only name/SKU; no cost, brand, image, hidden-column or all-column search. Deselect filtered-out rows so hidden selections cannot be archived.
- `src/lib/inventoryGrid/search.ts`: pure matcher and one-pass counts using current page rows, including unsaved edits; exclude draft placeholders/products from counts. Existing validation, history, gallery, save/autosave, server authorization, errors, and permissions stay unchanged.
- Client-side row model retained because workbook is already fully loaded. No duplicate derived row state or requests. Existing Inter, borders, spacing and house buttons preserved.
- Commit editor before search interactions, following existing sheet-switch interaction. Search/clear disabled under the existing save lock. Do not change active category or clear column filters; empty input restores products subject to those filters. Pending drafts stay pinned; zero-match tabs remain accessible.

## Acceptance checks
- Matcher assertions: whitespace/empty, case, name/SKU substring, phrase semantics, exclusion of other fields, zero-match categories, current edited fields, drafts excluded from counts but retained by partitioning, unchanged master rows and clear restoration.
- Source wiring checks: registered module/reactive callbacks, unchanged master rowData/pinned data, scoped persistence, editor commit, busy controls, category counts and guidance, selection safety.
- Existing grid adapter/gallery/browse/column-layout, page-state, permission checks; `npm run lint && npm run build`.
- No interactive browser, keyboard, screen-reader, or production checks are claimed by static assertions/build.
