---
name: ag-grid-erp-dashboard
description: >-
  Research, plan, and implement AG Grid tables for React/Next.js ERP dashboards.
  Use whenever AG Grid, ag-grid-react, its column definitions, editors, modules,
  theming, licensing, upgrades, or grid errors are mentioned. Also use for ERP
  spreadsheet-like editing, inline editors, draft/new rows, row selection,
  grouped/pivoted/master-detail grids, payroll or two-grid AG Grid dialogs,
  clipboard, fill handle, formulas, Excel/CSV export, or large server-backed
  tables when AG Grid is used or being evaluated—even if research or planning
  was not requested.
  Verify version-matched official documentation and Community/Enterprise tiers
  before proposing code. Do not trigger for unrelated variable renames, plain
  HTML tables, spreadsheet-file processing, or existing TanStack tables unless
  AG Grid adoption is part of the request.
license: MIT
---

# AG Grid ERP Dashboard

Use **research → plan → implement** for feature work. For a focused pricing
question or bug, research the relevant facts and answer or diagnose directly;
do not generate a feature plan or replace a working table unnecessarily.

## Scope and prerequisites

- Read project instructions, existing table implementations, package.json, and
  package-lock.json first. Use the resolved installed version, not a semver range,
  for API decisions. Keep AG Grid packages on matching versions.
- If AG Grid is absent, record **not installed**. Agree on a target version before
  adding packages; skill installation does not authorize application changes.
- This repository uses npm and canonical Studio Admin UI in src/. Do not replace
  dashboard pages, navigation, sidebars, or shared UI without explicit permission.
  Do not modify src/components/ui/ or src/components/calendar/ or use archive/.
- No extra skills, MCP servers, paid packages, or licences are installed by this
  skill. Ask before adding them. Never infer a licence from a dependency alone.

## 1. Research

### Consult official skills when available

Read the installed **ag-dev** skill before AG Grid planning or coding, and
**ag-update** for package migrations. These are skills to consult, not permission
to spawn subagents. If absent, continue with official version-matched docs and
report the absence; do not silently install them or claim to have used them.
See references/docs-and-demos.md for the upstream source and opt-in install.

Official guidance cannot override repository restrictions or the user's scope
and budget. In particular, do not automatically add Enterprise to fix a missing
module. Explain the feature tier and obtain approval first. Prefer the built-in
feature when the user has approved it rather than hand-rolling a substitute.

### Verify, do not recall

1. Find the version-matched documentation via the official skills, an already
   configured AG Grid MCP server, or the AG Grid documentation archive.
2. Prefer Markdown: remove the trailing slash and append .md, or request
   Accept: text/markdown. Check returned version/frontmatter. A missing archive
   page is a limitation, not permission to use current APIs in an older project.
3. Check feature tiers against the pricing comparison and feature page. Consult
   references/licensing-and-features.md; prices and tiers must be rechecked.
4. Open a relevant runnable example and its source. Record exact URLs and the
   checked version/date. If unavailable, say so instead of inventing a link.
5. Read references/nextjs-integration.md for React/App Router work, and
   references/dashboard-design-principles.md for dashboard UX work.

The bundled references were reviewed against 36.3.0; they are a starting point,
not a claim about whatever version the consuming project has installed.

## 2. Plan only the requested feature

Classify the task: CRUD list, dashboard widget, editing sheet, analytical report,
or server-backed view. Identify the current table and whether replacing it is
actually necessary. Prefer the existing implementation if it meets the need.

For feature implementation, write AG_GRID_PLAN.md (or a task-specific path if
that file already covers another feature). Do not overwrite unrelated plans.
For a small fix, give a short plan in the response instead.

Include:
- Required features only, mapped to tier, exact option/API, and needed modules.
- Docs, a scenario-specific runnable demo, source, and checked version/date for
  each feature. Label unresolved evidence explicitly.
- Client-side rows, Community Infinite Row Model/server pagination, or Enterprise
  Server-Side Row Model chosen from measured data size, latency, server filtering,
  and grouping needs—not a hard-coded row-count threshold.
- Row ownership, stable IDs, validation, permissions, persistence, and failure
  feedback for edits. UI editability is not server authorization.
- Existing design tokens and layout; do not add a standard column kit, toolbar,
  saved views, undo, or exports unless requested.
- For Enterprise: existing licence status, required product/seat/deployment
  scope, current quote or pricing link, and a clearly labelled Community
  alternative with its functional trade-off. Never promise a fixed seat price.

### Plan format

```markdown
# AG Grid Plan: <feature>
- Installed version: <resolved version or absent>
- Target version: <if changing> | Framework: <actual> | Tier: <required>
## Feature matrix
| Requirement | Tier | Option/API + modules | Doc | Live demo | Source |
| --- | --- | --- | --- | --- | --- |
## Architecture
- Existing implementation and exact files to change:
- Row model and data loading:
- Edit validation, authorization, save/error handling:
- Theme and relevant design tokens:
## Licence impact
- Community only, or approved Enterprise scope and verified pricing/quote.
## Sources
- Version, date checked, source URLs, and unresolved evidence.
## Acceptance checks
- Only the requested behaviors; include failure and permission cases for writes.
```

## 3. Implement from verified APIs

Use assets/erp-grid-template.tsx only when a new grid is needed and its target
version is compatible. It is a lean Community **controlled-row starter**, not a
complete CRUD screen. The parent owns rows, validation, saves, and failure UI.
It intentionally has no add/delete, export, undo, or saved-view implementation.

- Establish a client boundary. "use client" does not disable prerendering;
  use next/dynamic with ssr:false inside a Client Component only if necessary.
- Provide only required modules using the installed version's supported pattern.
  Enable development validation before creating a grid. For 36.x use
  enableDevValidations(); older versions require their documented equivalent.
- Give the grid a definite height. Keep row IDs unique and stable, and object
  props/column definitions referentially stable.
- Prefer the Theming API for new v33+ work. Do not mix it with legacy theme CSS;
  do not migrate an existing legacy theme without scope to do so.
- Do not duplicate props in useState(rows). For application-owned rows, use
  readOnlyEdit and onCellEditRequest; validate, persist, then supply new rows.
  Grid-owned editing is a different valid model; do not conflate the two.
- Built-in undo/redo does not operate with readOnlyEdit. External data updates
  can clear grid-managed undo history. If undo is required, plan compatible
  state ownership and test it rather than enabling a misleading flag.
- Reuse house controls/renderers without changing protected shared sources.
  Preserve keyboard navigation, visible focus, loading/empty/error feedback,
  and server-side authorization. Escape or reject unsafe export values.
- For inline editing, draft rows, custom cell editors, selection-driven detail
  grids, or grids inside dialogs, read references/editing-and-dialogs.md. In
  36.x, custom React editors are controlled through `value`/`onValueChange`, not
  `forwardRef` plus `ICellEditor`. Missing feature modules (`CellStyleModule`,
  `RowSelectionModule`, `CustomEditorModule`, `RowApiModule`, and others) fail at
  runtime, not typecheck. A dialog's Escape handler must cancel grid editors and
  prevent the close when an edit is active.

## Debugging order

1. Reproduce the failure; capture initialization console errors.
2. Inspect container height and the actual client/SSR boundary.
3. Check package versions, missing modules, and development validation output.
4. Check stable getRowId, row ownership, updated references, and callbacks.
5. Check legacy CSS/Theming API mixing and licence/module errors.
6. Make the smallest root-cause fix and add a regression check.

## Verification and reporting

Run relevant project tests, typecheck/lint, and build when code is integrated.
Check the grid in a browser when available: keyboard edit/cancel (including
Escape while editing inside a dialog), permissions, invalid/rejected saves,
loading/empty states, height/overflow, theme, and console. For draft/new-row
flows, also verify rejected input stays visible, selection drives the correct
detail rows, and a fully-paid/complete record hides the draft row. Test only
requested export/undo/state features. Do not call file presence or compilation a
functional grid test.

Use evals/evals.json for behavioral checks and evals/trigger-eval.json for
trigger evaluation. These are test inputs, not measured accuracy. Keep model
benchmarks/description optimization opt-in; report runs and limitations honestly.
Reload the agent after adding this project skill so it can discover the metadata.

## Read on demand

| Need | File |
| --- | --- |
| Docs lookup, official skills, runnable demos and source | references/docs-and-demos.md |
| Feature tier, pricing, exports and free alternatives | references/licensing-and-features.md |
| Client boundary, modules, rows, saves, themes | references/nextjs-integration.md |
| Inline editors, draft rows, selection, dialog Escape and themes | references/editing-and-dialogs.md |
| Density, controls, accessibility and large-data UX | references/dashboard-design-principles.md |
| New Community grid starter | assets/erp-grid-template.tsx |
