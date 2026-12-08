import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const pageSource = await readFile(new URL('./RequestDetailPage.tsx', import.meta.url), 'utf8')

assert.match(
  pageSource,
  /Request <span className="tabular-nums">\{request\.id\}<\/span>/,
  'request detail heading should display the complete request ID',
)

console.log('Request detail header displays the complete request ID')
