#!/usr/bin/env node
// Build src/data/form-paragraphs.json from the MPEP form paragraph chapter.
//
//   node scripts/build-form-paragraphs.mjs --fetch   download the page into scripts/.cache/ first
//   node scripts/build-form-paragraphs.mjs           rebuild from the cached copy
//
// Then writes the requirements master list (docs/fp-requirements.md / .json).
// Prints a report: counts, brackets whose prompt isn't from an examiner note, literal (non-numeric)
// brackets, excluded entries, and category-tree ids that don't resolve.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { parseFormParagraphPage } from './fpParse.ts'
import { buildRequirementsList } from './build-requirements-list.mjs'

const URL = 'https://www.uspto.gov/web/offices/pac/mpep/mpep-9095-Form-Paragraph-Chapter.html'
const CACHE = 'scripts/.cache/mpep-9095.html'
const OUT = 'src/data/form-paragraphs.json'
const TREES = 'src/components/form-paragraphs'

if (process.argv.includes('--fetch')) {
  console.log(`Fetching ${URL} …`)
  const res = await fetch(URL)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  mkdirSync('scripts/.cache', { recursive: true })
  writeFileSync(CACHE, Buffer.from(await res.arrayBuffer()))
}
if (!existsSync(CACHE)) {
  console.error(`No cached page at ${CACHE}. Run with --fetch first.`)
  process.exit(1)
}

const raw = readFileSync(CACHE)
const html = raw.toString('utf8')
const lastModified = html.match(/Last Modified:\s*([^<]+?)\s*</)?.[1] ?? 'unknown'
const { paragraphs, excluded, renamed } = parseFormParagraphPage(html)

const data = {
  source: {
    url: URL,
    lastModified,
    sha256: createHash('sha256').update(raw).digest('hex'),
    builtAt: new Date().toISOString().slice(0, 10),
  },
  paragraphs,
}
writeFileSync(OUT, JSON.stringify(data))

// ── Report ──────────────────────────────────────────────────────────────────────────────────
const anchors = (html.match(/class="formPara1"/g) ?? []).length
const fields = paragraphs.flatMap((p) => p.fields.map((f) => ({ id: p.id, ...f })))
const fallback = fields.filter((f) => !f.fromNote)
const literal = paragraphs.flatMap((p) => [...p.text.matchAll(/\[[^\]\d][^\]]{0,20}\]|\[\d+[^\]\d ][^\]]*\]/g)].map((m) => `${p.id} ${m[0]}`))
const byId = new Set(paragraphs.map((p) => p.id))
const danglingRequirements = paragraphs.flatMap((p) => p.requirements.flatMap((r) => r.ids.filter((i) => !byId.has(i)).map((i) => `${p.id}→${i}`)))

console.log(`\nSource: last modified ${lastModified}; ${anchors} entries on the page`)
console.log(`Built ${paragraphs.length} form paragraphs → ${OUT} (${Math.round(JSON.stringify(data).length / 1024)} KB)`)
console.log(`Excluded ${excluded.length}: ${excluded.map((e) => `${e.anchor} (${e.reason})`).join(', ') || 'none'}`)
console.log(`Anchor ≠ heading ${renamed.length}: ${renamed.map((r) => `${r.anchor}→${r.id}`).join(', ') || 'none'}`)
console.log(`Accounted for: ${paragraphs.length + excluded.length} / ${anchors}`)
console.log(`Brackets: ${fields.length}; prompt from examiner note: ${fields.length - fallback.length}; fallback: ${fallback.length}`)
console.log(`Literal brackets kept as text (${literal.length}): ${literal.join(', ') || 'none'}`)
console.log(`Requirements: ${paragraphs.filter((p) => p.requirements.length).length} paragraphs; unresolved targets: ${danglingRequirements.join(', ') || 'none'}`)
for (const f of readdirSync(TREES).filter((n) => /^(categories|categories-aia|alphabetical|subject)\.ts$/.test(n))) {
  const ids = [...readFileSync(`${TREES}/${f}`, 'utf8').matchAll(/fp\('([^']+)'/g)].map((m) => m[1])
  const missing = [...new Set(ids.filter((i) => !byId.has(i)))]
  console.log(`Tree ${f}: ${ids.length} refs, ${missing.length} not in current MPEP${missing.length ? ': ' + missing.join(' ') : ''}`)
}

const list = buildRequirementsList()
console.log(`Requirements master list: ${list.entries} form paragraphs, ${list.requirements} requirements, ${list.elsewhere} required elsewhere, deepest chain ${list.deepest} → docs/fp-requirements.md`)
