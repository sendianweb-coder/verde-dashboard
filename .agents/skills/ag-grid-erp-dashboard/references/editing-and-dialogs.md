# Inline editing, draft rows, and grid dialogs

Baseline: AG Grid 36.3.0 with React. Read this with
`references/nextjs-integration.md` when a grid must edit in place, create a
record from a draft row, drive a second grid from row selection, or live inside
a dialog.

## Let the parent own rows and saves

For application-owned records, use `readOnlyEdit` and `onCellEditRequest`. The
grid reports the requested edit; the parent validates, persists, and supplies
new rows. Do not call `setDataValue` or mutate the row objects to simulate a
save.

```tsx
<AgGridReact
  readOnlyEdit
  onCellEditRequest={handleEdit}
  singleClickEdit
  stopEditingWhenCellsLoseFocus
/>
```

`onCellEditRequest` fires after editing stops. `event.newValue` is the proposed
value; the grid has not changed `event.data`. If server validation depends on
other fields, merge the edit into the complete row or form payload and run the
same validator the server uses. A partial patch such as "QID changed" may pass
client checks while the full form still has a duplicate or an invalid
combination.

On success, replace the affected row with the canonical server response. On
failure, keep the old data and show an accessible error; never clear the user's
input before the server confirms the write.

## Custom React cell editors in 36.x

Custom editors are controlled components. Receive `value` and report changes
with `onValueChange`; the value is not committed until editing stops. The old
imperative pattern of `forwardRef` plus `ICellEditor.getValue()` is not the 36.x
React contract.

```tsx
import type { CustomCellEditorProps } from "ag-grid-react";

export function MonthCellEditor({
  value,
  initialValue,
  onValueChange,
  stopEditing,
}: CustomCellEditorProps<unknown, string>) {
  let current = "";
  if (typeof value === "string") current = value;
  else if (typeof initialValue === "string") current = initialValue;

  return (
    <input
      type="month"
      value={current}
      onChange={(event) => onValueChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          stopEditing(false, event.nativeEvent);
        }
      }}
    />
  );
}
```

Use `initialValue` only as a fallback; `value` reflects the current editor
state. Let the grid own ordinary Escape cancellation. If a custom control
swallows Escape itself, stop editing from that control, but coordinate with any
surrounding dialog as described below.

## Register modules for features actually used

Missing modules usually fail at grid creation, not at typecheck or build. These
were verified against the 36.3.0 module list:

| Feature used | Module |
| --- | --- |
| `cellClass` or `cellStyle` | `CellStyleModule` |
| Custom `cellEditor` component | `CustomEditorModule` |
| Single or multi row selection | `RowSelectionModule` |
| `getRowNode`, row API methods | `RowApiModule` |
| `ensureIndexVisible`, scrolling API | `ScrollApiModule` |
| Built-in text, number, date editors | corresponding editor modules |

Register the union once in the nearest `AgGridProvider`; do not register the
same feature through several mechanisms. Enable `enableDevValidations()` in
development so missing modules surface clearly, then smoke-test in a browser —
a successful build does not prove module registration.

## Draft rows that create records

An always-present draft row is useful when creation should happen on the same
screen without a separate form. Keep the draft synthetic and distinguishable:

```tsx
const NEW_ID = "new-row";
const rows = [...serverRows, { id: NEW_ID, ...emptyDraft, isNew: true }];

function pinDraftLast<T extends { isNew?: boolean }>(params: PostSortRowsParams<T>) {
  const { nodes } = params;
  const index = nodes.findIndex((node) => node.data?.isNew);
  if (index >= 0 && index < nodes.length - 1) {
    nodes.push(nodes.splice(index, 1)[0]);
  }
}
```

- Give the draft a stable ID that cannot collide with a server ID.
- Exclude it from bulk actions, exports, and selection.
- Keep its values in a ref/state while the user moves between cells.
- Make only the fields needed to create the record editable; existing records
  may need different permissions or read-only fields.
- When required fields become valid, save; do not create a half-empty record.
- After success, clear the draft, reload canonical details, and select the new
  record. After failure, keep the draft and show the server message.
- Hide the draft when business rules no longer allow creation (for example, a
  fully paid month has no room for another payment).
- Guard double submits with a busy ref and enforce uniqueness/concurrency on
  the server. A draft row is UI state, not an idempotency mechanism.

## Selection that drives a second grid

Selection is UI state; do not store it in row data. Use the object form in 36.x:

```tsx
const rowSelection = useMemo<RowSelectionOptions>(
  () => ({
    mode: "singleRow",
    checkboxes: false,
    enableClickSelection: true,
    isRowSelectable: (node) => !node.data?.isNew,
  }),
  [],
);
```

Read the selected record in `onSelectionChanged`, reset any pending draft for
the second grid, and load that record's detail rows. After a reload, restore
selection deliberately:

```tsx
const node = gridRef.current?.api.getRowNode(selectedId);
if (node && !node.isSelected()) node.setSelected(true, true);
```

Check that the API and row node exist before calling them; refs are empty before
`onGridReady`, and the requested row may have been removed. Select the first
record only when the user has not already chosen one, so a background reload
does not clobber the current detail view.

## Master-detail inside a dialog

A focused sub-workflow (months and their payments, orders and their lines) can
live in a dialog while the primary workspace stays a single grid. Do not split
the primary screen into modals just because the dialog pattern is convenient.

- Mount one dialog instance near the grid and open it from the cell trigger;
  rendering one dialog per cell creates duplicate focus traps and state.
- Load detail rows when the dialog opens. Keep the trigger's displayed summary
  in sync with the canonical data after edits.
- Give each grid its own definite height inside the dialog and let the dialog
  own page-level scrolling. Register both grids under one provider.
- Reset draft rows, errors, selection, busy refs, and editing refs when the
  dialog opens. Stale refs can leave Escape trapped after a previous edit.
- Provide a named dialog title, description, and accessible status/error output.
  A grid inside a dialog still needs its own `aria-label`.
- Test Escape and focus return explicitly; a dialog layered over a grid has two
  keyboard owners.

### Escape while editing

A document-level Escape listener used by the dialog can run before the grid
cancels its editor, closing the dialog and discarding the edit. Track editing
and cancel the grid editors yourself, then prevent the dialog close:

```tsx
const editingRef = useRef(false);

<DialogContent
  onEscapeKeyDown={(event) => {
    if (!editingRef.current) return;
    event.preventDefault();
    monthsRef.current?.api.stopEditing(true);
    paymentsRef.current?.api.stopEditing(true);
  }}
>
  <AgGridReact
    onCellEditingStarted={() => { editingRef.current = true; }}
    onCellEditingStopped={() => { editingRef.current = false; }}
  />
</DialogContent>
```

Call `stopEditing(true)` to discard the edit. If the dialog has several grids,
cancel all of them. Avoid implementing Escape only inside a custom editor: the
ordering between the editor's key handler, the grid, and the dialog is brittle.
Verify both states — Escape while editing cancels the cell and keeps the dialog
open; Escape when idle closes the dialog.

## Themes inside dialogs

Pass the theme object to each grid:

```tsx
theme={resolvedThemeMode === "dark" ? darkTheme : lightTheme}
```

A wrapper class or `data-ag-theme-mode` attribute alone does not select a theme.
Use `themeQuartz.withParams(...)` for design tokens, or
`themeQuartz.withPart(colorSchemeDark)` for the built-in dark scheme. Keep theme
objects stable outside render. Check the dialog in both modes because it renders
through a portal that may sit outside the page's styling assumptions.

## Verification for editing workflows

- Unit-test pure helpers: validators, form-data builders, money/date formatting,
  and merge-one-field-into-full-form logic.
- In the browser, verify: type and commit; Enter; Escape cancels an editor and
  does not close a surrounding dialog; Escape when idle closes it; rejected save
  keeps the typed value and shows the error; duplicate and over-limit cases;
  draft-row hiding when creation is no longer allowed; selection drives the
  second grid; reloads preserve the intended selection; light and dark themes;
  console clean.
- Check missing modules by exercising `cellClass`, custom editors, selection,
  and scrolling at runtime. Typecheck and build cannot catch a missing module.

## Sources

Checked against the 36.3.0 archive:

- Custom editors: https://www.ag-grid.com/archive/36.3.0/react-data-grid/cell-editors/
- Start/stop editing: https://www.ag-grid.com/archive/36.3.0/react-data-grid/cell-editing-start-stop/
- Single-row selection: https://www.ag-grid.com/archive/36.3.0/react-data-grid/row-selection-single-row/
- Modules: https://www.ag-grid.com/archive/36.3.0/react-data-grid/modules/
- Theming colours: https://www.ag-grid.com/archive/36.3.0/react-data-grid/theming-colors/
