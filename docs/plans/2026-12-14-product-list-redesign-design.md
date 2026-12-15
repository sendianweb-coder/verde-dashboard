# Product list redesign — approved design

## Reference and scope

Use the user-supplied `Verde_Product_Management_V2.html` as the layout reference for the existing shared admin/store-keeper product list. The user explicitly selected the full-reference implementation, with visible category buttons. Preserve the application's existing sidebar, topbar/global search, tokens, routes, and role-specific product actions; do not import the prototype shell, demo records, inline scripts, or hardcoded counts/timestamps.

## Layout and behavior

- Product Management/Inventory heading and action row: catalog CSV export, existing Inventory Excel navigation, super-admin-only WooCommerce sync, and existing Create Product dialog.
- One product workspace surface with real last-sync information where authorized, product/SKU search, visible category buttons (including All categories), stock-status buttons/counts, More filters, sorting, removable active-filter chips, results count, table, and pagination.
- Compact table: thumbnail/name/SKU, category, available/total/reserved stock, stock-health badge, QAR catalog price, admin-only cost price, and existing View/Edit/Deactivate actions.
- Advanced filters: min/max catalog price, minimum available quantity, reserved-stock-only, plus retain current Featured/Published filters. Validate nonnegative decimal values and price range ordering.
- Catalog-wide sorting: original/default order, name, lowest available stock, price ascending/descending. Preserve compatible existing URL/table sorting state and safe return-to-list behavior.
- Category and stock counts must reflect the full matching catalog, never the current page. Align stock-health filtering/counts with the real application definitions, not demo thresholds.
- CSV exports the complete filtered catalog, respects cost-field permissions and current sorting, and escapes spreadsheet formulas. Provide honest progress/failure feedback.
- Preserve URL filters, pagination, return-to-list/scroll behavior, drafts, and existing product actions. Filter/sort changes reset pagination.
- Responsive controls wrap/scroll without overflowing the viewport; the table can scroll horizontally. Use semantic labels, pressed states, keyboard-operable filters, accessible errors/loading/empty/retry states, and existing UI primitives.

## Architecture and security

Extend current product API/service query support with backward-compatible optional filtering/sorting/count capabilities. Reuse shared query predicates so rows, counts, and exports agree. Do not load the whole catalog just to count it or filter one page in the browser. No new dependency or database migration unless a concrete blocker requires approval.

Restrict the manual WooCommerce catalog-sync mutation to exact `SUPER_ADMIN` on the backend. Hide/disable the frontend trigger for every other role and avoid unauthorized status requests when status access is tightened. Inspect all manual trigger callers and relevant tests; do not accidentally revoke normal catalog editing, product gallery behavior, or unrelated inventory actions. Keep existing admin/super-admin cost visibility and store-keeper cost restrictions intact.

## Verification

- Backend regression tests: sync authorization (admin/store keeper/employee/accountant denied, super admin allowed), filter validation, correct catalog-wide matching/sorting, facet count consistency, and cost/financial field restrictions.
- Frontend checks: URL state round-trip, controls/filter chips/reset behavior, sort/export logic, role gates, safe CSV values, and preserving existing product-list navigation.
- Run frontend lint/build and applicable existing product/permission/navigation tests; server build and relevant authorization/product tests.
- Inspect rendered desktop/mobile layout if available through authorized browser tooling; explicitly report any unverified interactive behavior.

No deployment, commits/pushes, unrelated edits, or prototype demo data are included.

## Verification results

- Frontend products-list/navigation, CSV/URL-state, and permissions checks passed. Frontend lint/build passed with existing compiler/bundle warnings.
- Server catalog validation/shared-query and exact-super-admin authorization checks passed; server build passed.
- Read-only catalog integration passed against 1,121 local products, including counts, decimal stock boundaries, and ordering across pages.
- Refreshed the local API on port 3500. Live HTTP checks passed for SUPER_ADMIN, ADMIN, and STORE_KEEPER: real facets, price sorting, invalid price-range rejection, and cost exclusion for store keepers. Invalid-input sync requests verified super-admin authorization without actually invoking WooCommerce synchronization; other roles received 403.
- Existing global search HTTP regression check still passed after the API refresh.
- Existing unrelated validation test expects creation regularPrice to be mandatory, although HEAD already defines it as optional. The broader authorization command also retains a database pool in its existing settings test. These prevent claiming a clean full-suite result; no unrelated policy/test changes were made.
- Browser/screen-reader checks and production deployment were not performed. CSV pagination is not a transactional snapshot during concurrent catalog edits.
