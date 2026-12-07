# AG Grid Plan: Inventory Grid migration

- Status: **implementation complete and parent-reviewed; automated checks and isolated browser smoke QA passed; operator/import/accessibility/load release gates remain**. Community-only confirmed by the user; matching AG Grid 36.3.0 packages are installed.
- Branch: implement in `frontend` on **`feat/inventory-ag-grid-migration`**, created from the current local `main` at `891544d0976241d4d569559fd58663cbe891f161`. Do not implement directly on or merge into `main` without approval. Existing unrelated working-tree changes are retained, not part of the migration scope. The separate `server` repository remains on `main` because no backend changes are planned; if backend changes become necessary, create its own feature branch from its current `main` before editing.
- Checked: 2026-12-07.
- Installed AG Grid: **`ag-grid-community@36.3.0` + `ag-grid-react@36.3.0`**, pinned together in npm.
- Replaced engine: `@univerjs/preset-sheets-core` and `@univerjs/presets` **0.25.1**; direct runtime dependencies and imports removed.
- Approved target installed; React package peers include React/React DOM 19. No Enterprise package or licence key.
- Framework: React 19.2.4 / TypeScript 5.9 / Vite 8; existing npm workflow and static Hostinger/LiteSpeed deployment remain unchanged. This is not Next.js; no SSR/dynamic-import wrapper is needed.
- Tier: **Community only, MIT**. No `ag-grid-enterprise`, trial key, new grid MCP, or paid add-on.
- Task: replace the inventory editing sheet, preserving its application/business workflows. Apply Airtable-inspired styling **inside this module**, not a dashboard-wide redesign.

## 1. Recommendation and boundaries

Use one AG Grid instance with application-owned editable rows, category tabs, the existing workbook read/delta-write API, and existing mutation/cache policies. Retain draft rows, staged media, conflicts, and save feedback outside the grid engine.

**Included inventory workflows:** create new products through draft rows, edit existing products, upload/replace images, toggle publishing/featured fields, create categories (Admin), archive products, configure columns (Admin), import Excel (existing Admin workflow), manual/autosave, refresh/fullscreen, permissions, validation, conflicts and audit/sync feedback. These are required migration acceptance criteria, not optional additions. Archive retains the existing behavior; permanent deletion is not introduced.

Alternatives considered:

1. **Recommended: frontend adapter + controlled rows.** Least backend risk; `readOnlyEdit` prevents accidental grid mutation. Application code owns unsaved edit recovery. Existing API still happens to use a Univer-shaped read DTO, but neither the browser nor the API needs the Univer runtime to consume it.
2. Grid-owned editing with built-in Community undo. Less initial history code, but external row updates and sorting/filtering clear history; awkward fit for existing drafts, image changes, partial saves, and refreshed tokens. Not recommended for this module.
3. Rewrite the backend into a new record/pagination service first. Unnecessary migration and security surface without measured evidence the current whole-workbook endpoint is inadequate. Defer.

No schema migration, stock rewrite, new product CRUD service, generic table framework, saved-view system, charts, pivoting, XLSX export, or unrelated shared-component changes. Keep `src/components/ui/`, `src/components/calendar/`, dashboard shell, navigation, and unrelated TanStack tables untouched. Do not use archived source.

**Important limit:** Community can preserve the inventory business workflows, but cannot reproduce every visible Univer spreadsheet affordance out of the box. This is not a claim of full spreadsheet-engine parity. Section 3 records the differences; cutover is blocked until they are accepted or separately scoped.

## 2. Verified incumbent and change surface

Paths in this document are relative to `frontend/` unless prefixed `server/` (the sibling backend repository).

| Area | Current evidence | Migration treatment |
| --- | --- | --- |
| Composition and lifecycle | `src/pages/shared/InventoryGridPage.tsx:1-1827`; Univer initialization at 731-756, custom ribbon at 803-861 | Replace initialization, canvas hooks, runtime snapshot scanning, ribbon/menu plumbing; retain the route/page and workflows. |
| Current preset capabilities | Installed `node_modules/@univerjs/preset-sheets-core/lib/index.js:1-111` registers formulas, formula UI, number formatting, sheets/UI/clipboard configuration | Formula/formatting capabilities are real engine capabilities, not evidence of product-field persistence. Sort/filter/find/comment plugins are not registered by this preset; umbrella/transitive packages are not proof of enabled functionality. Runtime baseline still required. |
| Metadata and wire types | `src/types/inventoryWorkbook.ts`; `src/api/inventoryWorkbook.api.ts` | Keep response/request contracts. Add grid row types without renaming every legacy `Univer*` wire type or endpoint. |
| Queries and writes | `src/hooks/useInventoryWorkbook.ts`; `src/lib/queryInvalidation.ts` | Keep role-scoped keys, 30-second stale time, disabled automatic focus/reconnect refetch, mutation retry policy, and mark-stale-without-dirty-remount behavior. |
| Custom cells | `src/lib/inventoryGrid/{imagePreviews,publishedToggle,dateTimeCells}.ts` | Replace canvas drawing with React/DOM renderers; retain `formatInventoryDateTime` and useful normalization behavior. Remove only engine-specific code proven unused after migration. |
| Image dialog | `src/components/shared/inventory/ImageUrlEditorDialog.tsx` | Reuse. Despite its name, the current dialog is **file upload only**, not an exposed image-URL form. Do not invent a new URL editor. Preserve stored URL handling and server validation. |
| Refresh policy | `src/lib/inventoryGrid/refreshPolicy.ts`; `src/lib/productWorkbookCache.test.mjs` | Reuse; preserve dirty-session protection and delayed refresh while dialogs are open. |
| Theme/fullscreen | `src/pages/shared/inventoryGrid.css`, `DESIGN.md` | Replace scoped `--univer-*` values; retain fullscreen behavior. No global token changes. |
| Route authorization | `src/routes/index.tsx:84-120`, `src/routes/LazyRoutes.tsx` | Keep Admin and Store Keeper routes. Excel import remains Admin-only. |
| Backend read shape | `server/src/services/inventoryWorkbook/{mapper,columns}.ts` | Regenerates category sheets from active products; header row, metadata columns, row identities, ISO dates, 44px data rows, and blank-row buffer. No durable spreadsheet document is stored here. |
| Backend integrity | `server/src/services/inventoryWorkbook/{service,rowToken,saveMapper}.ts`; `server/src/routes/inventoryWorkbook/validators.ts` | Preserve opaque tokens, role/settings allowlists, atomic version check, field old-value checks, stock movements/accounting, audit trail, and manual WordPress-sync behavior. |
| Separate XLSX import | `src/pages/shared/InventoryImportPage.tsx`, `src/components/shared/inventory/import/WorkbookImportWizard.tsx`, `src/lib/inventoryGrid/import/*`; `server/src/services/inventoryWorkbookImport/*` | Keep existing import implementation and parser; it is not AG Grid's Enterprise Excel Import. Do not uninstall `fflate` or backend `exceljs` merely because Univer is removed. |

### Planned file changes

- Modify `src/pages/shared/InventoryGridPage.tsx`: page composition, category tab selection, toolbar wiring, save lifecycle; remove all `@univerjs/*` runtime imports.
- Add `src/components/shared/inventory/InventoryDataGrid.tsx`: scoped AG Grid configuration, columns, custom cells, modules/theme. Keep small renderers in this file unless actual complexity warrants separate files.
- Add `src/lib/inventoryGrid/gridAdapter.ts`: metadata-to-record mapping, field normalization/validation, baseline-to-delta conversion, save reconciliation, minimal unsaved-edit history helpers. Split only if real complexity warrants it.
- Add `src/lib/inventoryGrid/gridAdapter.test.ts`: dependency-free Node/assert tests following this repository's existing convention.
- Modify `src/types/inventoryWorkbook.ts` only for necessary grid-facing types; preserve public payloads.
- Modify `src/pages/shared/inventoryGrid.css` for scoped Airtable treatment and fullscreen/layout.
- Modify `src/lib/inventoryGrid/dateTimeCells.ts` only to retain pure formatting and remove unused canvas functions; replace/remove old canvas helpers only after caller search.
- Modify image dialog/hooks only where stable target lookup or save orchestration requires it, not as a general cleanup.
- Modify `package.json` / `package-lock.json`: approved matching Community packages, `test:inventory-grid` script, final removal of unused direct Univer dependencies.
- Add `docs/plans/inventory-grid-test-results.md` during implementation to record actual baseline/candidate results, fixtures, browsers, and unresolved gaps.
- Backend production source and Prisma migrations: **no planned changes**. A demonstrated protocol blocker requires a separate decision, not an automatic backend rewrite.
- Browser automation dependency/config: not currently installed. Prefer existing browser tooling for acceptance. Ask separately before adding a persistent runner such as Playwright.

## 3. Feature matrix and Community scope

Evidence keys E1–E9 below link exact versioned docs, live examples, and source. **App** means application-owned behavior with no paid AG Grid API; for app workflows there is no upstream demo of Verde's save protocol. Their source/acceptance evidence is the incumbent above and section 7.

| Requirement | Tier | Option/API and modules | Doc / live demo / source | Migration decision |
| --- | --- | --- | --- | --- |
| Category worksheets and order | Community + App | `rowData`, `getRowId`; `ClientSideRowModelModule`; application category tabs | E1; backend `mapper.ts` | Follow `sheetOrder` and metadata; keep drafts/dirty rows across category switches. No fake native AG Grid workbook API. |
| Required and optional fields | Community + App | Stable `colId`/`field` from metadata keys; metadata widths and `editable` | E1/E2; backend `columns.ts` | Preserve all fields listed below; server metadata and role allowlist determine visibility/editability. |
| Text and numeric editing | Community | `readOnlyEdit`, `onCellEditRequest`; `TextEditorModule`, `NumberEditorModule` or `CustomEditorModule` if retaining invalid raw input needs it | E1, E4 | Apply edits to a local unsaved overlay, not immediate network writes; validate before producing deltas. |
| Published and featured | Community + App | React accessible switch/checkbox renderer routed through the same edit handler; `CheckboxEditorModule` only if using its editor | E3 | No duplicate mouse/editor toggle. No save on an ordinary selection click. |
| Website visibility | Community | `agSelectCellEditor`, `cellEditorParams.values`; `SelectEditorModule` | E2 | Plain select, not Enterprise Rich Select; values must match `visible`, `hidden`, nullable server contract. |
| Updated-at date/time | Community + App | `valueFormatter`, read-only column | E1/E3; `dateTimeCells.ts` | Display the existing localized date/time; retain original ISO value for versions, not formatted text. |
| Image preview and upload | Community + App | React `cellRenderer`, image error/placeholder and labeled button | E3; image dialog/API | Persisted replacements stage locally until manual Save; draft uploads go to existing staged endpoint immediately. |
| Manual Save and 2s autosave | App | Existing mutation/request types; no AG Grid batch-edit API | E1; page/hooks/service | Keep save-mode semantics, retries, locking and statuses. Local batching is application behavior, not Enterprise `BatchEditModule`. |
| Partial saves, conflicts, audit, WordPress outcomes | App | Existing result reconciliation; `cellClassRules` with `CellStyleModule` where needed | E1/E4; backend `service.ts` | Successful rows advance baseline/version; failed/conflicted rows and drafts stay visible. Local save success is distinct from downstream sync failure. |
| Add product, multiple drafts | Community + App | Application synthetic rows, `getRowId`; optional `ScrollApiModule` for focus reveal | E1; existing create API | Preserve explicit Add product and manual draft Save; no auto-create on blur. Keep validation, per-draft results and retry without duplicate creation. |
| Archive product | Community + App | `rowSelection: { mode: 'singleRow' }`, `isRowSelectable`, `onSelectionChanged`; `RowSelectionModule` | E5 | Single persisted-row selection replaces full-spreadsheet-row selection. Confirmation, no-dirty-work guard and retained stock/audit history stay. |
| Create category | App | Existing Admin dialog/API | Page/hooks; no upstream Verde demo | Still Admin-only; blocked while unresolved work exists; reload only safely after success. |
| Optional column settings | App | Existing Admin-only settings dialog and runtime version checks | Backend `columns.ts`; page | Global settings, not private saved views or Enterprise Columns Tool Panel. Preserve mandatory columns and cost visibility. |
| Refresh/reload/tab return | Community + App | Existing refresh policy and session state; no automatic replacement of dirty data | E1/E6; cache test | Fetch before discarding; canceled/failed reload retains the entire working session. |
| Fullscreen | App | Existing Fullscreen API/CSS; definite grid container height | E7; page/CSS | Resize without destroying row/session state. Handle browser denial and Escape. Dialog portals must remain usable while fullscreen. |
| Keyboard/accessible controls | Community + App | Built-in grid navigation; `suppressKeyboardEvent` only where custom controls require it | E3/E8 | Enter/Tab commit, Escape cancel, focus return, screen-reader labels and save/error announcements. |
| Header freeze and column widths | Community | Native persistent column header, `resizable`, metadata widths | E7; `mapper.ts` freeze config | Header stays visible; do not freeze an extra first product row. Preserve original row labels with an ordinary read-only column only if needed, not Enterprise `rowNumbers`. |
| Sorting/basic filtering | Community, conditional scope | `sortable`, `agTextColumnFilter` / `agNumberColumnFilter`; `TextFilterModule`, `NumberFilterModule`; `GridStateModule` only if retaining per-category view state | E4/E6/E9 | Not established as enabled incumbent features. Capture baseline first; include only if confirmed/approved. Never use visible sorted row indexes in save payloads. |
| Undo/redo | Community primitive + App limitation | Built-in `UndoRedoEditModule` does **not** provide working controlled-row history with `readOnlyEdit`; see E4 | E4 + proposed adapter tests | Proposed minimal app-owned history for unsaved field edits. Undo/redo updates overlay and dirty counts; clear acknowledged entries on save, and all history on discard/reload/role change. Do not promise undo of persisted stock changes, uploads, archive or product creation. Requires scope sign-off. |
| Copy/paste while editing one cell | Browser/platform | Native text input selection/copy/paste | E1/E8 | Retain native editor text operations. Not grid-range copy/paste. |
| Grid clipboard, rectangular selection, fill handle | **Enterprise; excluded** | Do not register `ClipboardModule` or `CellSelectionModule` | E4, pricing | No multi-cell Excel paste/cut/copy, range select or drag-fill in this Community plan. Existing Admin XLSX import remains available for its existing create/import workflow, **not** a substitute for bulk updates. |
| Formula bar and user formulas | **Enterprise or separate engine; excluded** | No `FormulaModule`, `allowFormula`, or new formula engine | E4; actual core preset | Remove formula UI. Never turn formulas into persisted text or silently save only computed values. Text fields may legitimately start with `=`; numeric fields reject nonnumeric expressions. |
| Spreadsheet formatting/merge/arbitrary row-column structure | No 1:1 record-grid replacement | No general workbook formatting/merge editor | Preset; backend mapper/saveMapper | No user font/fill/merge/insert-column workbook semantics. Existing backend regenerates styles and reads product primitives, not durable presentation changes. Confirm observed UI losses before cutover. |
| Spreadsheet zoom/statistics footer | No exact Community equivalent | Browser zoom and existing product/sheet/dirty counts | Page initialization; pricing | No arbitrary CSS scaling or Enterprise status bar. Selected-range SUM/AVG and sheet zoom slider, if used, are explicit parity gaps. Browser zoom must remain usable. |
| Excel import | Existing App | Navigate to Admin `/admin/inventory-import`; no AG Grid Excel Import/Export modules | Existing import files | Preserve unchanged; navigation blocked while dirty/saving. No new CSV/Excel export requested. |

### All product fields to carry over

Always visible: `sku`, `name`, `price`, `totalQuantity`, read-only `updatedAt`.

Optional metadata-controlled fields: `latinName`, `potSize`, `height`, `unitOfMeasure`, `shape`, `origin`, `colorType`, `variety`, `grade`, `potType`, `supplierName`, `salePrice`, `imageUrl`, `published`, `featured`, `catalogVisibility`, `tags`, `brand`, `costPrice`.

`costPrice` must be absent from Store Keeper responses/columns and rejected when forged into a Store Keeper write. Category, product IDs, reserved/available quantities and audit/version metadata are not new editable columns.

## 4. Architecture and persistence

### Data ownership and identity

```text
Existing workbook GET -> pure adapter -> immutable baseline + local edits/drafts
                                               |
                         one category's visible rows -> AG Grid
                                               |
                                edit request -> validate -> local overlay
                                               |
                manual Save / eligible autosave -> existing delta PATCH
                                               |
                  per-row result -> reconcile baseline/tokens and errors
```

- Baseline is server-owned data. Local edits/drafts/staged files are application-owned working state, not a copy of props pretending to be a second source of truth. Initialize a session on a clean load/discard; never overwrite it on background query invalidation.
- Create a stable **session** row ID from original `sheetId` + original source `rowIndex`; retain both on the row. The API intentionally exposes no plain product ID. Do not decrypt tokens, use SKU as identity (editable), use current display position, or use rotating row tokens as `getRowId`.
- Identity is stable within a loaded session, **not across regenerated snapshots**, where product ordering may change. On an approved clean reload, rebuild the session and clear/revalidate row selection/history. Do not restore row selection to a different product by old row number.
- Keep `rowToken`, `baseUpdatedAt`, original coordinates/category and baseline values out of editable/display fields. Use metadata `columnIndex` to read legacy cells; use metadata field keys/`colId` for edits. Reordering or hiding columns cannot alter payload targeting.
- Map only rows with `rowIdentities` as persisted records; skip header and blank buffer rows. Allocate collision-free draft IDs and source coordinates outside persisted rows. Category switch must not drop drafts from other categories.
- Mount one grid. Stable column definitions, module list, theme and `getRowId`. Keep category state only in memory if needed for same-session parity; no local-storage rows, tokens, private costs or saved views.

### Row model decision and measurement gate

Start with `ClientSideRowModelModule` because the existing API returns the whole workbook/category snapshot and saves cross-category deltas. This matches the current protocol and avoids an invented pagination service.

**Not measured yet:** production product/category count, maximum sheet width, compressed/uncompressed payload, API p50/p95, adapter time, browser heap, first usable render and edit-to-paint latency on the actual operator device. No database or production access was used for this plan.

Before approving the row model for release, measure the incumbent and candidate with anonymized minimum/typical/largest realistic fixtures and agree a device/latency budget. Candidate must not regress accepted baseline interaction latency or memory. If full-workbook loading is unsuitable, stop and separately scope category-on-demand loading (the GET already supports category) or Community Infinite Row Model with server sorting/filtering. Do not switch to paid SSRM or choose a universal row-count cutoff.

### Editing, validation and save lifecycle

1. `readOnlyEdit` / `onCellEditRequest` routes editors and toggles through one local edit function. `updatedAt`, metadata and unapproved fields are never writable. Validate permissions again at the server.
2. Match backend field rules: SKU nonblank/max 128; name nonblank/max 255; optional catalog text max 255; price/sale price scale 2, cost scale 4; quantity non-negative/max supported quantity/scale 3 and not below reserved stock (server authoritative); visibility `visible|hidden|null`; HTTP(S) image URLs; consistent boolean/null/empty semantics.
3. Preserve nullable `salePrice`/`costPrice` as null, not zero or NaN. Keep rejected raw numeric input visible in the editor/error state without placing NaN/Infinity into a JSON payload. Do not blindly copy the incumbent helper's blank-to-NaN normalization into the new adapter.
4. Reverting to baseline removes the patch. Send **only dirty allowed fields**, with original `oldValue`, correct token/version, workbook generation metadata and save mode. Existing validators cap a request at 1,000 changed rows: validate that bound and keep work visible on rejection. Do not silently truncate; scope batching only if measured usage requires it.
5. Commit the active editor before Save/category switch; canceled or invalid editing must not be silently lost. Disable concurrent edits/destructive actions for the captured save, as the existing page does. Cancel pending debounce before manual Save; one save may be in flight. Retry the same request/mutation ID via the existing hook rather than creating duplicate write operations.
6. Autosave remains opt-in, 2-second debounce, existing persisted-row changes only, blocked by conflicts/staged persisted-image replacements. Draft creation stays manual. Preserve backend distinction: autosave is local; eligible manual changes trigger existing WordPress sync/audit behavior. Do not promise manual Save syncs previously autosaved/no-longer-dirty fields; current service does not guarantee that.
7. Reconcile response against the submitted rows: acknowledge successful/skipped patches, advance successful baseline values and refreshed ISO/token when supplied; keep failed/conflicted values dirty. Missing refreshed fields are not permission to invent a new token. A clean canonical refetch may refresh them; never replace unresolved rows/drafts with it.
8. Keep response summary, row-specific errors, duplicate-SKU conflict, WordPress local-success/sync-failure distinction and existing retry-sync route. The current grid has no dedicated retry-sync button; do not invent one for this migration.
9. Product creation is separate from delta saves. Retain all draft values on validation/network failure. Mark successful creates so a partial retry cannot recreate them. Canonical reload happens only when no unresolved edits, drafts or staged uploads would be destroyed.
10. Archive targets the one selected persisted row and **current** token, never `rowNode.rowIndex`. Disable it for drafts, dirty sessions or in-flight writes; keep confirmation and existing server authorization.

### Image lifecycle

- Persisted row: local object-URL preview, no upload on selection. Manual Save uploads through `/inventory/workbook/images`, then saves returned URL through the existing delta flow. Use the latest row token, not one captured before earlier saves. Preserve uploaded URLs through a later delta failure so retry does not upload the same file twice.
- Draft row: the current dialog immediately uploads through `/inventory/images/staged`, retains hosted URL in the draft, and creates the product only on manual Save.
- Retain existing JPEG/PNG/WebP and 5 MB server validation; check invalid content, not only extension. Show broken-image/empty placeholder and upload errors accessibly.
- Revoke object URLs when replaced/discarded/unmounted. Never delete the previous WordPress gallery/media or automatically clean up staged uploads; canceled drafts may leave unused media under current semantics.
- The image dialog stays outside individual cell renderers (one controlled instance). Restore focus to its trigger and preserve scrolling/fullscreen access.

### Refresh and runtime settings

Reuse the existing policy: mark workbook stale without forcing a dirty grid to remount; refresh clean sessions on eligible tab return; defer while edits, media, dialogs or saves exist. Explicit Reload latest confirms discard and **fetches successfully before clearing work**. On failure, retain the session. Runtime settings/role changes must not reveal restricted cached columns; role-scoped query keys and session teardown remain mandatory.

## 5. Airtable-inspired module design

Mode: **Operate**. The primary job is fast, safe inventory editing by Admin/Store Keeper, not a marketing treatment.

- Keep existing PageHeader, routes, surrounding Verde shell and house dialogs/buttons. Use a local theme derived from `themeQuartz.withParams(...)`, scoped to inventory. No legacy `ag-theme-*` stylesheet mixed with Theming API.
- Within the inventory workspace use white `#ffffff`, deep navy `#181d26`, thin `#e0e2e6` dividers, `#f8fafc` quiet header surface, and Airtable blue `#1b61c9` for selection/focus and the module's primary Save action. Verde green remains semantic saved/success feedback. Never recolor global buttons/navigation.
- Keep installed InterVariable; Haas is not bundled/licensed here. Use the supplied Airtable fallbacks rather than downloading a proprietary font. Body/header 13–14px, modest positive tracking around 0.1–0.2px, medium headers and tabular right-aligned numeric values. Do not apply landing-page 18px body text to a dense grid.
- Start with existing 44px data rows for image/toggle targets; 36–40px header. Keep 8px rhythm, a 16px outer workspace radius and compact 12px-radius page-local actions where house controls permit. Flat surface, no heavy shadows or decorative gradients.
- One compact action area: Save/status, refresh, existing add/archive/category/columns/import controls as permitted. Move Univer Tools/ribbon actions to house buttons/menu; don't recreate the whole spreadsheet ribbon. Do not add a generic search/export kit.
- Category tabs follow workbook order with visible active/dirty state and horizontal overflow. Keep total product/category counts plus textual Saved/Unsaved/Saving/Conflict/Save failed/Out of date states. Color is not the only indication.
- Give the grid a definite height, bounded by the page/fullscreen container; retain vertical virtualization and independent horizontal scroll. On narrow screens wrap actions and scroll columns/tabs rather than shrinking controls to unusable sizes or replacing the dashboard layout. Do not pin so many columns that no data remains visible.
- Accessible grid name, visible focus, labeled image/toggle controls, `aria-live` save status and persistent row error descriptions. Verify actual contrast, 200% zoom, keyboard and screen-reader operation; AG Grid defaults alone are not certification.

## 6. Implementation sequence with exit checks

### Phase 0 — approve scope and capture incumbent

- Approve exact 36.3.0 matching packages and the differences in section 3: multi-cell clipboard/ranges/fill/formulas/formatting/zoom/statistics and proposed unsaved-only undo.
- On authorized local/staging data, record actual ribbon controls/keyboard flows and capture representative screenshots. Check whether operators rely on capabilities not owned by application code; don't infer usage from installed dependencies.
- Measure data/load/edit performance and establish fixtures: no categories, empty category, typical/largest realistic inventory, all optional columns, two roles, pending drafts/media, partial saves and sync failure.
- Exit: signed feature checklist and realistic performance budget. Any mandatory unsupported spreadsheet workflow blocks cutover under Community; no silent feature deletion.

### Phase 1 — adapter and regression foundation

- Add pure record mapping, stable identity, normalization/validation, dirty deltas, response reconciliation and small unsaved-history helpers with Node/assert tests **before wiring the new grid**.
- Preserve backend request/response DTOs and existing refresh/cache helper tests. Capture stock/version/audit invariants as contract cases.
- Exit: adapter fixtures generate equivalent allowed-field deltas; sorted/reordered display does not alter identity; failures preserve edits; no DB production changes.

### Phase 2 — Community grid and scoped visual shell

- Install approved exact versions with npm; register only used Community modules in the local `AgGridProvider`. Enable `enableDevValidations()` once before grid creation using `import.meta.env.DEV`.
- Start with `ClientSideRowModelModule`, `TextEditorModule`, `NumberEditorModule`, `SelectEditorModule`, `RowSelectionModule`, `CellStyleModule`. Add `CustomEditorModule`, `CheckboxEditorModule`, `ScrollApiModule`, `RowApiModule`, `GridStateModule` or filter modules only if actual code uses their features/APIs. No Enterprise modules or `AllEnterpriseModule`.
- Implement category tabs, explicit Add product, single-row archive selection, metadata columns and image/toggle/date cells; stable theme/props and local CSS.
- Exit: runtime smoke exercises all registered features with no AG Grid missing-module/licence errors; keyboard edit/commit/cancel, empty/loading/error/height states work.

### Phase 3 — persistence and workflow parity

- Connect existing manual/autosave mutations, local draft creation, images, partial response reconciliation and guards.
- Preserve dialogs, runtime column settings, import guard, refresh/tab-return behavior, fullscreen, status/results and role safety.
- Exit: section 7 write/failure/concurrency cases pass against mocks and authorized isolated backend; no duplicate create/upload or lost dirty work.

### Phase 4 — operator acceptance and performance

- Exercise both role routes with realistic fixtures, keyboard/screen reader/zoom and narrow/desktop/fullscreen layouts. Compare incumbent/candidate measurements and screenshots.
- Run existing relevant frontend/backend regression suites. Audit built output and lockfile for unexpected Enterprise/Univer runtime references. A successful build is not a functional grid test.
- Exit: zero unresolved critical data-loss/security/correctness failures; every retained feature checked, every scoped difference acknowledged. Record exact executed tests and skipped blockers.

### Phase 5 — cutover and removal

- Ship the replacement at existing URLs; no parallel new permanent module or feature-flag platform required.
- Remove unused direct `@univerjs/preset-sheets-core` / `@univerjs/presets` dependencies, stylesheet import, initialization, snapshot event machinery, canvas helpers and ribbon code after a caller search. Keep legacy wire DTOs and Excel import dependencies.
- Run clean install/build checks in the normal release workflow and validate static deep links using the existing `.htaccess`.
- Rollback: redeploy prior static build (no data conversion or schema rollback). Block/resolve unsaved sessions before redeploy because a browser refresh can discard unsaved edits. Persisted product/stock records remain in the same backend.

## 7. Acceptance and tests

### Automated pure/adapter cases (proposed `test:inventory-grid`)

| ID | Scenario | Required assertion |
| --- | --- | --- |
| U01 | Metadata, order, header/blank buffer, empty category | Correct categories/columns; only token-bearing persisted rows become records; zero phantom products. |
| U02 | Sort/filter/reorder/resize, editable SKU, token rotation | Original sheet/category/source row and current token/version target the same product; stable session ID is unchanged by token/SKU edits. |
| U03 | Every field, null/empty/false/zero | Field-complete read/write mapping; nullable prices remain null; booleans remain booleans; no stringified versions/dates in writes. |
| U04 | Invalid precision/bounds/text/URL/formula numeric input | No invalid payload, NaN/Infinity or unexpected read-only field; rejected input and actionable error retained. Test quantity 3 decimals, price 2, cost 4 and exact limits. |
| U05 | Edit then revert / undo / redo | Dirty rows/cells recalculate correctly; redo clears after a divergent edit; no recovery action targets a refreshed different record or a successfully persisted change. |
| U06 | Partial changed/skipped/failed/conflict results | Acknowledge only submitted successful rows; retain failed/conflicted patches; consume refreshed timestamps/tokens; no stale oldValue on the next save. |
| U07 | Save bounds and permission metadata | Empty changes not sent; >1,000 not truncated; fields outside response metadata/role rejected, including costPrice and updatedAt. |
| U08 | Multiple draft rows/categories and retry | Draft IDs never collide; incomplete drafts stay visible; successful drafts aren't recreated on a later partial retry. |
| U09 | Refresh/role teardown/session reset | Dirty overlay survives mark-stale/tab switch; successful discard resets all session work/history; failed fetch does not clear it; sensitive role data not reused. |

### Browser/workflow acceptance (mocked failures plus isolated end-to-end)

| ID | Flow | Required checks |
| --- | --- | --- |
| B01 | Admin / Store Keeper / unauthorized routes | Correct access; Store Keeper has no cost column or Admin category/columns/import actions; direct forged API writes still denied. |
| B02 | Editing and editor focus | Click/type, Enter, Tab/Shift+Tab, Escape cancellation; Save while editor active includes last value; invalid numeric input remains recoverable; controls do not trap focus. |
| B03 | Autosave timing | At 1,999ms no request, at 2,000ms one eligible request; coalesce rapid edits; no auto draft creation; pause on staged persisted images/conflict; manual Save/debounce race sends no duplicate. Use controllable timers in the test fixture. |
| B04 | Manual/network/partial errors | Lock competing edits and duplicate Save; retries retain mutation payload; 4xx no automatic retry, network/5xx existing retry policy; failed/conflicted rows stay editable and visible with correct counts. |
| B05 | Two editors / form-grid concurrency | Concurrent updates cause conflict, not last-writer overwrite; wrong category/token/oldValue rejected; version updated after successful edit and same-row second save works. |
| B06 | Stock/accounting invariants | Fractional total stock valid at allowed scale, below-reserved rejected; available stock and stock movement/audit/accounting stay correct; retry creates no duplicate stock movement. |
| B07 | WordPress status | Manual success/sync success, local success/sync failure, sync disabled, autosave-local-only; no misleading 'failed local save' message after successful DB commit. |
| B08 | Draft create/category | Add several drafts, incomplete/duplicate SKU, create one/fail one, retry, clear blank draft, switch tabs, Admin-only category creation; no failed draft cleared by refetch. |
| B09 | Images | Persisted staging has no upload before Save; draft upload immediate; MIME/size rejection; cancel/replace; broken URL; retry after upload succeeds/delta fails; current token after earlier save; cleanup object URLs without deleting remote media. |
| B10 | Archive | Selected product after sort remains correct; draft/dirty/saving disable archive; cancel no write; success removes active record only and retains stock/audit history; backend error retains context. |
| B11 | Refresh/settings/cache | Clean refresh, dirty confirmation/cancel, failed discard fetch, open dialog deferral, tab return, runtime column version update, role-scoped cache isolation; all edits/drafts/media survive until confirmed successful discard. |
| B12 | Columns/import | All mandatory and selected optional columns; Admin global settings propagate on safe refresh; Store Keeper cost omission; import stays Admin-only and blocked while dirty. Existing import does not become Enterprise Excel Import. |
| B13 | Layout/fullscreen/accessibility | Desktop/tablet/narrow viewport, horizontal overflow, 200% browser zoom, long names, tabs overflow, image/toggle targets, fullscreen enter/exit/denial, dialogs in fullscreen, Escape/focus return, screen-reader status/errors, contrast and console. |
| B14 | Confirmed Community differences | Native input text paste works; no hidden expectation of range paste/fill/formulas/XLSX export; formulas not silently persisted; no Enterprise licence/module warning or paid API import. |
| B15 | Scale/static delivery | Measured realistic largest fixture, payload/heap/edit/render latency, category switching and scroll; direct Admin/Store Keeper URLs resolve under static hosting; no Node production service introduced. |

### Existing checks and commands

Run from `frontend/`:

```sh
node src/lib/productWorkbookCache.test.mjs
npm run test:quantities
# Add this script during implementation, then run:
npm run test:inventory-grid
npm run lint && npm run build
```

There is no generic `npm test` script and no installed inventory browser-test runner. Node/assert fixtures can use the existing Node TypeScript support and type-strippable modules; use resolvable imports like the existing tests. Add a browser runner only with approval; otherwise record repeatable browser checks through the available browser tools. Engine interactions still require a real browser, not only helper assertions.

Existing backend tests to retain/re-run in an authorized isolated environment:

- `server/src/services/productEditConcurrency.test.ts` — product/workbook stale edits, role restrictions and stock/accounting integration.
- `server/src/routes/inventoryGrid/stagedImage.test.ts` — multipart upload route.
- `server/src/services/inventoryWorkbookImport/{fields,xlsxParser,previewService,routes}.test.ts` and `{images,runner}.integration.test.ts` — existing separate import path.
- `npm run test:quantities`, `npm run test:settings`, `npm run build` from `server/` when validating backend compatibility.

**Database-test safety gate:** `productEditConcurrency.test.ts` creates/drops `verde_product_edit_test` and refuses an existing schema. The import harness `importTestDb.ts` uses `CREATE DATABASE IF NOT EXISTS verde_import_test` and later drops it, so it can destroy a pre-existing database with that name. Do not run either against production infrastructure. Use a dedicated local/disposable MySQL instance with test-only credentials; verify databases absent and parallel runs isolated. Fix/approve the import harness existing-schema refusal before relying on it in shared CI. Never print `.env`/connection secrets. Stub WordPress/media endpoints for automated tests; real staging writes need authorization.

### Verification actually performed for this plan

2026-12-07, before any application changes:

- Inspected package/lockfile, installed Univer preset, frontend grid/helpers/hooks/API/types, backend mapper/columns/validators/save implementation and relevant tests.
- Graph entry context checked for both repositories and matched their current HEAD. Independent read-only audit supplemented source inspection; its tool surface lacked graph access and used source fallback.
- `node src/lib/productWorkbookCache.test.mjs`: passed.
- `npm run test:quantities` (frontend): passed.
- `npm run lint`: passed with one existing `react-hooks/incompatible-library` warning in `src/components/shared/DataTable.tsx:142`.
- `npm run build`: passed; existing chunk-size and Node deprecation warnings. Incumbent inventory JS chunk reported 5,439.32 kB / 1,513.49 kB gzip; this is a build artifact measurement, **not** an end-user performance result or promised savings.
- No migration tests have run: AG Grid is not installed and no implementation exists yet. No browser, database integration, production-data, WordPress-write or device-performance validation performed.
- Existing unrelated frontend edits/deletions/untracked skills were observed and left untouched. No commit or deployment performed.

## 8. Licence impact

User confirmed **Community only**. Official pricing page says Community is MIT and free for production; no developer-seat purchase needed for this plan. Do not infer a licence from installed packages or a lack of watermark.

Enterprise-only capabilities remain excluded rather than recreated as a new spreadsheet platform. Should any become mandatory, stop for explicit scope/licensing reconsideration; do not install Enterprise automatically. Current Enterprise pricing/scope would need a fresh quote/configuration; no fixed per-seat price is assumed here.

## 9. Sources, demos and unresolved evidence

All official API docs below were fetched on **2026-12-07**. Archived Markdown pages checked report **36.3.0** frontmatter. The proposed version, rather than current moving docs, governs implementation. `ag-dev` and `ag-update` were not found in inspected workspace/user skill directories; neither was installed. Context7 library resolution and documentation query were also used as corroboration, not as historical-version proof.

| Key | Versioned documentation | Live example opened | Source inspected / qualification |
| --- | --- | --- | --- |
| E1 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/value-setters.md | https://www.ag-grid.com/archive/36.3.0/examples/value-setters/read-only-row-data/reactFunctionalTs/ | https://www.ag-grid.com/archive/36.3.0/examples/value-setters/read-only-row-data/reactFunctionalTs/index.js and https://raw.githubusercontent.com/ag-grid/ag-grid/release-36.3.0/documentation/ag-grid-docs/src/content/docs/value-setters/_examples/read-only-row-data/main.ts fetched. Generated React source demonstrates controlled edits. |
| E2 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/provided-cell-editors-select.md | https://www.ag-grid.com/archive/36.3.0/examples/provided-cell-editors-select/select-editor/reactFunctionalTs/ | https://raw.githubusercontent.com/ag-grid/ag-grid/release-36.3.0/documentation/ag-grid-docs/src/content/docs/provided-cell-editors-select/_examples/select-editor/main.ts fetched; React source embedded in docs. |
| E3 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/component-cell-renderer.md | https://www.ag-grid.com/archive/36.3.0/examples/component-cell-renderer/cell-renderer-summary/reactFunctionalTs/ | React source embedded in versioned doc; renderer handles its own interactive keyboard affordances. No upstream demo of Verde media lifecycle. |
| E4 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/modules.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/undo-redo-edits.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/clipboard.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/formulas.md | E1 is the relevant controlled-row demo; undo/clipboard/formula example source was read in docs but their standalone examples were not exercised | Module/tier and history limits verified in docs. No claim that a native undo example proves application-owned unsaved-history correctness; new adapter tests are required. |
| E5 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-selection-single-row.md | https://www.ag-grid.com/archive/36.3.0/examples/row-selection-single-row/enabling-row-selection/reactFunctionalTs/ | React source embedded in versioned doc. Some examples include additional modules; import only the requested Community subset. |
| E6 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/grid-state.md | https://www.ag-grid.com/archive/36.3.0/examples/grid-state/grid-state/reactFunctionalTs/ | React source embedded in doc includes Enterprise extras; do not copy all imports. Grid state restore is not a controlled state update on every event. No durable saved views planned. |
| E7 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/theming.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/theming-parameters.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/column-sizing.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-models.md | E1 demonstrates the definite-height grid; no dedicated Verde fullscreen/theme demo exists | Versioned documentation and embedded source inspected; exact final theme parameter list must be checked against installed TS types during implementation. |
| E8 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/keyboard-navigation.md | E1/E3/E5 | Keyboard/example source embedded in docs; actual screen-reader/device verification remains outstanding. |
| E9 | https://www.ag-grid.com/archive/36.3.0/react-data-grid/filter-text.md ; https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-sorting.md | No standalone filter/sort example exercised; conditional scope, not implemented | Embedded example source reviewed. Choose/open the relevant runnable example if baseline confirms these features belong in the migration. |

Tier/pricing sources checked: https://www.ag-grid.com/license-pricing/ and https://www.ag-grid.com/archive/36.3.0/react-data-grid/community-vs-enterprise.md . Pricing comparison explicitly marks clipboard, ranges, fill, formulas, row numbers and accessory toolbar/status bar as Enterprise; basic editors, row selection, basic filters and undo as Community.

The live example pages were fetched and source reviewed, **not executed in a browser**. One guessed cell-renderer doc path returned 404; the resolved official `component-cell-renderer.md` above was fetched successfully. No claim of runtime/demo verification is made.

## 10. Approval checklist

- [x] Community only; no Enterprise package/licence purchase.
- [x] Approve pinned matching 36.3.0 packages before npm changes.
- [x] Accept section 3's explicit spreadsheet differences and the unsaved-only undo boundary; confirm baseline/operator usage has no unaddressed mandatory behavior.
- [x] Approve the scoped Airtable-inspired inventory styling; existing shell and shared UI remain unchanged.
- [ ] Authorize isolated fixtures/database/browser testing and any additional persistent browser-test dependency, if desired.
- [ ] Complete phase gates and record real test/performance results before removing Univer and releasing.
