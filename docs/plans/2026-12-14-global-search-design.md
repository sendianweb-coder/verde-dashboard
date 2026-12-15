# Global Topbar Search — Approved Design

Date: 2026-12-14

## Scope

- Replace the employee-only Topbar catalog submit with a role-aware global search dropdown for all authenticated staff roles.
- **Dropdown only.** There is no global results page.
- Searchable groups: **Products, Requests, Users, Projects, Orders** only. No accounting or audit records.
- Search starts at **2+ trimmed characters**, debounces **~300 ms**, caps input at **100 characters**, renders **max 5 results per group**.
- Each result row shows a title, subtitle, and status when available.
- No financial fields in the search response or UI (no product prices/costs, order totals, invoices, or payment data).

## Server Endpoint

`GET /api/v1/search?q=<term>`

- One authenticated endpoint. Route roles: `ADMIN`, `STORE_KEEPER`, `EMPLOYEE`, `ACCOUNTANT`; `SUPER_ADMIN` passes through the existing staff role hierarchy. Customers are denied.
- Query validation: `q` is trimmed, min 2 chars, max 100 chars (Zod, HTTP 400 on invalid input).
- Response envelope: `{ "success": true, "data": { "results": SearchResult[] } }`.
- Lightweight DTO per result:
  - `category`: `products | requests | users | projects | orders`
  - `id`: product/user/project id, formatted `REQ-xxxxxx` reference, numeric WooCommerce order id string, or formatted `ORD-xxxxxx` reference
  - `title`, `subtitle`, `status`
- Bounded database work: one query per allowed group, `LIMIT 5` / `take: 5`. No new dependency, index engine, or schema migration.
- Case-insensitive matching uses explicit `LOWER(...)` / `LOCATE(...)` SQL where text columns use binary collation, matching the existing `productService` approach.

### Role and Category Matrix

| Role | Products | Requests | Users | Projects | Orders |
|---|---|---|---|---|---|
| ADMIN / SUPER_ADMIN | Yes | Yes | Yes (excludes `SUPER_ADMIN` user records) | Yes | Website (WooCommerce) orders |
| STORE_KEEPER | Yes | Yes | No | Yes | Website (WooCommerce) orders |
| EMPLOYEE | Yes | Own only (`requesterId = user.id`) | No | Yes | Own legacy/internal orders only (`customerId = user.id`) |
| ACCOUNTANT | No | No | No | Yes | No |

### Fields and Matching

- **Products:** active products matched by name/SKU. DTO: name, SKU, category, stock status. No price/cost.
- **Requests:** matched by full or partial public reference (`REQ-xxxxxx`, case-insensitive, or numeric ref), with exact references ranked first. DTO id/title use `formatPublicReference('request', publicId)`. Employees see only their own requests, matching existing request ownership. Subtitle shows project/requester; status is request status.
- **Users (ADMIN/SUPER_ADMIN only):** matched by name/email, excluding `SUPER_ADMIN` records. Subtitle shows email/role; status shows active/inactive.
- **Projects (all staff roles):** active projects matched by name. Existing project read behavior is unchanged (not assignment-scoped, not tightened or expanded). Subtitle shows client/location; status shows active/inactive.
- **Website Orders (ADMIN/SUPER_ADMIN/STORE_KEEPER):** matched by order number, customer name/email, or numeric WooCommerce id. Destination is the existing website order detail page using the numeric WooCommerce id (`/admin/orders/:id` or `/store-keeper/orders/:id`). Internal `ORD` records are not returned for these roles because no compatible detail page exists for them.
- **Legacy/Internal Orders (EMPLOYEE only):** matched by full or partial formatted `ORD-xxxxxx`/numeric reference or customer (own name/email), with exact references ranked first. DTO id/title use `formatPublicReference('order', publicId)`. No financial fields (no `totalAmount`). Destination is the employee orders list with minimal URL filtering.

## Destinations

Server permissions choose what each role can search; the frontend validates the entity id/reference shape and builds the role-specific route:

- Products: ADMIN/SUPER_ADMIN -> `/admin/products/:id`; STORE_KEEPER -> `/store-keeper/products/:id`; EMPLOYEE -> `/employee/requests/new?search=<product name>`. Explicit catalog search links reset saved category, stock, and pagination filters so the match is not hidden; request-form drafts remain intact.
- Requests: `REQ-xxxxxx` -> `/admin/requests/:ref`, `/store-keeper/requests/:ref`, `/employee/requests/:ref`. Routes use formatted public references, never CUIDs.
- Users: ADMIN/SUPER_ADMIN -> `/admin/users/:id`.
- Projects: `/admin/projects/:id`, `/store-keeper/projects/:id`, `/employee/projects/:id`, `/accountant/projects/:id`.
- Website orders: numeric id -> `/admin/orders/:id` or `/store-keeper/orders/:id`.
- Legacy orders: `ORD-xxxxxx` -> `/employee/orders?order=ORD-xxxxxx`; `EmployeeOrdersPage` filters its own orders list by the selected reference and offers a clear-filter action.

WooCommerce numeric identifiers stay distinct from internal `ORD-xxxxxx` references; frontend navigation rejects mismatched id shapes instead of producing broken links.

## Frontend UX

- New `GlobalSearch` component in the Topbar, visible to all staff roles; replaces the old employee-only submit.
- 300 ms debounce; only requests at 2+ trimmed chars. Input is bounded to 100 chars. Results are grouped with labels and max 5 per group.
- Accessible combobox/listbox:
  - Input has `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-autocomplete="list"`, `aria-activedescendant`.
  - Result list uses `role="listbox"` with grouped `role="option"` rows (`aria-selected`).
  - Keyboard: `ArrowDown`/`ArrowUp` move selection, `Enter` opens the selected result, `Escape` closes the dropdown.
  - Outside click/pointer-down closes the dropdown.
- Mobile usability: fluid search width in the Topbar; dropdown width bounded by viewport so it does not overflow narrow screens.
- States: debouncing/loading indicator, no-results message, error message with Retry button.
- Stale-result protection:
  - Only settled current text (debounced value equals current trimmed query) is requested/rendered; changing the text hides previous results while debouncing.
  - TanStack Query keys are scoped to `userId`, `role`, and query.
  - Identity/role change resets query, debounced value, open state, and active selection.
  - Input selection clears the query and closes the dropdown after navigation.

## Verification Plan

- Server focused tests:
  - Query validation (trim/min/max), route role authorization.
  - Role/category boundaries and hidden superadmin filtering.
  - Employee owner filtering for requests and legacy orders.
  - Case-insensitive search conditions, max-5 limits, and bounded queries.
  - Public reference parsing/formatting, WooCommerce numeric id separation, no financial fields.
- Frontend focused tests:
  - Destination mapping per role, public reference validation, order id separation, grouping, employee orders filter URL.
- Frontend required checks: `npm run lint && npm run build`.
- Server required checks: typecheck/build and relevant test script(s).

## Non-Goals / Limits

- No results page, no full-text index, no new dependencies, no database schema change.
- No accounting/audit categories.
- No accounting module access or project assignment scoping changes.
- No browser or screen-reader verification, deployment, or production changes.

## Implementation Verification

- `cd frontend && npm run test:search`: role-safe destinations and UI wiring self-checks.
- `cd server && npm run test:search`: mocked SQL boundary, validation, role, DTO, reference, limit, and error propagation checks.
- `cd server && node -r dotenv/config node_modules/ts-node/dist/bin.js --transpile-only src/services/globalSearch.integration.test.ts`: read-only local database checks. Uses existing records only; refuses remote/production databases. Product SKU, request exact/partial matching and ownership, website-order identity, accountant scope, and SQL-literal input passed. No internal orders existed locally, so that database check was skipped; its SQL ownership predicate and reference mapping are covered by the unit checks.
- Frontend lint/build and server build passed. Existing unrelated React Compiler and bundle-size warnings remain.
- No new dependencies, migrations, commits, or changes to unrelated work.
