import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// A normal JS/CSS deployment must also change sw.js so existing windows get an update prompt.
const dist = join(process.cwd(), 'dist')
const workerPath = join(dist, 'sw.js')
const worker = readFileSync(workerPath, 'utf8').replace(/\n\/\/ Verde build revision: [a-f0-9]+\n?$/, '')
assert.ok(worker.includes('SKIP_WAITING'), 'The production worker must retain prompted activation')
const digest = createHash('sha256').update(worker)
for (const file of ['index.html', 'offline.html', 'manifest.webmanifest', ...readdirSync(join(dist, 'icons')).sort().map((name) => `icons/${name}`)]) {
  digest.update(file).update(readFileSync(join(dist, file)))
}
const revision = digest.digest('hex').slice(0, 16)
writeFileSync(workerPath, `${worker}\n// Verde build revision: ${revision}\n`)
console.log(`PWA update revision: ${revision}`)
