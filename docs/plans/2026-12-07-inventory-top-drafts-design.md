# Inventory top drafts — approved design

**Date:** 2026-12-07  
**Status:** Approved for the existing Community AG Grid implementation

## Intent

Adding a product should feel like inserting a temporary record into the operator’s
workspace, not like navigating to the end of a filtered/sorted inventory list.
The grid keeps its compact Airtable-inspired white canvas, navy text, thin gray
dividers, and blue focus accent. The existing `Draft` column labels unresolved
rows as **New product** and keeps the existing Discard action.

## Interaction

- Add product creates a synthetic draft for the active category and partitions it
  into AG Grid’s pinned top rows. Drafts are newest first, directly below the
  header, and the first editable field starts editing automatically.
- Existing body sorting and filtering are untouched. Adding a draft does **not**
  clear the user’s filter; pinned rows remain visible independently of body
  filtering.
- All unresolved drafts stay pinned, including client validation and create
  errors. Saved drafts move back to the ordinary body until the existing clean
  reload replaces them with canonical persisted products.
- Selection remains limited to persisted products. Save, Discard, image upload,
  validation, permissions, autosave/manual save, and undo continue through the
  existing page-owned handlers.

## Implementation notes

`partitionInventoryGridRows` is a small pure adapter seam: it returns
`pinnedTopRows` and `bodyRows`, sorts pinned drafts by their local creation
sequence, and accepts the unresolved draft ID set so a successfully created
synthetic row can return to the body without changing persistence semantics.
Focus uses `getPinnedTopRow()` and `startEditingCell({ rowPinned: 'top' })` for
pinned nodes; ordinary rows retain `ensureNodeVisible` behavior.

## AG Grid / Community verification

- Installed and resolved packages: `ag-grid-community@36.3.0` and
  `ag-grid-react@36.3.0`.
- Pinned top row support is Community `PinnedRowModule` with
  `pinnedTopRowData`; no Enterprise module or new dependency is used.
- Version-matched references checked: AG Grid 36.3.0 archive editing guidance
  (`https://www.ag-grid.com/archive/36.3.0/react-data-grid/cell-editing-start-stop/`),
  modules (`https://www.ag-grid.com/archive/36.3.0/react-data-grid/modules/`),
  and the repository’s Community licensing reference
  (`.agents/skills/ag-grid-erp-dashboard/references/licensing-and-features.md`).
- The official Community tier supports this row-data, editing, filtering,
  selection, and pinned-row approach. No range clipboard, fill, formula, or
  other Enterprise capability is introduced.

## Acceptance checks

The adapter regression check asserts newest-first ordering, body/pinned
partitioning, and selective unpinning for a created draft. Full project lint and
production build remain required; browser verification of focus, filtering, and
pinned-row rendering is a residual runtime check.
