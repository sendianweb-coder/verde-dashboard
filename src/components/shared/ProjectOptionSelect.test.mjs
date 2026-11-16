import assert from 'node:assert/strict'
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
  console.info('Project selector single-selection display checks passed')
} finally {
  await server.close()
}
