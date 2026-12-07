# Official docs, demos, and source

## Evidence baseline

Reviewed 2026-12-03 against current AG Grid documentation frontmatter **36.3.0**.
Release tag: release-36.3.0; source commit:
0bfa458d832add005365c62732d613f6dd34b544.
Official skills reviewed at commit:
ef483f7f9e8cc9e5f359144d11317cd4094d5b8e.
Recheck these moving sources when using the skill. This skill does not install
AG Grid; check the consuming project's lockfile. The reference ERP repository
resolved 36.3.0 when the editing and dialog patterns were verified.

## Version-matched lookup

1. Inspect package-lock.json and node_modules/ag-grid-community/package.json;
   package.json may contain a range, not the installed version.
2. Current page: https://www.ag-grid.com/react-data-grid/value-setters.md
3. Archived page:
   https://www.ag-grid.com/archive/36.3.0/react-data-grid/value-setters.md
4. Build another URL by replacing the version and topic, not by guessing an API.
   Confirm the returned version. Older archives may not have Markdown; use the
   matching HTML or tagged source and report any unavailable evidence.
5. The official index https://www.ag-grid.com/llms.txt documents .md URLs and
   Accept: text/markdown. The form /topic/index.md is not the documented pattern.
   Do not infer the historical introduction version from current availability.

## Official skills and MCP

- Skills documentation: https://www.ag-grid.com/react-data-grid/skills/
- Source: https://github.com/ag-grid/skills
- ag-dev: https://github.com/ag-grid/skills/tree/main/skills/ag-dev
- ag-update: https://github.com/ag-grid/skills/tree/main/skills/ag-update
- MCP docs: https://www.ag-grid.com/react-data-grid/mcp-server/
- MCP source: https://github.com/ag-grid/ag-mcp

If installed, read ag-dev and its grid recommendations/documentation index before
coding. Use ag-update for migration analysis. "Use the skill" means consult its
instructions; it does not require another agent. If missing, official docs are
sufficient for this skill's fallback workflow.

The documented optional commands are `npx skills add ag-grid/skills` and
`npx skills update ag-grid/skills`. Do not run them without installation approval;
review destinations and selected skills first. Do not configure an MCP server
just to use this skill. Official advice to add Enterprise automatically is not
permission to incur licence obligations or override project constraints.

## Documentation map

All URLs below use the React root https://www.ag-grid.com/react-data-grid/ .
Append the topic and / for HTML or .md for Markdown; pin an archive version for
older installed packages.

| Need | Topic |
| --- | --- |
| Quick start, packages | getting-started, installation |
| Module list, development diagnostics | modules, dev-validation |
| Editing, editors, select | cell-editing, cell-editing-start-stop, cell-editors, provided-cell-editors, provided-cell-editors-select |
| Application-owned data and saves | value-setters, data-update-row-data, row-ids |
| Undo constraints | undo-redo-edits |
| Filters | filter-text, filter-number, filter-date, floating-filters, filter-quick |
| Row and range selection | row-selection, row-selection-single-row, row-selection-multi-row, cell-selection |
| Clipboard and fill | clipboard, cell-selection-fill-handle |
| Formulas and calculated columns | formulas, calculated-columns |
| Export | csv-export, excel-export, pdf-export |
| Analytical features | grouping, pivoting, tree-data, master-detail |
| Server data | row-models, infinite-scrolling, server-side-model |
| State | grid-state, column-state |
| Themes | theming, theming-migration, theming-compactness, theming-colors |
| Layout/design | grid-size, ag-grid-design-system |
| React behavior | react-hooks |
| Accessibility | accessibility, keyboard-navigation, rtl |
| Performance | dom-virtualisation, scrolling-performance, massive-row-count |
| Licensing | community-vs-enterprise, license-install |

Avoid stale slugs from the draft such as design-system, performance,
server-side-row-model, and filter-floating. Check llms.txt and the version's
navigation before concluding a feature is absent.

## Scenario-specific evidence

Runnable examples below are linked from the official documentation. GitHub
example directories were checked at the release tag; the source is often main.ts
with generated framework variants, not a checked-in React main.tsx.

Source prefix for the paths in the table:
https://github.com/ag-grid/ag-grid/tree/release-36.3.0/documentation/ag-grid-docs/src/content/docs/

| Scenario | Doc topic | Runnable example | Source path under prefix |
| --- | --- | --- | --- |
| Basic React grid | getting-started | https://www.ag-grid.com/examples/getting-started/quick-start-example/reactFunctionalTs/ | getting-started/_examples/quick-start-example/ |
| Controlled immutable edits | value-setters | https://www.ag-grid.com/examples/value-setters/read-only-row-data/reactFunctionalTs/ | value-setters/_examples/read-only-row-data/ |
| Select dropdown | provided-cell-editors-select | https://www.ag-grid.com/examples/provided-cell-editors-select/select-editor/reactFunctionalTs/ | provided-cell-editors-select/_examples/select-editor/ |
| Undo/redo | undo-redo-edits | https://www.ag-grid.com/examples/undo-redo-edits/undo-redo/reactFunctionalTs/ | undo-redo-edits/_examples/undo-redo/ |
| CSV | csv-export | https://www.ag-grid.com/examples/csv-export/csv-export/reactFunctionalTs/ | csv-export/_examples/csv-export/ |
| Saved state | grid-state | https://www.ag-grid.com/examples/grid-state/grid-state/reactFunctionalTs/ | grid-state/_examples/grid-state/ |
| Infinite rows | infinite-scrolling | https://www.ag-grid.com/examples/infinite-scrolling/simple/reactFunctionalTs/ | infinite-scrolling/_examples/simple/ |

Open the exact example before citing it as evidence for a plan. Some official
examples combine Community and Enterprise modules (especially undo, filters, and
state). Their imports are not a licence classification for every feature shown.

For another scenario, get the actual live-example URL from that version's doc
page and locate its _examples directory at the matching GitHub tag. Cite a
specific file/directory, not the monorepo root as if it demonstrated the feature.
If a generated sandbox is unavailable, name the limitation; do not fabricate one.

## Larger demo applications

- Performance: https://www.ag-grid.com/example/
- Finance: https://www.ag-grid.com/example-finance/
- HR: https://www.ag-grid.com/example-hr/
- Inventory: https://www.ag-grid.com/example-inventory/
- Demo source: https://github.com/ag-grid/ag-grid-demos
- Theme builder: https://www.ag-grid.com/theme-builder/

These are discovery entry points, not assertions that each demo is Community-only
or matches an installed version. Inspect the relevant app/package and revision
before using it as implementation evidence.
