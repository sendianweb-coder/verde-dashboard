# Product editing and in-app sheet synchronization

## Outcome

Let authorized staff view all product details and edit user-managed product fields from the product detail page. The form and in-app inventory sheet share the product database; external Excel file synchronization is out of scope, as confirmed by the user.

## At a glance

```mermaid
flowchart LR
  Detail[Product detail] --> Form[Edit product form]
  Form -->|Validated changes + base version| API[Product update API]
  Sheet[In-app inventory sheet] -->|Changed cells + row version| Save[Workbook save API]
  API --> DB[(Shared product database)]
  Save --> DB
  DB -->|Product response| Detail
  DB -->|Regenerated snapshot| Sheet
  API --> WP[Existing WordPress sync]
  Save --> WP
```

Both screens read the same records. Refresh safely after saving; reject stale edits rather than overwriting newer changes. Arrows show the proposed flow, not real-time subscriptions. WordPress syncing retains existing manual-save behavior.

## Approach

### Frontend layout

Reuse the shared product detail page and existing dialog/form primitives; do not introduce a new UI library or route.

```text
Product detail                         [Edit product] [Back]
Product name · SKU · Category
[Total quantity] [Reserved quantity] [Available quantity]
[Descriptions and product specifications]
[Publishing / pricing / other details]
[Stock adjustment]              [Movement history]

+---------------- Edit product ------------------+
| Product name                    SKU            |
| [........................]     [............]  |
| Category                        Latin name     |
| [Select..................]     [............]  |
| Specifications / descriptions                  |
| Image URL [.................................]  |
| [Choose image] [Preview] [Remove image]          |
| Pricing / publishing / advanced fields         |
| Total stock: use stock adjustment               |
| Reserved and available: calculated, read-only   |
|                                                |
|                     [Cancel] [Save changes]     |
+------------------------------------------------+
```

- **Confirmed:** the full edit form is Admin-only; Store Keeper permissions and existing stock-adjustment visibility are unchanged. Server authorization remains authoritative.
- Add the detail-page Edit action via a `canEdit` prop on the shared page; only the Admin wrapper enables it. Add an Edit row-menu action on the Admin products list that opens the same controlled dialog, without nesting dialog triggers inside dropdown items.
- Cover all current workbook columns: SKU, name, Latin name, pot size, display height, price, total quantity, image, published and updated-at. Quantity and metadata exceptions below are explicit, not silently omitted.
- Total quantity is shown with an **Adjust stock** action leading to the existing separately submitted stock-adjustment section. Reserved and available quantities remain read-only. Catalog Save never submits quantity changes; explain that stock adjustment saves separately.
- Keep deactivate/reactivate behavior outside the ordinary catalog Save and behind existing confirmation patterns. Do not expose an activation control that cannot be reached after deactivation.
- Preserve Verde tokens, flat surfaces, compact actions and existing table patterns from `DESIGN.md` and `.interface-design/system.md`.
- Use two columns when labels and controls fit; stack at narrow widths. Keep dialog title and actions reachable with a scrollable body.
- Load current product details before initializing the dialog. Display “Not provided” for absent optional details; an empty catalog is not an error. Disable Save during upload/save, but otherwise validate on submission.
- On normal save failure, retain all draft values. On a conflict, retain the draft and explain that the record changed; offer Reload latest with discard confirmation. Never silently replace a dirty form during refetch. Cancel/Escape/outside-click with changes opens the existing confirmation pattern.
- On success, close the dialog, announce “Product saved” and update the detail immediately from the authoritative response. If sync fails after a successful database save, distinguish “Saved; WordPress sync failed” from a failed product save; use the existing audit/retry path.
- Label controls, connect errors to fields, focus the first invalid field, and preserve dialog focus trapping and focus return.

### Field coverage and contracts

| Form section | Fields and behavior |
| --- | --- |
| Identity | `name`, `sku`, `slug`, `categoryId`; validate nonblank names/SKUs and unique SKU, allow clearing category. Preserve existing SKU on load; no automatic case conversion on unrelated edits. |
| Descriptions and specifications | `description`, `shortDescription`, `latinName`, `potSize`, `height`, `unitOfMeasure`, `shape`, `origin`, `colorType`, `potType`. Keep display height distinct from shipping height. |
| Pricing | One regular-price input sends `regularPrice` and the backend mirrors `price`. Expose `salePrice` to Admin only through a deliberate authorized response contract; it is currently stripped. Optional `costPrice`/`sellingPrice` use the existing costing API and a separate explicit Save costing action, not an implicit second catalog write. |
| Image | Primary `imageUrl`: paste HTTP(S) URL, select JPEG/PNG/WebP, preview, replace or clear. No gallery redesign. |
| Inventory | Total/reserved/available stock shown; total changes through separate adjustment. `lowStockAmount`, `backordersAllowed` editable. Treat `stockStatus` as stock-policy-managed; do not allow an inconsistent independent override. |
| Catalog | `published`, `featured`, `catalogVisibility`, `tags`, `brand`, `position`, `allowReviews`, `purchaseNote`, `shippingClass`. |
| Dimensions | `weightKg`, `lengthCm`, `widthCm`, `heightCm`; validate supported precision, positive values when set, and nullable clearing. |
| Advanced | `attributes`, `meta` as labeled JSON-object editors in a collapsed section; preserve unknown keys and values unless explicitly edited; reject malformed/non-object JSON. Only fields safe for authorized catalog writes are submitted. |
| Record metadata | `id`, `woocommerceId`, `createdAt`, `updatedAt`, `lastSyncedAt`, `costMethod` read-only; `isActive` shown with the existing separate status action. |

Do not base the new edit schema solely on `createProductSchema.partial()`: its fields, minimum price, SKU transformation and payload shape do not match full editing. Use the existing `updateProductSchema` export with an explicit update contract; preserve create behavior. Normalize decimal strings for form inputs without converting null to zero, and send only dirty fields. Distinguish unchanged/omitted fields from deliberate `null`/cleared values.

### Image upload flow — confirmed URL and file support

Reuse `uploadStagedInventoryImage` / `useUploadStagedInventoryImage` and existing 5 MB JPEG/PNG/WebP validation; do not use `uploadInventoryGridProductImage`, which only allows unpublished products without an image. Keep the selected file local with an object-URL preview until Save; validate the whole form first, upload once, then include its returned URL in the version-checked product PATCH. Retain the uploaded URL after a PATCH failure so retry does not upload twice. Revoke preview URLs on replace/close. A canceled/failed save after upload can leave unused WordPress media; do not delete existing images or uploaded media automatically.

### Synchronization and backend dependencies

The existing product PATCH pushes to WordPress, but accepts no quantity fields. These changes are prerequisites, not claims about current behavior:

1. Extend `PATCH /products/:id` with `expectedUpdatedAt` plus dirty editable fields; return the updated product in the existing `{ success, data }` envelope. Atomically compare version and update; return a human-readable 409 on conflict and 404 for missing/inactive records. Preserve compatibility for other callers without leaving the new editor unguarded.
2. Align nullable clearing, decimal types, SKU/category validation, Admin-only sale-price visibility and server-managed field protection. Define consistent regular/legacy price mirroring in form and workbook paths. Reuse the existing costing and stock endpoints rather than a second unrestricted write path.
3. Make workbook version checks atomic inside its transaction. Preserve stock movements and ensure quantity edits use the accounting-safe transaction logic; do not call an independently committing stock function from inside a larger transaction. Prevent the Woo echo path from bumping product versions for unchanged values.
4. Keep WordPress publishing after the local transaction and use existing audit/retry handling. Surface failed downstream sync separately from local persistence. Update `server/docs/openapi.json`; do not weaken the global formatter's restricted-field policy for other roles.
5. On either UI mutation, invalidate both product and workbook query families. Refresh active read-only product details; mark workbook data stale **without remounting a dirty Univer session**. Offer Refresh when clean and a visible reload/conflict path when dirty. Category edits must refresh old and new category sheets, including transition to uncategorized.
6. Other tabs are not live subscribers. On tab return or explicit Refresh, check for new data: refresh clean views, prompt dirty views, and retain server-side version guards. No WebSockets, cross-tab broadcast system or external XLSX connector in this scope.

```mermaid
sequenceDiagram
  actor Admin
  participant Form as Product form
  participant Media as Existing media upload
  participant API as Product API
  participant DB as Shared database
  participant Sheet as In-app sheet
  Admin->>Form: Edit fields / optionally select image
  Form->>Form: Validate dirty fields
  opt New file selected
    Form->>Media: Upload on Save
    Media-->>Form: Hosted image URL
  end
  Form->>API: PATCH dirty fields + expectedUpdatedAt
  API->>DB: Atomic version check and update
  alt Version matches
    DB-->>API: Updated product
    API-->>Form: Saved product + explicit sync outcome
    Form->>Sheet: Mark cache stale; refresh only when safe
    Sheet->>DB: Reload through workbook API
  else Product changed elsewhere
    API-->>Form: 409 conflict
    Form-->>Admin: Keep draft; offer reload/discard confirmation
  end
```

The same version-check principle applies in reverse when the sheet saves after a form edit. Separate stock/cost actions have their own success/error messages; never imply a multi-request save is atomic.

The approval feedback requires durable actor history for product-form edits. Add a dedicated `ProductEditAudit` table and additive migration, recording actor, product, changed fields and before/after values in the same transaction as the product edit. Workbook edit audits already record actor and changes separately. No new dependency is expected. Roll back by removing the new edit entry points while retaining compatible API behavior; never reset product data. Reuse existing logs and WordPress sync audits for failure diagnosis.

## Resources and reuse

Confirmed existing files, relative to `frontend/`:

- `src/pages/shared/ProductDetailPage.tsx` — shared detail display and stock adjustment.
- `src/pages/admin/ProductDetailPage.tsx` and `src/pages/store-keeper/ProductDetailPage.tsx` — role wrappers.
- `src/components/admin/products/CreateProductDialog.tsx` — React Hook Form, Zod and dialog patterns.
- `src/hooks/useProducts.ts`, `src/api/products.api.ts`, `src/types/product.ts` — existing update hook/API/types; align with actual protected/nullable decimal responses and add the existing costing API call if needed.
- Proposed `src/components/admin/products/EditProductDialog.tsx` — grouped, controlled edit form; do not refactor the create dialog merely to share a few inputs.
- `src/lib/productEdit.ts` (proposed) — only pure draft/default/dirty-payload conversion needed to test the form; no generic schema framework.
- `src/pages/admin/ProductsPage.tsx` — existing row action menu and controlled selected-product state.
- `src/api/inventoryWorkbook.api.ts`, `src/hooks/useInventoryWorkbook.ts` — reuse staged upload; keep preview/file state local to the form.
- `src/hooks/useInventoryWorkbook.ts`, `src/pages/shared/InventoryGridPage.tsx` — workbook state and cache lifecycle.
- `src/lib/validators.ts`, `src/components/shared/FormField.tsx`, `src/components/shared/DialogFormActions.tsx` — validation and accessible form reuse.

Backend dependencies (workspace-root paths): `server/src/routes/products/{validators,controller,index}.ts`, `server/src/services/productService.ts`, `server/src/services/inventoryWorkbook/{columns,service,saveMapper,types}.ts`, existing WordPress inbound/outbound sync services, and `server/docs/openapi.json`.

## Steps

- [x] Confirm Admin-only editing and URL plus file image support; keep external Excel out of scope.
- [x] Identify the field matrix, existing forms/hooks and current backend contract gaps.
- [x] Recheck current source/diffs before implementation; preserve unrelated work already present in both repositories.
- [x] Backend: add/test nullable dirty-field updates and authorized response fields; implement atomic conflict detection, consistent price handling and safe sheet stock writes. Update OpenAPI.
- [x] Frontend: align `Product`/update payload types, explicit edit validation, default-value conversion and dirty payloads; include version and nullable clearing.
- [x] Implement the grouped dialog with URL/file image preview and upload-on-save; add independent stock/cost actions and explicit status handling.
- [x] Expand shared detail sections; wire Admin detail/list edit actions without enabling other roles.
- [x] Update product/workbook hook invalidation and safe clean/dirty refresh behavior; preserve unsaved grid rows, images and drafts.
- [x] Add focused tests, run verification, and review the final diff for unrelated changes before handoff. No commit/push unless separately requested.

## Verification

- Pure frontend regression tests using the repository's existing `.test.mjs` pattern: defaults, unchanged values, dirty-only payloads, zero versus null, optional clearing, SKU preservation, decimals, malformed JSON, duplicate-SKU/server errors and version inclusion. Do not claim an aggregate frontend test runner already exists.
- Mutation/cache checks: both query families become stale after form or sheet saves; no dirty workbook remount, no automatic reset of dirty forms, and affected detail/movement queries refresh after stock adjustment.
- Backend tests: non-Admin catalog PATCH denied while existing workbook permissions remain unchanged; protected fields rejected; allowed optional fields clear; missing ID returns 404; simultaneous same-version saves allow exactly one winner; price mapping and reserved-stock invariants hold; movement/accounting changes commit with stock.
- Round-trip each current sheet column and each additional form section. Test form → sheet and sheet → form, rename/SKU edits, category moves/clearing, and uncategorized products without inventing a synthetic category sheet.
- Image checks: URL, replace, clear, invalid type/over 5 MB, timeout, failed PATCH after successful upload, retry without duplicate upload, and cancel without changing the product. Verify replacement works for already-published products with images.
- Failure checks: network errors preserve drafts; stale form/sheet saves conflict; successful local save with failed WordPress sync is reported accurately; separate stock/cost saves cannot be mistaken for catalog success.
- UI checks at 320 px, typical tablet and desktop widths and 200% zoom: keyboard open/save/cancel, visible focus, modal focus return, first invalid field focus, associated error text, screen-reader status announcements and no clipped actions.
- Run frontend focused checks plus `npm run lint && npm run build`; run backend `npm run build` and targeted service/route tests using a disposable test database for concurrency. Never reset the data-bearing database.
- Planning only: source inspection was performed; no implementation tests, rendered UI checks or live integration checks have been run for this document.

## Open decisions

No blocking user decisions remain. Confirmed: in-app sheet only, Admin-only full editing, and image URL plus upload support. Proposed stock/cost actions save separately and system-managed fields remain read-only, explicitly shown in this plan for approval.

Residual risks: WordPress uploads may leave unused media if the later product save fails; dirty views in other tabs are not updated live. Address these with clear statuses and conflict protection, not automatic deletion or silent overwrite.
