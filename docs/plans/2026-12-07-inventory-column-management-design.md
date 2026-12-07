# Inventory column management — approved browser-local design

**Date:** 2026-12-07
**Status:** Implemented in the existing Community AG Grid migration branch

## Intent and scope

Inventory operators need to shape the dense grid for the category and role they are working in without changing the workbook for anyone else. The personal layout is deliberately separate from product edits and the Admin-only runtime setting that adds optional fields for everyone.

- **Manage columns** lives directly above the grid beside **Add product**.
- The compact popover searches currently available metadata fields, toggles visibility, and offers accessible Move up/Move down controls. Header dragging remains the fastest reorder path.
- Every personal change applies immediately and is persisted to this browser. The popover reports **Saved on this browser** or a storage-unavailable warning; it never enables the product Save action.
- **Reset view** restores the grouped metadata defaults (`Total Qty → UOM → Cost Price` where those fields are available) and all available data fields. System columns such as Draft and Needs attention are not part of the saved layout.
- Admins retain a separate **Add shared fields** action. It writes the existing runtime settings and therefore affects which fields are available to all users; it does not overwrite personal order/visibility.

## Persistence and safety

Preferences use a versioned local-storage key containing the authenticated role and category ID:

```text
verde:inventory-grid:columns:v2:<role>:<category-id>
```

Existing v1 keys are read once, migrated to the grouped order, written under v2, and removed when the new write succeeds. Later v2 reads preserve any user rearrangement; grouping is not re-applied on every normalize/read/write. Only data-column IDs from the current, role-allowed sheet metadata are accepted. Unknown stored IDs are dropped, newly available IDs append in metadata order, always-visible identity/time fields cannot be hidden, and restricted `costPrice` is filtered for non-Admin roles even if stale storage contains it. Malformed JSON, quota errors, private-mode restrictions, and missing browser storage fall back to the current metadata defaults without affecting workbook data or rendering.

AG Grid 36.3.0 Community column state (`getColumnState`, `applyColumnState`, `ColumnApiModule`) is used only for local order/visibility. Widths, sorting, filters, rows, drafts, tokens, edits, and server saves remain outside this preference. API-applied state is ignored by persistence callbacks so category changes, draft/error system columns, and refreshes do not churn or reset the saved layout.

## Verification basis

- Installed packages: `ag-grid-community@36.3.0` and `ag-grid-react@36.3.0`.
- Version-matched official docs checked: [Column State](https://www.ag-grid.com/archive/36.3.0/react-data-grid/column-state.md), [Grid State](https://www.ag-grid.com/archive/36.3.0/react-data-grid/grid-state.md), and [Community vs. Enterprise](https://www.ag-grid.com/archive/36.3.0/react-data-grid/community-vs-enterprise.md).
- No Enterprise package/module, backend change, dependency, product-save coupling, or shared UI change is introduced.
