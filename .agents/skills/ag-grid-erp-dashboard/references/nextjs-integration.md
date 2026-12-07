# Next.js / React integration

Baseline: AG Grid 36.3.0. Consult the installed Next.js guides under
node_modules/next/dist/docs/ before changing application code. In this repository,
source dashboard routes and protected shared components remain unchanged unless
the user explicitly authorizes the relevant source update.

Official AG Grid sources:
- https://www.ag-grid.com/react-data-grid/getting-started/
- https://www.ag-grid.com/react-data-grid/modules/
- https://www.ag-grid.com/react-data-grid/react-hooks/
- https://www.ag-grid.com/react-data-grid/cell-editors/
- https://www.ag-grid.com/react-data-grid/cell-editing-start-stop/
- https://www.ag-grid.com/react-data-grid/value-setters/
- https://www.ag-grid.com/react-data-grid/row-selection-single-row/
- https://www.ag-grid.com/react-data-grid/undo-redo-edits/
- https://www.ag-grid.com/react-data-grid/theming-migration/
- https://www.ag-grid.com/react-data-grid/license-install/

## Boundary and packages

Fetch authorized data on the server and pass minimal serializable rows to a
Client Component. Use "use client" at that entry point. Ordinary callback props
must be created in a client parent; do not pass arbitrary functions through a
Server Component boundary. Server Functions follow Next.js's separate rules.

"use client" does **not** mean "SSR disabled". Client Components can be
prerendered. If the chosen grid integration actually fails because a module uses
browser globals during server evaluation, use a separate client-only loader:

```tsx
"use client";
import dynamic from "next/dynamic";

const ErpGrid = dynamic(() => import("./erp-grid"), {
  ssr: false,
  loading: () => <p role="status">Loading records…</p>,
});

export default ErpGrid;
```

Define ssr:false in a Client Component, not in the server page. Keep a stable
height in the loading shell to avoid a jump. Do not add this loader without a
need just because the grid is interactive.

Before an approved integration, choose a version and use npm with the existing
package-lock.json. Align ag-grid-react, ag-grid-community and any Enterprise
package to the same version. This skill does not install them automatically.

## Modules and height

For React 35.1+ the official docs provide AgGridProvider; per-grid modules and
global ModuleRegistry registration also exist. Reuse the project's established
pattern instead of registering the same feature in several ways.

The bundled starter targets 36.3.0 and provides only the client row model, its
text/number filters, and text/number/select editors. In 36.x call
`enableDevValidations()` in development before grid creation; do not assume it is
included in AllCommunityModule. For older versions read matching docs.

A definite height such as 480px works without depending on an unspecified parent
height. A flex layout needs a complete definite-height chain plus min-height:0
where appropriate; height:100% alone is insufficient.

## 36.x editing and selection notes

- Custom React cell editors are controlled components: read `value`, report
  changes with `onValueChange`, and call `stopEditing` for Enter. The edited
  value is committed when editing stops. `forwardRef` plus `ICellEditor.getValue`
  is not the 36.x React contract.
- Row selection uses the object form, for example
  `{ mode: "singleRow", checkboxes: false, enableClickSelection: true }`, and
  needs `RowSelectionModule`. Use `isRowSelectable` to exclude synthetic draft
  rows.
- `cellClass`/`cellStyle` need `CellStyleModule`; `getRowNode` needs
  `RowApiModule`; `ensureIndexVisible` needs `ScrollApiModule`; a custom
  `cellEditor` component needs `CustomEditorModule`. Missing modules fail when
  the grid is created, not at typecheck or build.
- Pass an explicit light or dark theme object to each grid, including grids
  rendered in portals. A wrapper mode attribute or CSS class alone does not
  select the AG Grid theme.
- For draft rows, selection-driven detail grids, payroll-style dialogs, and
  Escape/focus handling, read `references/editing-and-dialogs.md`.

## Starter contract: controlled rows, not a persistence framework

assets/erp-grid-template.tsx accepts:
- rows: parent-owned records with unique, stable string IDs.
- onCellEditRequest: optional client event handler; without it, editing is off.

It does not copy rows into local state, so subsequent rows props remain visible.
readOnlyEdit prevents the grid from mutating the parent's row objects. The handler
receives an edit request, not a saved record. The client owner must:

1. Allowlist editable fields and validate newValue (type, bounds, status values).
2. Call the existing Server Action/API with the row ID, field and validated value.
3. Enforce authentication, authorization and validation again on the server.
4. On success, replace the affected row with the canonical server response and
   supply a new rows array. Preserve unchanged row references.
5. On failure, keep the old data and display an accessible error. Handle pending
   writes/concurrent edits explicitly; never fire-and-forget a rejecting promise.

Choose optimistic updates only if requested and implement rollback/concurrency
handling then. A disabled editor is a UX hint, not an authorization boundary.
The starter's quantity editor has a minimum of zero for demonstration; actual
business validation belongs to the domain. Its amount is display-only with a
demo QAR formatter; use existing money types/rounding on the server.

Do not enable built-in undo with this starter: the documented readOnlyEdit mode
does not perform grid undo/redo. Grid-owned mutable editing is a valid alternative
when intentionally chosen, but do not mutate React-owned props to simulate it.

## Themes and row identity

Use the Theming API for new v33+ grids. Do not import legacy ag-grid.css or theme
CSS alongside it or add ag-theme-quartz merely to activate the new theme. Keep an
existing legacy theme only with explicit theme:'legacy' and its matching docs.
Map tokens and dark-mode behavior to the existing application design; the demo
starter theme is not a replacement for the Studio Admin design system.

Keep column definitions/defaultColDef and non-primitive options stable with
module constants or useMemo as appropriate. getRowId must be pure and stable;
never use row indices or generate IDs during rendering.

## Enterprise only after approval

For the reviewed version, AgGridProvider accepts a licenseKey with the approved
Enterprise modules. Older supported patterns use LicenseManager and
ModuleRegistry; consult the installed-version docs before choosing one.
NEXT_PUBLIC_AG_GRID_LICENSE is a possible project convention, not a magic AG Grid
variable. Browser licence values are public by design—never put server secrets
in NEXT_PUBLIC_* variables. Handle a missing licence explicitly rather than
hiding it with a non-null assertion. Never commit an actual licence value.

## Add optional features only when requested

- State: register GridStateModule, persist stateUpdated, restore via initialState
  once (or deliberate api.setState calls). Grid state is not controlled state:
  do not call setState on every event. Scope storage by user/tenant/module and
  version its schema; handle blocked/corrupt local storage if used.
- CSV: register CsvExportModule; sanitize data and headers against spreadsheet
  formula injection per https://www.ag-grid.com/react-data-grid/csv-export/ .
- SSRM/Infinite: parse and allowlist filter/sort fields on the server. Enforce
  tenant scope, page limits and permissions; do not splice request fields into SQL.
- Undo: choose a compatible ownership/persistence model and test rejected saves.

## Integration acceptance checks

Typecheck, relevant tests, lint, and production build. Check hydration and console
in a browser; edits, Escape/cancel, denied/invalid saves, refreshed incoming rows,
unique IDs, loading/empty/error states, actual height, and keyboard navigation.
Include exports/undo/saved views only if implemented. Typechecking the asset in
isolation does not establish application integration or browser correctness.
