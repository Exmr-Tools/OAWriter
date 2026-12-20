#!/usr/bin/env node
// The master list of form paragraph requirements, for reading and analysis (not used by the app):
//   docs/fp-requirements.json  every form paragraph with requirements: its section headings (from the
//                              Categories trees), its own requirements, and the requirements of
//                              those requirements, all the way down
//   docs/fp-requirements.md    the same, readable, with a summary of the kinds of decisions
//
//   node scripts/build-requirements-list.mjs   (build-form-paragraphs.mjs runs it after a build)

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { CATEGORIES } from '../src/components/form-paragraphs/categories.ts'
import { CATEGORIES_AIA } from '../src/components/form-paragraphs/categories-aia.ts'
import { compareIds } from './fpParse.ts'

const DATA = 'src/data/form-paragraphs.json'
const JSON_OUT = 'docs/fp-requirements.json'
const MD_OUT = 'docs/fp-requirements.md'
const TYPICAL = 'docs/fp-typical-picks.json' // from scripts/fp-usage/typical-picks.mjs, if it has been run

export function buildRequirementsList() {
  const data = JSON.parse(readFileSync(DATA, 'utf8'))
  const byId = new Map(data.paragraphs.map((p) => [p.id, p]))
  // Typical picks counted from real office actions: id → requirement index → result.
  const typicalData = existsSync(TYPICAL) ? JSON.parse(readFileSync(TYPICAL, 'utf8')) : null
  const typicalOf = new Map((typicalData?.paragraphs ?? []).map((p) => [p.id, p]))
  /** The suggested default for requirement `i` of `id`, in the master list's terms, or undefined. */
  const typicalFor = (id, i) => {
    const t = typicalOf.get(id)?.requirements[i]
    if (!t || t.typical === undefined) return t ? { n: t.n } : undefined
    if (t.typical === 'tick') return { n: t.n, default: 'on', share: t.share }
    if (t.typical === 'leave') return { n: t.n, default: 'off', ...(t.share !== undefined ? { share: t.share } : {}) }
    return { n: t.n, default: t.typical.map((j) => t.options[j]), shares: t.shares }
  }

  // ── Section headings: where each form paragraph sits in the Categories trees ──
  /** id → [{ tree, headings: inserted heading texts, outer first; path: every label, for context }] */
  const placements = new Map()
  const walk = (tree, nodes, headings, path) => {
    for (const n of nodes) {
      if (n.fpId) {
        const list = placements.get(n.fpId) ?? []
        list.push({ tree, headings, path })
        placements.set(n.fpId, list)
      }
      if (n.children) {
        const label = n.headingLabel ?? n.label
        walk(tree, n.children, n.isHeading && label ? [...headings, label] : headings, label ? [...path, n.label ?? label] : path)
      }
    }
  }
  walk('categories', CATEGORIES, [], [])
  walk('categories-aia', CATEGORIES_AIA, [], [])
  /** The heading chains a form paragraph goes under, one per distinct chain (the AIA tree for .aia ones). */
  const headingsOf = (id) => {
    const p = byId.get(id)
    const all = placements.get(id) ?? []
    const preferred = all.filter((x) => (p?.regime === 'aia' ? x.tree === 'categories-aia' : p?.regime === 'fti' ? x.tree === 'categories' : true))
    const seen = new Set()
    return (preferred.length ? preferred : all).filter((x) => {
      const key = x.headings.join(' › ')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const chain = (h) => h.headings.join(' › ') || '(no heading)'

  // ── Requirements of requirements ──
  /**
   * Every requirement reachable from `id`, each with the path of form paragraphs that leads to it
   * (`via`, starting with the one that has the requirement). Each form paragraph is expanded once per
   * path; a form paragraph already on the path is a cycle and stops there.
   */
  const nestedOf = (id) => {
    const out = []
    const visit = (fid, path) => {
      for (const r of byId.get(fid)?.requirements ?? []) {
        for (const next of r.ids) {
          if (path.includes(next)) continue
          const reqs = byId.get(next)?.requirements ?? []
          if (!reqs.length) continue
          for (const nr of reqs) out.push({ via: [...path, next], requirement: nr })
          visit(next, [...path, next])
        }
      }
    }
    visit(id, [id])
    // The same requirement reached twice by the same form paragraph: keep the shortest path.
    const seen = new Set()
    return out
      .sort((a, b) => a.via.length - b.via.length)
      .filter((x) => {
        const key = x.via[x.via.length - 1] + JSON.stringify(x.requirement.options) + x.requirement.position + (x.requirement.when ?? '')
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  }

  const listed = data.paragraphs.filter((p) => p.requirements.length).sort((a, b) => compareIds(a.id, b.id))
  const entries = listed.map((p) => ({
    id: p.id,
    title: p.title,
    headings: headingsOf(p.id).map((h) => ({ tree: h.tree, headings: h.headings, path: h.path })),
    requirements: p.requirements.map((r, i) => {
      const t = typicalFor(p.id, i)
      return t ? { ...r, typical: t } : r
    }),
    // The note text is on the required form paragraph's own entry; left out here to keep the file small.
    nested: nestedOf(p.id).map(({ via, requirement: { note: _note, ...rest } }) => ({ via, ...rest })),
  }))

  // Required somewhere else: the required form paragraph's headings share none with this one's.
  const elsewhere = (id, rid) => {
    const mine = new Set(headingsOf(id).map(chain))
    const theirs = headingsOf(rid).map(chain)
    return theirs.length > 0 && mine.size > 0 && !theirs.some((c) => mine.has(c))
  }

  writeFileSync(
    JSON_OUT,
    JSON.stringify({ source: data.source, builtAt: new Date().toISOString().slice(0, 10), paragraphs: entries }) + '\n',
  )

  // ── Summary counts ──
  const direct = entries.flatMap((e) => e.requirements.map((r) => ({ e, r })))
  const count = (f) => direct.filter(f).length
  const kinds = new Map()
  for (const { r } of direct) {
    const k = `${r.position} · ${r.strength} · ${r.pick}${r.when ? ' · conditional' : ''}`
    kinds.set(k, (kinds.get(k) ?? 0) + 1)
  }
  const elsewhereList = direct.flatMap(({ e, r }) => r.ids.filter((rid) => elsewhere(e.id, rid)).map((rid) => `${e.id} → ${rid}`))
  const noHeading = entries.filter((e) => !e.headings.length).map((e) => e.id)
  const deepest = Math.max(0, ...entries.flatMap((e) => e.nested.map((n) => n.via.length - 1)))

  // ── Markdown ──
  const fmtIds = (ids) => ids.map((x) => `¶ ${x}`).join(' + ')
  const what = (r) => {
    const pick = r.pick === 'all' ? '' : r.pick === 'one' ? 'one of ' : 'one or more of '
    const opts = r.options.map(fmtIds).join(' | ')
    return `**${r.position}** · ${r.strength} · ${pick}${opts}`
  }
  const where = (id, rid) => {
    const hs = headingsOf(rid)
    if (!hs.length) return ''
    return ` — under ${hs.map((h) => `“${chain(h)}”`).join(' or ')}${elsewhere(id, rid) ? ' **(elsewhere)**' : ''}`
  }
  const line = (id, r, indent = '') => {
    let s = `${indent}- ${what(r)}`
    if (r.when) s += ` · *only if:* ${r.when}`
    if (r.approximate) s += ' · *approximate: read the note*'
    if (r.typical?.default !== undefined) {
      const d = r.typical.default
      s += ` · *typical (n=${r.typical.n}):* ${d === 'on' ? `include (${r.typical.share}%)` : d === 'off' ? 'leave off' + (r.typical.share !== undefined ? ` (${r.typical.share}%)` : '') : d.map(fmtIds).join(' + ')}`
    }
    s += '\n'
    for (const rid of r.ids) {
      const w = where(id, rid)
      if (w) s += `${indent}  - ¶ ${rid}${w}\n`
    }
    return s
  }

  let md = `# Form paragraph requirements (master list)

Generated by \`scripts/build-requirements-list.mjs\` from \`src/data/form-paragraphs.json\` (MPEP form
paragraph chapter, last modified ${data.source.lastModified}) and the Categories trees. Don't edit by
hand: change the parser (\`scripts/fpParse.ts\`) or the trees and rebuild. The same data, for tools, is
\`docs/fp-requirements.json\`.

A **requirement** is a form paragraph an examiner note says must go **before** this one ("must be
preceded by", "must follow 7.81"), **after** it ("must be followed by", "Form paragraph 6.40 must
follow", "conclude with") or **with** it in no stated order ("used with", "also use"). Each has a
strength (**must** / **should** / **may**), a pick (all of one set, **one of** several, or **one or
more of** several) and sometimes a condition (**only if**). **Headings** are the section headings
the Categories tab puts a form paragraph under ("DETAILED ACTION › 103 rejections"); **(elsewhere)**
marks a required form paragraph that goes under different headings from the one that needs it, so
it may belong far from the caret (7.03.aia near the top, not under the 103 heading).
**Requirements of requirements** are listed under each entry, with the path that leads to them.
${typicalData ? `**Typical** is what examiners did in ${typicalData.documents.toLocaleString()} real office actions containing the form paragraph (n of them):
the pick to pre-fill, or whether to include a yes/no item. Details in \`docs/fp-typical-picks.md\`.
Counted only for the General Office Action scope, with n ≥ ${typicalData.minN}.
` : ''}
## Summary

- Form paragraphs with requirements: **${entries.length}** (of ${data.paragraphs.length}); requirements: **${direct.length}**
- Position: before ${count(({ r }) => r.position === 'before')}, after ${count(({ r }) => r.position === 'after')}, with ${count(({ r }) => r.position === 'with')}
- Strength: must ${count(({ r }) => r.strength === 'must')}, should ${count(({ r }) => r.strength === 'should')}, may ${count(({ r }) => r.strength === 'may')}
- Pick: all ${count(({ r }) => r.pick === 'all')}, one of ${count(({ r }) => r.pick === 'one')}, one or more of ${count(({ r }) => r.pick === 'oneOrMore')}
- Options made of more than one form paragraph ("7.07.aia and 7.08.aia, or 7.103"): ${count(({ r }) => r.options.some((o) => o.length > 1) && r.options.length > 1)}
- Conditional (only if): ${count(({ r }) => r.when)}; approximate (a choice inside a choice): ${count(({ r }) => r.approximate)}
- With requirements of requirements: ${entries.filter((e) => e.nested.length).length}; deepest chain: ${deepest} levels below the form paragraph
- Required form paragraphs that go under other headings (elsewhere): ${elsewhereList.length}
- Form paragraphs with requirements but no place in the Categories trees: ${noHeading.length}${noHeading.length ? ` (${noHeading.join(', ')})` : ''}

| Kind (position · strength · pick) | Count |
|---|---|
${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`).join('\n')}

## Form paragraphs

`
  for (const e of entries) {
    md += `### ${e.id} — ${e.title}\n\n`
    md += e.headings.length ? `Headings: ${e.headings.map((h) => `“${chain(h)}”`).join(' or ')}\n\n` : 'Headings: not in the Categories trees\n\n'
    for (const r of e.requirements) md += line(e.id, r)
    if (e.nested.length) {
      md += `\nRequirements of requirements:\n\n`
      for (const n of e.nested) md += line(n.via[n.via.length - 1], n, '').replace(/^- /, `- via ${n.via.slice(1).join(' → ')}: `)
    }
    md += '\n'
  }
  writeFileSync(MD_OUT, md)
  return { entries: entries.length, requirements: direct.length, elsewhere: elsewhereList.length, deepest }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = buildRequirementsList()
  console.log(`Requirements master list: ${r.entries} form paragraphs, ${r.requirements} requirements, ${r.elsewhere} elsewhere, deepest ${r.deepest} → ${MD_OUT}, ${JSON_OUT}`)
}
