#!/usr/bin/env node
// Typical picks: for each requirement of an in-scope form paragraph, what examiners actually do,
// counted over real office actions (the FP_ / HEADING_ bookmarks from extract_fp_sequences.py).
//
//   python3 -I scripts/fp-usage/extract_fp_sequences.py scripts/.cache/fp-sequences.jsonl DIR...
//   node scripts/fp-usage/typical-picks.mjs [scripts/.cache/fp-sequences.jsonl]
//
// Writes docs/fp-typical-picks.json (read by build-requirements-list.mjs) and docs/fp-typical-picks.md,
// then src/data/fp-requirement-picks.json (the app's defaults; build-requirement-picks.mjs).
//
// Scope: form paragraphs with requirements in the Categories trees' "General Office Action" branch
// (decided 2026-12-19). For each such paragraph X, only actions that contain X count. A form
// paragraph "is in" an action when its bookmark holds text; a bookmark left empty doesn't count.

import { readFileSync, writeFileSync } from 'node:fs'
import { CATEGORIES } from '../../src/components/form-paragraphs/categories.ts'
import { CATEGORIES_AIA } from '../../src/components/form-paragraphs/categories-aia.ts'
import { compareIds } from '../fpParse.ts'
import { buildRequirementPicks } from './build-requirement-picks.mjs'

const SEQ = process.argv[2] ?? 'scripts/.cache/fp-sequences.jsonl'
const OUT_JSON = 'docs/fp-typical-picks.json'
const OUT_MD = 'docs/fp-typical-picks.md'
/** Fewer actions than this with the form paragraph: shown, but no default is suggested. */
const MIN_N = 10
/** A yes/no (conditional, may, should) is pre-ticked when at least this share of actions has it. */
const TICK = 0.5

const data = JSON.parse(readFileSync('src/data/form-paragraphs.json', 'utf8'))
const byId = new Map(data.paragraphs.map((p) => [p.id, p]))

// ── Scope ──
const GENERAL = 'General Office Action'
const inGeneral = new Set()
const walk = (nodes, top) => {
  for (const n of nodes) {
    const t = top ?? n.label
    if (n.fpId && t === GENERAL) inGeneral.add(n.fpId)
    if (n.children) walk(n.children, t)
  }
}
walk(CATEGORIES)
walk(CATEGORIES_AIA)
const scope = data.paragraphs.filter((p) => p.requirements.length && inGeneral.has(p.id)).map((p) => p.id).sort(compareIds)

// ── Bookmark name → form paragraph id ──
const bookmarkName = (id) => {
  const [chapter, ...rest] = id.trim().split('.')
  return ['FP', chapter.padStart(2, '0'), ...rest].join('_').toUpperCase()
}
const fromBookmark = new Map(data.paragraphs.map((p) => [bookmarkName(p.id), p.id]))
const unmapped = new Map()
/** "FP_07_03_AIA_2" (Word's copy of a bookmark) → "7.03.aia". */
function idOf(name) {
  let n = name.toUpperCase()
  for (;;) {
    if (fromBookmark.has(n)) return fromBookmark.get(n)
    const shorter = n.replace(/_\d+$/, '')
    if (shorter === n) break
    n = shorter
  }
  unmapped.set(name.replace(/_\d+$/, ''), (unmapped.get(name.replace(/_\d+$/, '')) ?? 0) + 1)
  return null
}

// ── Documents ──
/** [{ type, fps: [{ id, para, heading, index }], set }] */
const docs = []
let unreadable = 0
for (const line of readFileSync(SEQ, 'utf8').split('\n')) {
  if (!line) continue
  const d = JSON.parse(line)
  if (d.error) {
    unreadable++
    continue
  }
  const fps = []
  let heading = null
  for (const [para, kind, name, hasText] of d.items) {
    if (kind === 'HEADING') heading = name.replace(/_+\d*$/, '')
    else if (hasText) {
      const id = idOf(name)
      if (id && !fps.some((f) => f.id === id && f.para === para)) fps.push({ id, para, heading, index: fps.length })
    }
  }
  docs.push({ type: d.type, fps, set: new Set(fps.map((f) => f.id)) })
}

// ── Counting ──
const pct = (k, n) => (n ? Math.round((100 * k) / n) : 0)
const has = (doc, option) => option.every((id) => doc.set.has(id))
const results = []
for (const id of scope) {
  const with_ = docs.filter((d) => d.set.has(id))
  const n = with_.length
  const reqs = byId.get(id).requirements.map((r, i) => {
    const out = { index: i, position: r.position, strength: r.strength, pick: r.pick, options: r.options, ...(r.when ? { when: r.when } : {}), n }
    if (r.pick === 'all') {
      // Single set: how often it's there (for "must" ones, a check on the notes; for the rest, the tick default).
      const k = with_.filter((d) => has(d, r.options[0])).length
      out.present = k
      out.share = pct(k, n)
      if (n >= MIN_N && (r.strength !== 'must' || r.when)) out.typical = k / n >= TICK ? 'tick' : 'leave'
    } else {
      const counts = r.options.map((o) => with_.filter((d) => has(d, o)).length)
      out.counts = counts
      out.shares = counts.map((k) => pct(k, n))
      out.none = with_.filter((d) => !r.options.some((o) => has(d, o))).length
      if (r.pick === 'oneOrMore') {
        // The most common combination of options present.
        const combos = new Map()
        for (const d of with_) {
          const key = r.options.map((o, j) => (has(d, o) ? j : -1)).filter((j) => j >= 0).join(',')
          if (key) combos.set(key, (combos.get(key) ?? 0) + 1)
        }
        out.combos = [...combos].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => ({ options: k.split(',').map(Number), count: c }))
      }
      // A set option ("7.07.aia + 7.08.aia + 7.12.aia"): how often each of its form paragraphs is there.
      if (r.options.some((o) => o.length > 1)) out.idShares = Object.fromEntries(r.ids.map((x) => [x, pct(with_.filter((d) => d.set.has(x)).length, n)]))
      const best = counts.indexOf(Math.max(...counts))
      const optionalChoice = r.strength !== 'must' || r.when
      if (n >= MIN_N) {
        // Most actions use none: an optional choice starts off; a required one still gets the likeliest option.
        if (optionalChoice && out.none >= counts[best]) out.typical = 'leave'
        else if (counts[best] > 0) out.typical = r.pick === 'oneOrMore' && out.combos?.[0] ? out.combos[0].options : [best]
      }
    }
    // Where required form paragraphs actually sit relative to this one.
    if (r.position !== 'with') {
      let before = 0, after = 0, sameHeading = 0, otherHeading = 0, adjacent = 0, pairs = 0
      const gaps = []
      for (const d of with_) {
        const me = d.fps.find((f) => f.id === id)
        for (const rid of r.ids) {
          const other = d.fps.find((f) => f.id === rid)
          if (!other) continue
          pairs++
          if (other.index < me.index) before++
          else after++
          if (other.heading === me.heading) sameHeading++
          else otherHeading++
          if (Math.abs(other.index - me.index) === 1) adjacent++
          gaps.push(other.index - me.index)
        }
      }
      // gap: the median distance in form paragraphs (-1: right before it, 1: right after), so the card
      // can put several requirements in the order examiners do (7.06 above 7.20.aia, above 7.21.aia).
      gaps.sort((a, b) => a - b)
      if (pairs) out.placement = { pairs, before, after, sameHeading, otherHeading, adjacent, gap: gaps[(gaps.length - 1) >> 1] }
    }
    return out
  })
  results.push({ id, title: byId.get(id).title, n, requirements: reqs })
}

const byType = {}
for (const d of docs) byType[d.type] = (byType[d.type] ?? 0) + 1
writeFileSync(
  OUT_JSON,
  JSON.stringify({ builtAt: new Date().toISOString().slice(0, 10), documents: docs.length, byType, minN: MIN_N, tick: TICK, paragraphs: results }) + '\n',
)

// ── Report ──
const fmtOpt = (o) => o.map((x) => `¶ ${x}`).join(' + ')
const withN = results.filter((r) => r.n >= MIN_N)
const choiceReqs = results.flatMap((r) => r.requirements.filter((q) => q.pick !== 'all'))
const choiceWithDefault = choiceReqs.filter((q) => Array.isArray(q.typical))
const choiceLeave = choiceReqs.filter((q) => q.typical === 'leave')
const yesNo = results.flatMap((r) => r.requirements.filter((q) => q.pick === 'all' && (q.strength !== 'must' || q.when)))
const mustAll = results.flatMap((r) => r.requirements.filter((q) => q.pick === 'all' && q.strength === 'must' && !q.when && q.n >= MIN_N).map((q) => ({ id: r.id, ...q })))
const weakMust = mustAll.filter((q) => q.share < 50)

let md = `# Typical picks for form paragraph requirements

Generated by \`scripts/fp-usage/typical-picks.mjs\` from ${docs.length.toLocaleString()} office actions
(${Object.entries(byType).map(([t, k]) => `${t} ${k}`).join(', ')}), read from their \`FP_\` bookmarks
(a bookmark with no text left in it doesn't count). Scope: the ${scope.length} form paragraphs with
requirements in the Categories "General Office Action" branch. For each, only actions containing
it count (**n**). A default is suggested when n ≥ ${MIN_N}; a yes/no item (conditional, should, may)
is pre-ticked when at least ${TICK * 100}% of those actions have it. Placement says where the
required form paragraph actually was: before or after, under the same heading or another, next to it.

## Summary

- In-scope form paragraphs found in at least ${MIN_N} actions: **${withN.length}** of ${scope.length}
  (${results.filter((r) => r.n === 0).length} never appear)
- Choices (one of / one or more of): ${choiceReqs.length}; with a suggested pick: **${choiceWithDefault.length}**; optional and usually skipped (start off): ${choiceLeave.length}; too few actions: ${choiceReqs.length - choiceWithDefault.length - choiceLeave.length}
- Yes/no items (conditional, should, may): ${yesNo.length}; pre-ticked: ${yesNo.filter((q) => q.typical === 'tick').length}, left off: ${yesNo.filter((q) => q.typical === 'leave').length}, too few actions: ${yesNo.filter((q) => !q.typical).length}
- "Must" requirements present in fewer than half the actions (n ≥ ${MIN_N}): ${weakMust.length} of ${mustAll.length}
  — the note says must, examiners often don't (or the required paragraph went in without its bookmark)
- Bookmark names that are no current form paragraph (retired or renamed; top 10):
  ${[...unmapped].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, c]) => `${k} ${c}`).join(', ') || 'none'}

## "Must" requirements examiners often skip

| Form paragraph | Requires | n | Present |
|---|---|---|---|
${weakMust.sort((a, b) => a.share - b.share).map((q) => `| ${q.id} | ${q.position} ${fmtOpt(q.options[0])} | ${q.n} | ${q.share}% |`).join('\n')}

## Form paragraphs

`
for (const r of results) {
  md += `### ${r.id} — ${r.title} (n = ${r.n})\n\n`
  if (!r.n) {
    md += 'Not found in any action.\n\n'
    continue
  }
  for (const q of r.requirements) {
    const head = `**${q.position}** · ${q.strength} · ${q.pick === 'all' ? '' : q.pick === 'one' ? 'one of ' : 'one or more of '}${q.options.map(fmtOpt).join(' | ')}${q.when ? ` · *only if:* ${q.when}` : ''}`
    md += `- ${head}\n`
    if (q.pick === 'all') {
      md += `  - present in ${q.present} (${q.share}%)${q.typical ? ` → **${q.typical === 'tick' ? 'pre-tick' : 'leave off'}**` : ''}\n`
    } else {
      md += `  - ${q.options.map((o, j) => `${fmtOpt(o)} ${q.shares[j]}%`).join(' · ')} · none ${pct(q.none, q.n)}%\n`
      if (q.combos?.length) md += `  - most common sets: ${q.combos.map((c) => `${c.options.map((j) => q.options[j].join('+')).join(' + ')} (${pct(c.count, q.n)}%)`).join('; ')}\n`
      if (q.idShares) md += `  - each: ${Object.entries(q.idShares).map(([x, v]) => `¶ ${x} ${v}%`).join(' · ')}\n`
      if (q.typical === 'leave') md += `  - → **start off** (most actions use none)\n`
      else if (q.typical) md += `  - → **default: ${q.typical.map((j) => fmtOpt(q.options[j])).join(' + ')}**\n`
    }
    if (q.placement) {
      const p = q.placement
      md += `  - placement (${p.pairs}): before ${pct(p.before, p.pairs)}% · same heading ${pct(p.sameHeading, p.pairs)}% · next to it ${pct(p.adjacent, p.pairs)}%\n`
    }
  }
  md += '\n'
}
writeFileSync(OUT_MD, md)
console.log(`${docs.length} actions (${unreadable} unreadable); ${withN.length}/${scope.length} in-scope paragraphs with n ≥ ${MIN_N}; ${choiceWithDefault.length}/${choiceReqs.length} choices with a default → ${OUT_MD}`)
buildRequirementPicks()
