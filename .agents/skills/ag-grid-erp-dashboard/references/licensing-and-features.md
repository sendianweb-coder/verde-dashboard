# Licensing and feature decisions

Baseline reviewed 2026-12-03: AG Grid 36.3.0 docs and the official pricing
comparison. Recheck the feature page and current terms before implementation or
purchase. A package import, runnable example, or missing watermark is not proof
of a valid production licence.

Primary sources:
- https://www.ag-grid.com/license-pricing/
- https://www.ag-grid.com/react-data-grid/community-vs-enterprise/
- https://www.ag-grid.com/react-data-grid/modules/
- https://www.ag-grid.com/react-data-grid/license-install/

## Community: free MIT, including production

| Requirement | API/feature | Qualification |
| --- | --- | --- |
| Sorting, pagination, row selection | sortable, pagination, rowSelection | Modern selection uses an options object, e.g. mode:'multiRow' |
| Text/number/date filters | agTextColumnFilter, agNumberColumnFilter, agDateColumnFilter | Register the corresponding Community filter modules |
| Basic floating filters | floatingFilter:true | Community with basic filters; a Set/Multi Filter remains Enterprise |
| Quick search | quickFilterText | Check compatibility with the chosen row model |
| Editable text/number/date/checkbox/select | editable, provided cell editors | Basic select is not Enterprise Rich Select |
| Undo/redo cell edits | UndoRedoEditModule, undoRedoCellEditing | Not operational with readOnlyEdit; external data updates can clear history |
| CSV download | CsvExportModule, api.exportDataAsCsv | Escape spreadsheet formula injection; CSV is not .xlsx |
| Basic on-demand server data | InfiniteRowModelModule, rowModelType:'infinite' | Application implements server sorting/filtering; not SSRM grouping/pivot |
| Save/restore supported state | GridStateModule, initialState, stateUpdated | Persist in the application; no automatic storage service |
| Custom renderers, theme, ARIA | Framework components, Theming API | Custom components still need accessibility testing |

Simple application-computed values can use valueGetter where appropriate. Do not
confuse that with the named **Calculated Columns** feature, which the 36.3
pricing matrix marks Enterprise.

## Enterprise: commercial licence for production

- Cell range selection, fill handle, formulas, calculated columns, Find, notes.
- Grid clipboard operations, native Excel export/import, PDF export.
- Rich Select, Set Filter, Multi Filter, Advanced Filter, batch editing.
- Row grouping, aggregation, pivoting, tree data, master/detail.
- Server-Side Row Model, enterprise tool panels, column/context menus, status bar.

Integrated Charts/product bundles have additional product scope: verify the
pricing matrix and chart licence documentation rather than assuming that every
Grid Enterprise key includes every chart feature.

## Pricing and evaluation

Do not bake the draft's $999 or $1,498 figures into a plan. The pricing page
reviewed here directs users to an online configuration or sales; those fixed
amounts were not present in the fetched text.

Current published guidance at review:
- Community is free under MIT, including production use.
- Online Enterprise purchases: internal applications with 1–10 developer licences.
- External/customer-facing applications of any team size, or more than 10
  developer licences: contact sales.
- All front-end developers on the project need a licence, including those not
  directly working with AG Grid/Charts; confirm seat/deployment scope with sales.
- Enterprise licences are perpetual and include one year of support/updates,
  subject to the current agreement and release coverage.
- Local Enterprise evaluation is possible without a key, with a watermark and
  console messages. A 30-day trial removes them and permits the documented trial
  use. Do not submit a trial form or accept terms on the user's behalf.

Record the quote, currency, application/deployment assumptions and date checked.
If no price can be verified, say "quote required" with the pricing link.

## Offer honest free alternatives

| Requested paid capability | Community alternative | Lost capability |
| --- | --- | --- |
| Excel export | CSV export | Workbook structure, styles, multiple sheets |
| Rich Select | Basic select editor | Rich content, search and advanced selection UX |
| Columns tool panel | Existing application visibility controls | Built-in enterprise panel UX |
| SSRM | Infinite rows or application server pagination | Built-in server grouping/pivot semantics |
| Grouping/pivot report | Server-generated report table | Interactive grouping/pivot UI |
| Excel-like formulas/clipboard | Plain editable CRUD grid | Spreadsheet semantics |

Offer alternatives, do not silently substitute them after the user has approved
Enterprise. If another installed export/report library meets the requirement,
explain that it is a separate integration, not a free AG Grid Enterprise API.
Do not install another library or reproduce a large paid feature without scope.
