# Inventory product gallery — approved plan and verification report

Date: 2026-12-07. Implementation was authorized separately after planning. Sharp was subsequently approved as the only new backend dependency. This report replaces the optimistic initial implementation log; source and executed checks are authoritative.

## Confirmed behavior

- Multiple images in the existing horizontally scrollable inventory Image cell (`imageUrl` colId retained), multi-file upload, and one large viewer/manager.
- Uploads append. First ordered image is the storefront main image, unrelated to the Featured merchandising switch.
- Maximum **5 images including pending selections**. Preserve historical larger galleries without truncation; allow inspection, reorder and removal, but no additions at/above the cap.
- Existing-product append/reorder/Make main/unlink apply immediately, independently of Save inventory. Successful files link independently; failed files remain individually retryable/removable. Retry appends and never implicitly changes main.
- Draft files stage immediately as owned media and associate only at explicit product creation. Never create an incomplete product automatically.
- Admin and Store Keeper mutate galleries; server validates access, owned references, MIME, size, real decoding and dimension/pixel limits.
- Initial complete remote hydration is distinct from unknown/omitted images. After safe initial hydration, latest app gallery is authoritative on outbound sync; direct WordPress edits cannot replace app intent.
- Unlink removes only a product association. No WordPress Media Library deletion. Gallery changes do not toggle Featured or implicitly change publication.
- Unsaved scalar inventory edits survive image operations, revision recovery, category/viewer interaction and failed uploads.

## UI direction

Keep the existing inventory-only Airtable-like styling, Inter, white surfaces, navy text, blue actions and quiet borders. Do not redesign the shell or shared UI.

Retain 44px grid rows and a resizable approximately 270px Image column:

```
[1 Main] [2] [3] [next partly visible…] | [+ Add]  4/5
          horizontal scrolling         fixed action
```

One product/SKU-named Radix viewer contains fit/100%, previous/next, thumbnails, Add images, Move earlier/later, Make main, confirmed Remove/Remove all and website retry. Done closes it, not a save/undo. Broken images keep their slot and error label. Empty cells retain Add. Cells expose a quiet unsynced-state indicator; the viewer explains the state.

JPEG/PNG/WebP, 5MB/file, minimum 16px per side, maximum 12,000px per side and 40 million decoded pixels (all frames included). Sequential per-row upload order is retained; different rows have independent busy ownership. Pending/queued/uploading work prevents session reload and draft creation. Invalid/over-cap selections are rejected without creating extra reserved slots.

## Canonical model and safe flows

### Data and API

- `ProductImage` is the ordered canonical relation, with nullable verified attachment ID/site. `Product.imageUrl` projects the first image, or null for explicit empty.
- Gallery revision, latest sync revision/status/error, hydration completeness/date, and durable unhydrated edit journal live on Product. Relation order/projection/revision change transactionally; CAS detects racing writes.
- Workbook cells remain primitives. Typed `rowGalleries` metadata carries images/revision/sync state alongside row identity tokens.
- Gallery upload/link/mutate/retry/discard routes require authentication and Admin/Store Keeper authorization. Destructive REMOVE/CLEAR/REORDER require `expectedRevision`. Reorder accepts an exact permutation, with no arbitrary 50-image ceiling.
- Browser appends use owned upload references, not trusted arbitrary attachment IDs. Product-create image entries may supply an owned `uploadId`; arbitrary attachmentId/siteUrl fields are rejected. Legacy URL-only image inputs remain compatible.
- Legacy scalar image changes edit only main, preserve other associations, journal unhydrated intent, and return refreshed canonical gallery/projection/concurrency data.
- Workbook product creation initializes the canonical gallery in the same product/stock/import-row transaction. Embedded images reuse the fingerprint ledger attachment ID only when its URL matches the selected import image; mapped URL-only images remain URL-only. No extra media upload is performed.

### Initial hydration

- A full remote `images: []` is a verified complete empty baseline. An omitted or invalid array remains unknown.
- Initial hydration preserves historical app associations and replays durable APPEND/REMOVE/CLEAR/REORDER/SET_MAIN edits over the complete remote baseline. BLOCKED/PENDING/FAILED local intent is not replaced; owned LINKED uploads are not orphaned.
- Hydration claims the exact revision/status/completeness with CAS inside the caller's transaction. A racing mutation wins safely instead of being deleted.
- Matching remote/local data clears stale BLOCKED/error state. A differing desired gallery becomes PENDING after verification. Later inbound edits do not replace the hydrated app gallery.
- New associations to linked unverified products first verify the complete remote gallery to enforce capacity. If verification is unavailable, the upload reference remains staged for link-only retry rather than accepting a potentially sixth image.
- Retry website update can perform initial verification, then publish the latest canonical gallery. No bulk backfill has been implemented or run.

### Outbound WordPress synchronization

- All product CREATE/update/gallery/audit retry paths share one per-product process-local queue, reload current Product+ordered images **inside** the queue, and send the full canonical gallery when verified. Explicit clear sends `images: []`.
- Known IDs use `{id}`; URL-only legacy rows use `{src}`. IDs are never guessed from filenames.
- Completion is revision-CAS guarded. A revision change during an outbound request triggers a fresh latest-state write before releasing that writer, not merely a status change.
- Existing SKU adoption applies the current full payload before returning success; it does not skip images or other fields.
- CSV cannot claim remote verification. Linked legacy galleries are not seeded/truncated from one CSV URL; CSV creates publish all canonical images. New CSV galleries above five are rejected, never truncated; larger remote historical galleries must enter through verified website hydration. Workbook image retries preserve/project existing canonical relations and never falsely mark a linked unknown gallery COMPLETE.
- Disabled sync remains unsynced with an explicit disabled explanation, not “Website synced”.

### Durable upload and create replay

- The browser persists an actor/file-fingerprint operation key before sending bytes, retains it through lost responses/reselection, and removes the local lookup only after acknowledging a stage result.
- `ProductGalleryUpload` records actor, operation ID and byte fingerprint **before** the remote POST. STAGED/LINKED replay returns the original result. UPLOADING/UNKNOWN never blindly POST again; conflicting file/key is rejected. Definitive 4xx failure can retry the same operation. Ambiguous results remain durable even after UI removal; an unresolved identical fingerprint cannot be bypassed by a fresh key in a later request.
- Remote upload success followed by a lost ledger-write/response is not claimed exactly-once: it intentionally remains an operator-reconcilable UPLOADING/UNKNOWN operation, rather than duplicating media.
- `InventoryProductCreation` claims an actor-scoped mutation key in the product/stock/staged-association transaction. Identical create replay returns the original product, with no second stock movement. A different body under the same key conflicts; SKU uniqueness is not the replay mechanism. Legacy scalar-only clients may omit the key; gallery drafts always send it.
- Explicit discard/reload/unmount/session changes release known staged refs and local blob URLs, never remote media. Late upload responses are ignored and their refs discarded where authorization still permits it. Unresolved/unauthorized cleanup needs the operational gate below.

### Revision recovery

- On 409 GALLERY_REVISION_CONFLICT, the frontend fetches the current workbook row, refreshes gallery/revision/token and scalar baseline, but preserves unsaved scalar values (including edits made during the refresh).
- Row-only recovery retains the original session ID, sheet/category metadata and row/display coordinates even when external changes reorder the server workbook. Save acknowledgements therefore cannot rotate another product's token/baseline. Tokens identify product/category/SKU/timestamp, not server row positions. A category move requires explicit reload rather than adopting a category-bound token into the old sheet.
- Uploaded media references remain retryable as links only. A destructive intended gallery action is retained visibly, not blindly replayed. Explicit review/confirmation is required against latest data; reordered key sets must still match, so concurrent images cannot be silently dropped.
- Session generation and actor/role checks reject stale completions. Per-row locks are released only by their owning session.

## Branches and boundaries

- Server: `feat/inventory-product-gallery` (unchanged branch).
- Frontend: `feat/inventory-product-gallery`, created from current `main` while preserving all dirty files before frontend changes.
- No commits, pushes, deployments, live migrations, schema application, backfill, database access or real WordPress/Woo/media calls. Tests use installed Prisma types with fake persistence or an explicitly unreachable placeholder URL; the multipart test uses loopback-only HTTP fixtures and fake persistence.

## Verification executed

Backend (`server/`):

- `npm run test:gallery`: pure gallery checks; real Sharp JPEG/PNG/WebP full-pixel decode checks; payload/SKU reconciliation checks; **32 mocked orchestration/service scenarios**; updated safe loopback staged multipart/replay fixture.
- Service scenarios cover verified-empty/blocked/matching hydration, hydration CAS, app authority, delayed overlapping outbound writes, SKU adoption with full gallery, durable stage result/UNKNOWN replay (including a new-key attempt), owned-reference/count rejection, product/stock/owned-association replay and changed-body rejection, both import paths, CSV new-gallery cap/historical preservation, initial legacy capacity verification, required destructive revision and >50 reorder validation, product attachment ownership, overlapping pending upload replay, owned discard lifecycle, disabled sync, and latest-state audit retry.
- Decode checks include valid JPEG/PNG/WebP, corrupt/truncated/header-only/spoofed files, minimum dimensions, side/pixel budgets and >5MB rejection. Decoding streams all raw output; metadata-only validation is not used as proof of valid pixels.
- `npx prisma validate`, `npx prisma generate`, `npx tsc --noEmit`, `npm run build`: passed. Generate does not access/apply a DB schema.
- OpenAPI JSON parsed successfully (82 paths). Destructive revision, owned refs, replay IDs and refreshed gallery response contracts updated.

Frontend (`frontend/`):

- `npm run test:inventory-grid`: full existing grid adapter suite plus gallery tests, queued/uploading/failed reload guard, scalar baseline/revision reconciliation, retained non-replayed intent, delayed mocked workbook refresh preserving in-flight edits, browser-persisted upload-key replay/actor isolation, and recovery → dirty delta → acknowledgement → second-save regression with externally shifted A/B rows and fresh scalar old values.
- `npm run lint`: zero errors; existing DataTable `react-hooks/incompatible-library` warning remains.
- `npm run build` (includes `tsc -b`): passed; existing bundle-size and Node module-register deprecation warnings remain.
- Impeccable mechanical detector ran once: advisory palette/type/radius mismatches against broad DESIGN.md, including the intentionally preserved inventory-blue styling. No unrelated design-system rewrite performed.
- `git diff --check` in both repos: passed.

## Final two P1 regressions — reproduced and corrected

- **Frontend token cross-wiring:** with A at session row 1 and B at row 2, the refreshed workbook moves A to row 2. Before correction, the actual `recoverGalleryRow` → `buildDirtyChanges` → `reconcileSaveResponse` helpers plus the page's acknowledgement mapping gave B `saved-token-a` on its next save. The regression failed with that exact token mismatch. Recovery now keeps original session coordinates and sheet metadata in both row and baseline; A's old price advances to the latest server price, A is clean after acknowledgement, and B submits its own token and original price. Category moves are rejected without altering the session.
- **Workbook first-append loss:** the actual mocked `runImportJob` → post-commit WordPress sync → `appendOwnedUploads` chain previously sent only `[{id: 2}]`, dropping the imported main image. It now sends `[{id: 1}, {id: 2}]`; canonical image 1 is asserted present before the create transaction commits. A persistence-failure injection rolls back product and stock before any outbound write. URL-only imports (including a mapped URL different from the embedded image), failed-image/disabled-sync creation, and legacy scalar product-create remain compatible.
- Unlinked scalar-only legacy sync no longer marks hydration COMPLETE with an empty canonical relation. It transactionally normalizes/writes the canonical local gallery, advances rather than resets its revision, clears already-applied unhydrated edits without replaying them, and reloads before outbound payload construction. Losing the revision/timestamp CAS sends no stale gallery and does not mark COMPLETE. Linked UNKNOWN hydration stays unknown unless a complete remote verification succeeds.

Final checks rerun after these corrections:

- `frontend/`: `npm run test:inventory-grid`, `npm run lint`, `npm run build` (including `tsc -b`) — passed. Existing DataTable incompatible-library warning and Vite chunk-size/Node deprecation warnings remain.
- `server/`: `npm run test:gallery` (32 mocked orchestration scenarios, real local Sharp decode checks, payload/reconciliation checks and loopback-only multipart fixture), `npx tsc --noEmit`, `npm run build` — passed. Build regenerated the installed Prisma client only; it did not apply a schema or connect to a database. The import regression blocks and counts unexpected media-client construction; no new media calls occurred.
- `git diff --check` in both repositories — passed. No commits, pushes, deployments, dependency additions, database operations, migrations or real WordPress/Woo/media calls were performed for this follow-up.
- Source verification rechecked installed/locked AG Grid Community/React **36.3.0** and its archived row-ID/Community guidance. No grid API, paid feature or UI redesign was needed; `ag-dev`/`ag-update` are not available in this session.

These are deterministic source/helper and fake-persistence checks, not browser or real MySQL/Woo sign-off. All release gates below remain open, including real database migration/locks, deployed Sharp and WordPress checks, keyboard/browser QA, bulk hydration, retained STAGED/UPLOADING/UNKNOWN reference operations and the process-local single-writer constraint.

## Dependency and release gates — not verified by these tests

1. **Migration review/apply:** the additive `20261207120000_product_gallery` file includes the gallery journal, actor/operation upload ledger and create replay table. It has not been applied anywhere. Review collation/FKs and deploy only with separate authorization; never reset the data-bearing DB.
2. **Outbound single-writer gate:** the queue is **not cross-process**. Deploy one outbound writer until an approved shared queue/lock coordinates all processes/replicas. No cross-system atomicity, distributed ordering or crash-recovery claim is made. A process crash can leave PENDING/UNKNOWN work requiring retry/reconciliation.
3. **Sharp platform gate:** lockfile resolves Sharp **0.35.6** (libvips 8.18.8). Real decode verified on local Node **26.13.1 / macOS arm64**. Published runtime requirement is Node >=20.9.0 (Node-API v9); prebuilt Linux x64 requires glibc >=2.28 or musl >=1.2.5 and SSE4.2. Production Node/libc/architecture/native optional binaries were not inspected. Install on the deployment platform with optional dependencies and run a native decode smoke test there; do not copy macOS node_modules to Linux. `npm install` reported 34 repository dependency advisories (17 moderate/15 high/2 critical); no broad audit-fix/upgrade was attempted.
4. **Staged-ref lifecycle gate:** no automatic TTL/media deletion job was added. Before rollout, approve the staging retention duration and an operator runbook for expired STAGED/FAILED refs and UPLOADING/UNKNOWN outcomes. Reconcile ambiguous remote outcomes against WordPress before changing their ledger state; never delete media or reset UNKNOWN to retryable without that verification. Create replay keys must remain available across the supported retry window. Logout/role cleanup can fail authorization and leave refs for this process.
5. **Unverified integration:** no disposable-DB engine/locking test, real Woo/WordPress upload/webhook/storefront test, deployed migration rehearsal, browser/manual keyboard/focus QA, or large-category performance profiling. Mocked transaction/CAS/orchestration assertions are not evidence of real MySQL isolation or multi-process safety. Historical full-gallery bulk reconciliation/dry-run tooling remains a separately approved phase, not implemented here.

## Primary sources checked

- WordPress Media REST: https://developer.wordpress.org/rest-api/reference/media/
- WordPress authentication: https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/
- Woo product image schema: https://developer.woocommerce.com/docs/apis/rest-api/v3/products/#product---images-properties
- Woo first-image/gallery semantics: https://github.com/woocommerce/woocommerce/blob/trunk/plugins/woocommerce/includes/rest-api/Controllers/Version3/class-wc-rest-products-controller.php
- AG Grid Community 36.3.0 cell renderers and keyboard guidance (fetched again during the preceding pass): https://www.ag-grid.com/archive/36.3.0/react-data-grid/component-cell-renderer/ and https://www.ag-grid.com/archive/36.3.0/react-data-grid/keyboard-navigation/ . Final identity follow-up rechecked https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-ids/ and https://www.ag-grid.com/archive/36.3.0/react-data-grid/community-vs-enterprise/ .
- Sharp installed 0.35.6 constructor/output/install docs: https://sharp.pixelplumbing.com/api-constructor/ , https://sharp.pixelplumbing.com/api-output/ , https://sharp.pixelplumbing.com/install/ . Context7's closest version-matched indexed reference was v0.35.5; installed 0.35.6 types/runtime and published installation requirements were checked as well.
