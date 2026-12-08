# Inventory AG Grid migration test results

Checked on the `feat/inventory-ag-grid-migration` branch.

## Automated checks

- `node src/lib/productWorkbookCache.test.mjs` — passed (pre-existing regression check).
- `npm run test:quantities` — passed.
- `npm run test:inventory-grid` — passed. The dependency-free adapter assertions cover metadata/header and blank-row handling, stable identities through SKU/token changes, nullable values and booleans, numeric scales and bounds, URL/visibility validation, dirty deltas with original old values, partial response reconciliation/token rotation, unsaved undo/redo, and draft validation.
- `npm run lint` — passed with one pre-existing warning in `src/components/shared/DataTable.tsx:142` (`react-hooks/incompatible-library`).
- `npm run build` — passed with existing Node deprecation and chunk-size warnings; the candidate inventory chunk is 1,040.68 kB minified / 294.21 kB gzip in the final parent run.

Parent-verified isolated backend checks (no production database or WordPress writes):

- `node node_modules/ts-node/dist/bin.js --transpile-only src/services/inventoryWorkbookImport/fields.test.ts` — passed.
- `node node_modules/ts-node/dist/bin.js --transpile-only src/services/inventoryWorkbookImport/xlsxParser.test.ts` — passed.
- `node node_modules/ts-node/dist/bin.js --transpile-only -r dotenv/config src/routes/inventoryGrid/stagedImage.test.ts` — passed.

## Parent isolated browser QA

Executed against intercepted `http://127.0.0.1:5174` in session `inventory-ag-grid-qa`, using fixture workbook `qa-workbook`, initially two categories and three products. All mutations below were mock requests, not real inventory writes.

- Category creation: one POST, dialog closed, new empty category tab appeared.
- Active-editor Save: `1.10` became numeric `1.1`, exactly one PATCH with original old value `45.25`.
- Invalid quantity `-1`: preserved, accessible validation message displayed, no additional save; Ctrl+Z restored `12.125` and cleared validation.
- Two draft products: first created successfully, second rejected for duplicate SKU. Retry submitted only the second draft; recorded SKUs were exactly `QA-NEW-1`, `DUPLICATE`, `QA-NEW-2`. Both successful products appeared without duplicate creation.
- Sorting then archive: selected Date palm sent its original row token, exactly one DELETE, correct product disappeared.
- Persisted image staging: blob preview rendered with zero upload requests; Save uploaded once using the rotated token, then PATCHed `imageUrl` with original null baseline.
- Delayed Admin PATCH released after switching role: Store Keeper grid loaded with no cost column or Admin actions. This exercises route unmount plus role change, not every possible same-mounted-component scheduling race.
- Store Keeper autosave: one PATCH approximately 2,463 ms after Enter, correct old/new price values, no cost field.
- Conflict: input `4.5` retained and row-level `Needs attention` error displayed. Reload prompted; Cancel retained input. Confirmed discard restored authoritative `3.25` and removed row errors.
- Fullscreen: entered successfully, Save remained available, exit succeeded without losing edits.

Review fixes included fresh refs during asynchronous edits/saves, dialog guards, draft retry state, role/session generation guards after async operations, persistent row errors, and forced image-preview cell refresh. Adapter assertions, full lint, and full production build were rerun successfully after code fixes. `git diff --check` passed; no Univer/Enterprise references remained in source/package manifests.

## Follow-up: draft visibility and category overflow

- Initial visibility fix cleared filters and scrolled to the new draft. Superseded by the approved pinned-top UX below; filters are now preserved.
- Category tabs retain horizontal overflow within a constrained workspace; minimum-width constraints on the shell flex item prevent page widening.
- Parent reran adapter tests, full lint/build and `git diff --check`: passed (same pre-existing lint/build warnings).
- Browser recheck could not resume: the QA session contained only `about:blank`, not the intercepted fixture. Filtered/sorted/empty-category draft focus and long-tab scrolling therefore still need runtime confirmation; previous browser results above predate this follow-up.

## Approved pinned-top creation follow-up

- New unresolved drafts now use Community `pinnedTopRowData`, newest first beneath the headers; current sorting and filters are preserved. Focus targets the pinned row's first writable editor.
- Draft rows show `New product` and `Discard`; validation, image controls and controlled edits continue to use stable application row IDs. Created drafts leave the pinned region; persisted products remain in the regular list.
- Added partition regression assertions for newest-first ordering and separating unresolved drafts from body rows. Parent reran `test:inventory-grid`, full lint/build and `git diff --check`: passed with existing warnings.
- Browser focus, scrolling, empty-category overlay and image/edit/save interactions on pinned rows remain unverified; this does not claim end-to-end runtime sign-off.
- Approved design: `docs/plans/2026-12-07-inventory-top-drafts-design.md`.

## Airtable button colors

- Inventory toolbar only: Add product and Save use Airtable blue (`#1b61c9`, hover `#254fad`); Create category uses a blue tint; Archive selected uses a red tint. No global token or shared Button variant changes.

## Browser-local column management

- Added Manage columns beside Add product: searchable fields, optional-field visibility, accessible Move up/down, Reset view and storage feedback. Admin shared-field settings remain separate.
- Preferences persist per browser, role and category; normalization excludes restricted/unknown/system fields and keeps required fields visible. Tests cover malformed JSON, denied storage, role/category isolation, state construction and new-field merging.
- Parent review added `maintainColumnOrder` so changing React column definitions during edits/saves does not restore metadata order; persistence event handlers now accept only user column move/visibility sources, not initialization or programmatic layout changes.
- Parent reran `npm run test:inventory-grid`, `npm run lint`, `npm run build` and `git diff --check`: passed (existing DataTable lint warning and build size/deprecation warnings).
- Header dragging, popover keyboard interaction and actual browser-storage persistence still require browser smoke verification; no authenticated browser test was executed for this change.
- Added the v1-to-v2 one-time migration regression checks: grouped defaults, legacy saved-layout migration, post-migration rearrangement persistence, missing optional fields, Store Keeper cost filtering, corrupt legacy storage, and unavailable storage safety.

## Product gallery final P1 follow-up (`feat/inventory-product-gallery`)

- Reproduced external reorder corruption through actual recovery → dirty-delta → acknowledgement helpers and the page's token-application path: A moved from server row 1 to row 2, and B's next save incorrectly received `saved-token-a`. The regression now passes: original session coordinates/sheet metadata remain stable, A uses the refreshed scalar old value and is clean after acknowledgement, and B retains its own token and original price. A category move requires reload.
- Reproduced imported-main-image loss through actual mocked `runImportJob` → WordPress sync → first append: before correction the outbound gallery contained only the new attachment. The regression now retains imported image 1 first and appends image 2, asserts canonical creation before the import transaction commits, and checks rollback on canonical persistence failure. URL-only/mapped images, failed-image/disabled-sync creation, scalar legacy create, unlinked initialization revision/CAS behavior, linked UNKNOWN hydration and existing CSV scenarios also pass; no live media calls are made.
- Final rerun: frontend `npm run test:inventory-grid`, `npm run lint`, `npm run build`; backend `npm run test:gallery` (**32 mocked service/orchestration scenarios**, plus real local Sharp decode/payload/loopback multipart checks), `npx tsc --noEmit`, `npm run build`; both repositories `git diff --check` — passed. Existing DataTable warning and Node/chunk-size build warnings remain.
- No commits, pushes, new dependencies, deployments, live database/migration or real WordPress calls. Real MySQL migration/lock verification, production WordPress/Sharp integration, browser/keyboard QA, bulk gallery hydration, staged/UNKNOWN reference retention/reconciliation and a single outbound process remain release gates. The new orchestration tests do not provide real-engine or browser sign-off.
- Canonical gallery plan and full operational gates: `docs/plans/2026-12-07-inventory-product-gallery-plan.md`.

## Scope and limitations (original AG Grid migration)

- No real API, database, production, or WordPress environment was used in browser QA. Backend source was not edited. No commit, push, or deployment was performed.
- Community scope intentionally excludes range clipboard, rectangular selection, fill handle, formulas, workbook formatting/merges, export, and spreadsheet zoom/statistics affordances. Native text-editor copy/paste remains available.
- The existing workbook wire DTOs and separate Admin Excel import route remain in place; Univer runtime packages and canvas rendering helpers were removed.
- Not browser-executed: actual Excel import, column-settings submission, draft-image upload, network-failure recovery, multirow partial-save response, all keyboard paths, screen-reader/200% zoom and large-inventory/device performance. Partial-response reconciliation is covered by pure adapter assertions, not browser end-to-end QA. These remain operator/release checks; the smoke checks above are not full U01–U09/B01–B15 sign-off.
