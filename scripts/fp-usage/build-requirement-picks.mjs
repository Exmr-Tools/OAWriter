#!/usr/bin/env node
// What the app needs from the typical picks: for each requirement of an in-scope form paragraph, the
// pick to pre-fill and where examiners put it. Small, so the planner can import it directly.
//
//   node scripts/fp-usage/build-requirement-picks.mjs   (typical-picks.mjs runs it after it writes)
//
// Reads docs/fp-typical-picks.json; writes src/data/fp-requirement-picks.json:
//   { builtAt, documents, paragraphs: { "7.21.aia": [ { default?, gap? }, … ] } }
// one entry per requirement, in the order of the form paragraph's `requirements`:
//   default  option indexes to pre-fill (a choice), "on" (a yes/no item starts in) or "off" (it starts
//            out); absent when fewer than minN actions have the form paragraph
//   gap      median distance in form paragraphs from the one that needs it (-1: right before it)

import { readFileSync, writeFileSync } from 'node:fs'

const IN = 'docs/fp-typical-picks.json'
const OUT = 'src/data/fp-requirement-picks.json'

export function buildRequirementPicks() {
  const typical = JSON.parse(readFileSync(IN, 'utf8'))
  const paragraphs = {}
  for (const p of typical.paragraphs) {
    const reqs = p.requirements.map((r) => {
      const out = {}
      if (r.typical === 'tick') out.default = 'on'
      else if (r.typical === 'leave') out.default = 'off'
      else if (Array.isArray(r.typical)) out.default = r.typical
      if (r.placement?.gap !== undefined) out.gap = r.placement.gap
      return out
    })
    if (reqs.some((r) => Object.keys(r).length)) paragraphs[p.id] = reqs
  }
  writeFileSync(OUT, JSON.stringify({ builtAt: typical.builtAt, documents: typical.documents, paragraphs }, null, 0) + '\n')
  return Object.keys(paragraphs).length
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`${buildRequirementPicks()} form paragraphs → ${OUT}`)
}
