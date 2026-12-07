# Inventory product gallery — consolidated implementation plan

Date: 2026-12-07. **Planning only. Implementation, backend/schema changes and live operations are not authorized.**

## Confirmed decisions

- Multiple images in one horizontally scrollable inventory Image cell, with multi-file upload and click-to-inspect large view.
- Uploads append; existing images are not replaced wholesale.
- First ordered image is the main storefront image; remaining images form its gallery. This is unrelated to the product's Featured merchandising switch.
- Maximum **5 images per product**. Preserve existing larger galleries; never truncate them. Block additions at/above the cap while permitting inspection, reorder and removal.
- Existing-product upload, reorder, Make main and removal apply immediately, independently of Save inventory.
- Link successful uploads immediately; failed files remain individually retryable/removable.
- Admin and Store Keeper can mutate galleries; enforce product access and upload-reference ownership server-side.
- The **app is authoritative** after initial full-gallery hydration. Its latest gallery overwrites direct WordPress gallery changes on sync.
- Removal unlinks from the product only; never delete WordPress Media Library attachments.

## Recommended layout and remaining defaults

Use a compact strip in the existing `imageUrl` column (retain its ID for saved layouts), approximately 270px wide and resizable, retaining current 44px grid rows:

```
[1 Main] [2] [3] [next partly visible…] | [+ Add]  4/5
          horizontal scrolling         fixed action
```

Thumbnail click opens one shared viewer/manager named with product and SKU. Include a large fit-to-area image, Previous/Next, Fit/100%, a thumbnail strip, Add images, Move earlier/later, Make main and Remove from product. Done closes the viewer; it does not save or undo immediate changes. Empty cells still show Add. Broken images keep their slot and accessible error state.

Keep current inventory-only Airtable styling, Inter, white surfaces, navy text, blue actions and quiet borders. Do not redesign the shell or shared UI.

Proposed defaults to approve with this plan:
- JPEG/PNG/WebP, existing **5MB per-file** limit; backend must also decode files and enforce dimension/pixel budgets before accepting them.
- Upload selected files in selection order, initially sequentially for predictable immediate linking and modest memory usage. After a failed file, continue subsequent files. A later retry appends at the end and never silently replaces the current main image. Explicit Make main remains available.
- Failed/pending selections reserve capacity until removed; server enforces the five-image limit transactionally against concurrent additions.
- Draft files upload immediately as owned staged media; link them only when the user explicitly creates the product. Never create an incomplete product automatically.

## Existing implementation findings

Read-only source research found:
- `server/prisma/schema.prisma`: existing `Product.imageUrl` and ordered `ProductImage(url, altText, sortOrder)` relations, but no gallery attachment ID.
- `server/src/services/productService.ts` and `routes/products/validators.ts`: product creation already accepts multiple images, currently capped at **8**. Align new additions across entry points to 5 without deleting historical data.
- `server/src/services/inventoryWorkbook/imageUploadService.ts`: current grid upload replaces the remote main image before local save. It is not an append/stage-only operation.
- `server/src/services/productWordPressSyncService.ts`: scalar-image writes can truncate galleries; historical retry payloads can overwrite newer ordering.
- `woocommerceProductMapper.ts`, `woocommerceSyncService.ts`, `woocommerceWebhookService.ts`: inbound paths currently retain primarily the first URL rather than canonical full gallery records.
- `csvImportService.ts`: currently discards later Images URLs. Workbook import carries single-image URLs and has a reusable attachment ledger, not a general concurrent-upload deduplication guarantee.
- Frontend `InventoryDataGrid.tsx`, `InventoryGridPage.tsx`, `gridAdapter.ts`: scalar renderer and workbook cells; current draft and persisted upload behavior differ.

Source/schema inspection is not inspection of live database rows, remote plugin versions or actual existing gallery counts.

## Canonical data and API

Extend existing ProductImage relations with nullable WordPress attachment ID and site identity; retain URL/alt/order. In the same transaction, project the first URL to Product.imageUrl, or null for an explicit empty gallery. Use collision-safe sort-order updates because existing positions are unique per product.

Track gallery revision, latest desired sync revision/status, and whether historical gallery hydration is complete. Unknown legacy galleries are not empty galleries. Preserve URL-only references until attachment IDs can be safely resolved; do not infer IDs from filenames.

Keep workbook cell primitives unchanged. Add typed row metadata for product identity, ordered image descriptors, gallery revision and sync state. Do not stringify gallery arrays into cells.

Use an authenticated stage-only upload API returning durable owned upload references and attachment IDs. It must not associate media to Woo products by itself. Gallery operations append, reorder or unlink against expected revision, commit canonical relations/projection/audit/latest sync intent, and return fresh workbook concurrency metadata.

Immediate gallery saves must reconcile fresh tokens and image baseline without submitting or overwriting unsaved price/quantity edits. Scalar saves/autosave must not replay stale galleries. Draft creation resolves staged references in its product/stock transaction with a durable mutation ID to prevent duplicate creation.

## Upload and WordPress linking

1. Validate a selected file and upload it to WordPress Media Library through the backend; credentials never reach the browser.
2. Record the returned attachment ID durably. Append its owned reference to the app gallery and advance revision.
3. Sync the complete latest ordered attachment list to WooCommerce:

```json
{"images":[{"id":101},{"id":205},{"id":309}]}
```

The first entry is main; subsequent entries are gallery. Explicit clear sends `images: []`. Use existing IDs rather than repeated `{src}` sideloading.

For products without a Woo ID, stage media without requiring a Woo product ID; create/reconcile the remote product through existing SKU linking, then apply the latest gallery even when an existing SKU is found.

Serialize outbound writes per product and supersede stale sync intents. Retry current canonical state, never historical gallery payloads. Old responses cannot mark newer revisions synced. Inbound webhook echoes/direct remote changes cannot replace pending/newer app state. There is no claim of atomic cross-system consistency.

## Failure behavior

- Per-file failure: keep successful linked images; expose Retry/Remove for failed files. No successful file is uploaded again on normal retry.
- Upload succeeded but app association failed: retain durable reference; retry association, not upload.
- Upload timeout with unknown remote outcome: do not blindly POST again. Reconcile using a verified correlation mechanism or require operator resolution; WordPress core does not document upload idempotency keys.
- App saved but Woo failed: show **Saved in app · Website update failed** and retry the latest revision without re-uploading media.
- Sync disabled/unlinked: show the actual state, not Website synced.
- Local stale revision: retain intended edits and fetch/reconcile latest app state; app authority over WordPress does not mean silently overwriting another app user's concurrent changes.
- Unlink last image: explicit confirmation and empty-gallery sync. No Media Library deletion or implicit publication changes.
- Role/logout during work: ignore stale UI completions, retain reconcilable server operations, release local blob URLs safely.

## Implementation phases and gates

1. **Approve plan and backend scope.** Retain frontend feature branch. Create a separate server feature branch before backend edits; leave server main untouched until authorized.
2. **Backend model/contracts and preservation.** Add schema migration, canonical gallery operations, durable upload results/revisions and validation. Update every scalar create/edit, inbound/outbound sync, CSV/workbook import and retry path before enabling gallery writes.
3. **Historical reconciliation.** Design an idempotent dry-run that preserves existing ProductImage rows and hydrates complete Woo galleries for linked products. Resolve mismatches explicitly. Running this against any real environment requires separate approval.
4. **Frontend.** Lightweight gallery cell and one shared accessible viewer; immediate per-file/mutation feedback; draft handling; concurrency baseline integration. Preserve category tabs, saved columns, permissions, pinned drafts, stock edits and manual/autosave.
5. **Verification.** Pure frontend tests, backend tests against disposable DB/media fixtures, lint/build both projects, isolated browser QA, then separately authorized staging WordPress verification. No production writes as part of tests.

Likely surfaces: frontend inventory components/page/types/API/hooks/grid utilities/CSS; server Prisma schema/migrations, product and workbook/gallery services/routes/validators, upload middleware, Woo client/mappers/sync/webhooks, CSV/workbook import and OpenAPI documentation. Reuse existing layers; no Enterprise dependency or generic media-management framework.

## Acceptance checklist

- Append preserves main and existing gallery; successful uploads link independently, failed retries append without duplication or main-image surprise.
- Five-image cap holds under pending selections and concurrent requests; old over-limit galleries remain intact.
- Reorder/Make main/unlink update canonical order, legacy first URL and Woo IDs; Featured toggle unchanged; shared media survives unlink.
- New-product draft retries never duplicate product/stock records and preserve successful attachment references.
- Gallery mutation refreshes tokens while unsaved scalar values survive; scalar autosave cannot truncate galleries.
- Existing remote galleries hydrate completely; price-only changes, CSV/workbook import and sync retries cannot discard images.
- Delayed older sync cannot overwrite latest desired order permanently or mark it synced; latest-state retry restores app authority.
- Unknown upload outcomes do not trigger blind duplicate uploads; per-file and app/website failure states are honest.
- Viewer supports keyboard navigation, focus trap/return, Escape, zoom/fit and broken images; grid navigation remains usable, including pinned drafts/fullscreen.
- Profile large categories: lazy small thumbnails, one viewer, virtualization retained, no full-size image download in every cell, bounded memory and blob cleanup.

## Primary sources

- WordPress media REST: https://developer.wordpress.org/rest-api/reference/media/
- WordPress authentication: https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/
- WooCommerce product image schema: https://developer.woocommerce.com/docs/apis/rest-api/v3/products/#product---images-properties
- Woo first-image/gallery controller semantics: https://github.com/woocommerce/woocommerce/blob/trunk/plugins/woocommerce/includes/rest-api/Controllers/Version3/class-wc-rest-products-controller.php
- Installed AG Grid Community 36.3.0 renderer guidance: https://www.ag-grid.com/archive/36.3.0/react-data-grid/component-cell-renderer/
- Keyboard guidance: https://www.ag-grid.com/archive/36.3.0/react-data-grid/keyboard-navigation/

## Verification boundary

Planning/source research and official documentation review only. No implementation, migration, tests/builds for this gallery feature, live API/DB/media access, commits, pushes or deployments. The illustrated layout is a concept, not a functioning implementation.
