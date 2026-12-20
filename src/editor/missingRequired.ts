// The Outline's check for required form paragraphs that go somewhere else in the action (REQUIRED_ELSEWHERE:
// 7.03.aia at the top; the claim interpretation paragraphs for 7.34.23). The insert card doesn't put them
// in (decision 2026-12-19, option C in docs/design/fp-elsewhere-designs.html), so the Outline says so
// while one is missing, wherever the paragraph that needs it came from. Only "must" requirements with no
// condition count; ones the note offers instead of the paragraph (REPLACEMENTS) don't.
import type { FormParagraph } from '@/types/formParagraph'
import { GENERAL_SCOPE, REPLACEMENTS, groupKey, optionMet } from '@/components/form-paragraphs/requirementsPlan'
import { toDisplayNum } from '@/components/form-paragraphs/fpNumber'
import { requiredElsewhere } from './requiredElsewhere'

export interface MissingRequired {
  /** The missing form paragraph. */
  id: string
  /** Where it goes ("AIA status"). */
  where: string
  /** The form paragraphs in the document that need it, in document order, each at its first block. */
  neededBy: { id: string; at: number }[]
}

/**
 * The elsewhere paragraphs the document is missing. `found`: the form paragraphs in it, id → the
 * blocks they're in (fpsInDocument, plus headings standing in for one: withHeadingFps).
 */
export function missingRequired(found: ReadonlyMap<string, readonly number[]>, byId: ReadonlyMap<string, FormParagraph>): MissingRequired[] {
  const has = (id: string) => found.has(id)
  const out = new Map<string, MissingRequired>()
  const inOrder = [...found.entries()].map(([id, at]) => ({ id, at: Math.min(...at) })).sort((a, b) => a.at - b.at)
  for (const { id, at } of inOrder) {
    const fp = byId.get(id)
    if (!fp) continue
    fp.requirements.forEach((r, i) => {
      if (r.strength !== 'must' || r.when || REPLACEMENTS.has(groupKey(id, i))) return
      if (r.options.some((o) => o.every(has))) return
      const far = (ids: string[]) => ids.filter((x) => !has(x) && requiredElsewhere(x, id))
      // "All of": each elsewhere paragraph it lacks. A choice: only when every option goes elsewhere.
      const missing =
        r.pick === 'all'
          ? far(r.options[0])
          : r.options.every((o) => o.every((x) => requiredElsewhere(x, id)))
            ? far(r.options[0])
            : []
      for (const m of missing) {
        const e = out.get(m) ?? { id: m, where: requiredElsewhere(m, id)!.where, neededBy: [] }
        if (!e.neededBy.some((n) => n.id === id)) e.neededBy.push({ id, at })
        out.set(m, e)
      }
    })
  }
  return [...out.values()]
}

/** "07-03-aia (AIA status) is missing. 07-21-aia and 07-22-aia need it." */
export function missingRequiredNotice(m: MissingRequired): string {
  const names = m.neededBy.map((n) => toDisplayNum(n.id))
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return `${toDisplayNum(m.id)} (${m.where}) is missing. ${list} ${names.length > 1 ? 'need' : 'needs'} it.`
}

export interface MissingNeighbour {
  /** The form paragraph whose requirement isn't met, and its first block. */
  by: string
  at: number
  position: 'before' | 'after'
  /** The paragraphs that would meet it: one option ("all of"), or each choice. */
  options: string[][]
}

/**
 * Required paragraphs that go next to the one that needs them ("7.21.aia must be preceded by 7.20.aia
 * or 7.103") and aren't anywhere in the document. Only for the General Office Action paragraphs the
 * insert card covers (GENERAL_SCOPE); only "must … preceded / followed by" with no condition: the notes'
 * "use form paragraph X" ("with" requirements) are often instead-of advice, not requirements. Elsewhere
 * paragraphs are left to missingRequired. Met by the paragraph anywhere in the document, as in the card.
 */
export function missingNeighbours(found: ReadonlyMap<string, readonly number[]>, byId: ReadonlyMap<string, FormParagraph>): MissingNeighbour[] {
  const out: MissingNeighbour[] = []
  const inOrder = [...found.entries()].map(([id, at]) => ({ id, at: Math.min(...at) })).sort((a, b) => a.at - b.at)
  for (const { id, at } of inOrder) {
    const fp = byId.get(id)
    if (!fp || !GENERAL_SCOPE.has(id)) continue
    fp.requirements.forEach((r, i) => {
      const key = groupKey(id, i)
      if (r.strength !== 'must' || r.when || r.position === 'with' || REPLACEMENTS.has(key)) return
      const has = (x: string) => found.has(x) || !!requiredElsewhere(x, id)
      if (r.options.some((o) => optionMet(key, o, has))) return
      out.push({ by: id, at, position: r.position as 'before' | 'after', options: r.options.map((o) => o.filter((x) => !has(x))) })
    })
  }
  return out
}

/** "07-21-aia needs 07-20-aia or 07-103 before it." */
export function missingNeighbourNotice(m: MissingNeighbour): string {
  const names = m.options.map((o) => o.map(toDisplayNum).join(' + '))
  return `${toDisplayNum(m.by)} needs ${names.join(' or ')} ${m.position} it.`
}
