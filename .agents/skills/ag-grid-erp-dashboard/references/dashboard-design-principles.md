# ERP grid design principles

Use the canonical Studio Admin page and existing table behavior as the starting
point. A grid is content inside the current dashboard, not permission to replace
its sidebar, navigation, page structure or shared UI. Keep protected components
unchanged. Do not add a universal wrapper until multiple real callers need one.

## Official starting points

- Design system: https://www.ag-grid.com/react-data-grid/ag-grid-design-system/
- Theming: https://www.ag-grid.com/react-data-grid/theming/
- Density: https://www.ag-grid.com/react-data-grid/theming-compactness/
- Theme builder: https://www.ag-grid.com/theme-builder/
- Layout: https://www.ag-grid.com/react-data-grid/grid-size/
- Accessibility: https://www.ag-grid.com/react-data-grid/accessibility/
- Keyboard navigation: https://www.ag-grid.com/react-data-grid/keyboard-navigation/
- RTL: https://www.ag-grid.com/react-data-grid/rtl/

Baseline reviewed against 36.3.0. Do not claim that high contrast or accessibility
started in a particular release without verifying that release's notes. Library
ARIA defaults do not make a custom renderer or complete page automatically
accessible.

## Plan the user's task, not a generic admin kit

1. Show identifiers and primary fields first. Right-align numbers and format
   dates/currency consistently with the existing app. Pin keys/actions only if
   needed; on narrow screens too many pinned columns can consume the whole grid.
2. Fit density to the work and existing tokens. Test zoom, long/localized text,
   and pointer/keyboard interaction before shrinking rows or click targets.
3. Add search, selection, export, actions and filters only when required. Prefer
   existing house controls; a basic table does not need a standard toolbar kit.
4. Decide explicitly between read-only display, inline editing and a separate
   form. Avoid accidental writes; indicate pending/success/error states and keep
   errors visible until the user can act. Enforce permissions on the server. A
   focused sub-workflow such as a record and its lines can use a dialog with two
   linked grids while the primary workspace stays single-screen, but do not turn
   ordinary CRUD into a modal by default. Verify Escape, focus return and the
   dialog's own loading/error states.
5. Add saved views only if requested. Persist user/tenant/module-scoped state,
   not row data or sensitive cell values, and handle invalid/old stored state.
6. Use explicit loading, empty and failed-fetch states; an empty result is not
   evidence that a network request succeeded.
7. Provide an accessible grid name and visible focus. Keep built-in keyboard
   paths working; custom buttons/editors must not trap focus. Label icon actions;
   show text for status instead of relying on colour alone.
8. Verify with keyboard, the target screen reader, zoom and high contrast.
   Review virtualization/DOM-order guidance: large virtualized grids can hide
   cells from screen readers. Evaluate pagination/DOM-order changes against
   measured performance rather than blindly disabling virtualization.
9. Choose a row model from payload size, memory, latency, server operations and
   device measurements. There is no universal 10k/100k threshold forcing SSRM.
10. Test narrow layouts and RTL if supported by the product; leave actions and
    primary identifiers reachable without rebuilding the dashboard shell.

## Design discovery

Official finance/HR/inventory demos and source are listed in docs-and-demos.md.
They provide interaction examples, not a new visual direction for this ERP.
If community references are useful, inspect the actual implementation first;
do not label another framework as AG Grid-based just because it has tables.

Avoid unsolicited charts/AG Studio, one-off per-page themes, inaccessible tiny
action buttons, hidden save failures, and Enterprise options in Community plans.
