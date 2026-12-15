# Page state preservation

## Contract

Page state is tab-local, keyed by authenticated actor, role, route pathname, and a page/entity identifier. It lives in `sessionStorage`; when storage is unavailable, an in-memory fallback preserves state only until the page runtime ends. Auth sign-out and actor/role changes clear page-state entries. Storage is versioned and capped at 500 KB per entry; an oversized update removes any older stored copy rather than restoring stale values.

The shared serializer drops password/secret/token/credential/proof/API-key fields, image URL fields, file-like keys, and `blob:`/`data:` strings. Page-specific validators further restrict restored values. URL state remains authoritative where a page already uses it.

## Coverage

### Browsing and scroll

- Shared `DataTable`: search, sorting, page index, and page size. Row/bulk selection remains transient.
- Account pages: overview date; ledger filters; report filters/pagination; invoice filters/pagination; payment filters/pagination; chart search/expanded groups; journal filters/pagination; invoice detail context.
- Admin pages: dashboard list searches/filters; user-list filters; request-queue filters and pagination; settings-history filters/pagination.
- Requests, projects, website orders, and product detail: route-scoped filters, paging, sorting, tabs, and section browsing as applicable. Website-order search/paging and order-detail line expansion are retained; uncommitted user-activity search text is also tab-local.
- Product catalogue state stays in its URL query parameters; its table does not restore over URL state. Admin audit filters also remain URL-backed.
- Scroll position is restored per actor, role, and route. Product-list routes keep their existing return-context scroll behavior. Inventory Grid uses AG Grid state to retain text/number filters, sorting, and its internal vertical/horizontal scroll per actor, role, route, and category; it does not restore actionable row selections or overwrite existing column-layout preferences.

### Unfinished drafts

- Accounts: invoice creation, invoice-payment entry, chart-of-account create/edit forms, journal-entry composer, and journal reversal/payment void/invoice void reasons.
- Admin: user creation fields except password; safe user-profile edit fields; settings fields except connection credentials, secrets, proofs, and transient confirmation state. User/profile and settings saves recheck the latest record/baseline; a changed baseline blocks save and retains the draft.
- Requests: request creation, request-item edits, request comments/notes, return notes and quantities, and item-level approval/adjustment drafts. Request and return quantities are revalidated against fresh status, item baselines, and stock/return availability before submit; table/bulk selections remain transient and restored drafts never submit automatically.
- Projects: create/edit form values, assignment-search text, and list filters. Edit drafts retain their `updatedAt` baseline and cannot overwrite a newer project.
- Products: stock-adjustment fields; create-product scalar fields; product-edit fields and safe existing-gallery ordering; and product-costing fields. New-product image selections, substitute-product selections, local files/object URLs, upload progress, and pending confirmation state are not stored. If the product-edit draft included local files, the editor warns that those files must be selected again. Product edit/costing drafts with stale `updatedAt` values are retained but cannot be saved until reloaded.
- Inventory Grid: active sheet, sparse changed cells, new-row scalar fields, category-creation fields, and shared optional-column choices. Row tokens, image URLs/files, editor/selection/busy state, and mutation results are not restored. Restored grid work does not autosave; changed or unavailable baselines require explicit review/reapply or discard before saving.
- Workbook Import Wizard: step, mappings, preview, and row filters are retained only for the job identified by the current `?job=` URL. The source workbook `File`, extracted files, and upload progress are not stored; commit/retry actions remain explicit.

## Safety behavior

- Restoring values only repopulates UI state. It does not replay a mutation.
- Save/cancel/discard paths clear their associated draft; failed saves keep the draft.
- Authentication cleanup removes page-state entries across routes/entities.
- When an entity baseline changes, retained edits remain visible and saving is blocked rather than silently rebasing them. Request-item and return drafts are checked again against freshly fetched server state at submission time.
- If session storage is blocked, current-tab memory fallback works, but a same-tab refresh cannot restore that memory-only state. Entries over the size cap are dropped rather than silently restoring an older draft.

## Inventory Grid API and licence check

Installed and resolved: `ag-grid-community@36.3.0` and `ag-grid-react@36.3.0`, React, client-side row model. No package or licence change.

| Preserved state | Community API/module | Restore behavior |
| --- | --- | --- |
| Sorting, text/number filters, grid scroll | `GridStateModule`, `initialState`, `stateUpdated` | Persist only `sort`, `filter`, and `scroll`; validate current column IDs and values. |
| Existing column visibility/order/width | Existing `ColumnApiModule` layout flow | Remains independent; partial initial state does not replace preferences. |

Official 36.3.0 documentation and installed declarations checked 2026-12-14: [Grid State](https://www.ag-grid.com/archive/36.3.0/react-data-grid/grid-state/), [API](https://www.ag-grid.com/archive/36.3.0/react-data-grid/grid-api/), [runnable state example and source](https://www.ag-grid.com/archive/36.3.0/examples/grid-state/grid-state/reactFunctionalTs/), and [pricing/tier comparison](https://www.ag-grid.com/license-pricing/). The documentation example also demonstrates Enterprise-only features; this implementation imports only Community modules and stores none of those features. Official `ag-dev`/`ag-update` skills are not installed. No Enterprise feature or licence is introduced.

## Verification

`npm run test:page-state` covers scoped storage, sensitive-value filtering, page wiring, URL-backed product state, table sorting IDs, profile/return/request baselines, and retained product/inventory guards. `npm run test:website-orders` covers order expansion state. `npm run test:inventory-grid` covers sparse draft serialization, restore, stale-baseline detection, manual reapply, and inventory-grid behavior. The broader frontend test scripts, lint, production build, and `git diff --check` are run during handoff; browser checks are reported separately.
