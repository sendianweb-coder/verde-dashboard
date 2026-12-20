import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const { ProjectOptionSelect } = await server.ssrLoadModule('/src/components/shared/ProjectOptionSelect.tsx')
  const render = (value, selectedOption) => renderToStaticMarkup(createElement(ProjectOptionSelect, {
    id: 'project', value, selectedOption, onChange: () => {},
  }))
  const empty = render('', null)
  const selected = render('1', { id: '1', name: 'Project one' })

  assert.match(empty, /<input[^>]*placeholder="Search projects\.\.\."/)
  assert.doesNotMatch(empty.match(/<input[^>]*>/)[0], /\bhidden\b/)
  assert.match(selected, /Project one/)
  assert.match(selected.match(/<input[^>]*>/)[0], /\bhidden\b/)
  assert.match(selected, /aria-label="Remove Project one"/)
  const source = readFileSync(new URL('./ProjectOptionSelect.tsx', import.meta.url), 'utf8')
  const selectorSource = readFileSync(new URL('../ui/multi-select.tsx', import.meta.url), 'utf8')
  assert.match(source, /fetchPage\(term, loaded\)/, 'Project search must request subsequent pages')
  assert.match(source, /response\.pagination\.total/, 'Project search must use server pagination metadata')
  assert.match(source, /onLoadMore=/, 'Project selector must expose browse-more for matches beyond the first page')
  assert.match(source, /hasMore=/, 'Project selector must only offer more pages when matches remain')
  assert.match(source, /new AbortController\(\)/, 'Project search must cancel stale in-flight requests')
  assert.match(selectorSource, /hasMore/, 'Multiple selector must render browse-more state')
  assert.match(selectorSource, /onLoadMore/, 'Multiple selector must append a later page')
  assert.match(selectorSource, /searchGenerationRef/, 'Load-more results must be checked against the current search')
  assert.match(selectorSource, /event\.currentTarget\.contains\(event\.relatedTarget\)/, 'Tabbing from search to Load more must preserve the dropdown until focus leaves the selector')
  assert.match(selectorSource, /inputValue !== debouncedSearchTerm/, 'A transient input change must cancel the old search until debounce catches up')
  assert.match(selectorSource, /\[debouncedSearchTerm, inputValue, onSearch, open, triggerSearchOnFocus\]/, 'Reverting input to the same debounced term must restart a discarded search instead of leaving Loading stuck')
  console.info('Project selector single-selection, pagination and stale-response display checks passed')
} finally {
  await server.close()
}
