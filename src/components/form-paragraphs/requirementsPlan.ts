// "Insert with required paragraphs": what goes in with a form paragraph, worked out from its examiner
// note's requirements (FpRequirement: before / after / with it), and theirs, all the way down.
//
// Rules (agreed with the user, 2026-12-19):
// - A requirement is met by anything already in the document or already in the plan, the paragraph
//   being inserted included. Without that, pairs that need each other (14.24 ↔ 14.26, 24.01 ↔ 24.02)
//   would never end.
// - A choice ("either 7.20.aia or 7.103") starts on the typical pick from real office actions
//   (src/data/fp-requirement-picks.json), else the note's first option. A chosen option's own
//   requirements sit in that option's branch, so switching the choice swaps the branch.
// - "Must" requirements are in and stay in. "Should" ones are in and can be removed. "May" ones and
//   conditional ones ("For applications claiming priority to …") start out, as an Add row the
//   examiner can click. Real-action data overrides the start ("on" / "off").
// - Required paragraphs that belong elsewhere in the action (7.03.aia: requiredElsewhere) aren't
//   inserted; the Outline tab lists them while they're missing.
// - Order: before-requirements go above the paragraph, after-requirements below, in the order
//   examiners put them (the median distance, `gap`); "with" ones go by that distance's sign, else
//   below. Without data, the note's order.
import type { FormParagraph, FpRequirement } from '@/types/formParagraph'
import { requiredElsewhere } from '@/editor/requiredElsewhere'
import picksData from '@/data/fp-requirement-picks.json'
import { CATEGORIES, type CatNode } from './categories'
import { CATEGORIES_AIA } from './categories-aia'

// ─── Data ────────────────────────────────────────────────────────────────────

/** What real office actions say about one requirement (scripts/fp-usage/build-requirement-picks.mjs). */
export interface RequirementPick {
  /** Option indexes to pre-fill, or whether a yes/no item starts in ("on") or out ("off"). */
  default?: number[] | 'on' | 'off'
  /** Median distance in form paragraphs from the paragraph that needs it (-1: right before it). */
  gap?: number
}

/** Form paragraph id → one entry per requirement, in the order of its `requirements`. */
export type RequirementPicks = Record<string, RequirementPick[]>

export const REQUIREMENT_PICKS = picksData.paragraphs as RequirementPicks

/** The form paragraphs this feature covers: those in the Categories trees' "General Office Action" branch. */
export const GENERAL_SCOPE: ReadonlySet<string> = (() => {
  const ids = new Set<string>()
  const walk = (nodes: CatNode[], top?: string) => {
    for (const n of nodes) {
      const t = top ?? n.label
      if (n.fpId && t === 'General Office Action') ids.add(n.fpId)
      if (n.children) walk(n.children, t)
    }
  }
  walk(CATEGORIES)
  walk(CATEGORIES_AIA)
  return ids
})()

/**
 * Paragraphs inside an option that the note says to use only "as appropriate" (7.15.aia: "7.07.aia and
 * 7.08.aia, and 7.12.aia as appropriate, or 7.103"). The parser keeps them in the option (it can't say
 * more; `approximate`), so they're listed here by requirement key. In the card they start as Add rows
 * in that option's branch, and the option counts as met without them.
 */
export const AS_APPROPRIATE: Readonly<Record<string, readonly string[]>> = {
  '7.15.fti#1': ['7.08.fti', '7.09.fti', '7.14.fti'],
}

/**
 * Paragraphs of an option that go in as "one or both" (an and/or): "7.07.aia and 7.08.aia and/or
 * 7.12.aia". The card asks 7.08.aia | 7.12.aia | Both; real actions with 7.15.aia and 7.07.aia: 7.08.aia
 * only 1,988, both 798, 7.12.aia only 205, so the first starts on.
 */
export const AND_OR: Readonly<Record<string, readonly string[]>> = {
  '7.15.aia#2': ['7.08.aia', '7.12.aia'],
  '7.27.aia#1': ['7.08.aia', '7.12.aia'],
}

/**
 * Requirements read from a note that offers the paragraphs instead of this one, not with it: "If
 * paragraph (a)(2) … is applicable, use form paragraph 7.15.01.aia, 7.15.02.aia or 7.15.03.aia where
 * applicable." Left out of the plan. Real actions: 7.15.03.aia appears with 7.15.aia in 25 of 258.
 */
export const REPLACEMENTS: ReadonlySet<string> = new Set(['7.15.aia#1', '7.15.fti#0'])

/**
 * Whether an option of requirement `key` is met by what `has` holds: all its paragraphs, except that
 * "as appropriate" ones aren't needed and one and/or paragraph is enough.
 */
export function optionMet(key: string, option: readonly string[], has: (id: string) => boolean): boolean {
  const asAppropriate = AS_APPROPRIATE[key] ?? []
  const andOr = AND_OR[key] ?? []
  return (
    option.every((id) => has(id) || asAppropriate.includes(id) || andOr.includes(id)) &&
    (!option.some((id) => andOr.includes(id)) || option.some((id) => andOr.includes(id) && has(id)))
  )
}

/** The and/or choice's key, from its requirement's key. */
export const andOrKey = (groupKey: string) => `${groupKey}~andOr`

/** Whether a form paragraph gets "Insert with required paragraphs" (in scope, with requirements). */
export const hasRequirementsInScope = (fp: FormParagraph) => fp.requirements.length > 0 && GENERAL_SCOPE.has(fp.id)

// ─── Plan ────────────────────────────────────────────────────────────────────

/** The examiner's edits to one requirement, by its key. */
export interface Choice {
  /** In or out (an optional requirement only; an "as appropriate" paragraph, keyed "<group key>~<id>"). */
  on?: boolean
  /** Option indexes chosen (a choice only; one for "one of", any number ≥ 1 for "one or more of"). */
  picked?: number[]
}

export interface PlanInput {
  paragraph: FormParagraph
  byId: Map<string, FormParagraph>
  /** The document already has this form paragraph (an FP_ bookmark with text). */
  has: (id: string) => boolean
  /** The examiner's edits so far, by requirement key. */
  choices?: Record<string, Choice>
  /** Real-action defaults (tests pass their own). */
  picks?: RequirementPicks
}

/**
 * One requirement where the plan reaches it.
 * - in: going in (its chosen options' paragraphs are `fps`).
 * - off: optional and not going in: an Add row.
 * - met: an option is already in the document or in the plan; nothing to insert.
 * - elsewhere: its paragraphs belong elsewhere and aren't in the document; nothing inserted here.
 * - repeat: the same requirement (same options and condition) is shown elsewhere in the plan.
 * - ruledOut: every option needs a paragraph the examiner picked an alternative to ("one of 7.07.aia,
 *   7.103" on 7.07.aia, so 7.07.aia's own "7.103 if the statute isn't cited" isn't asked).
 */
export interface Group {
  /** "<form paragraph id>#<requirement index>": stable across re-plans. */
  key: string
  /** The form paragraph whose note asks for it. */
  requiredBy: string
  requirement: FpRequirement
  state: 'in' | 'off' | 'met' | 'elsewhere' | 'repeat' | 'ruledOut'
  /** May be removed or added (should, may or conditional). */
  optional: boolean
  /** Option indexes chosen ("all": [0]). */
  picked: number[]
  /** met: the paragraphs that meet it, and whether all of them are in the document. */
  metBy?: { ids: string[]; inDocument: boolean }
  /** Chosen paragraphs that go somewhere else and aren't in the document (not inserted). */
  elsewhere: string[]
  /** in: the chosen option's "as appropriate" paragraphs (AS_APPROPRIATE) not in the document; on ones are in `fps`. */
  extras: { id: string; key: string; on: boolean }[]
  /** in: the chosen option's and/or paragraphs (AND_OR) and which of them go in (indexes; both = [0, 1]). */
  andOr?: { key: string; ids: string[]; picked: number[] }
  /** in: the chosen paragraphs going in, each with its own requirements. */
  fps: PlanNode[]
}

/** A form paragraph going in, with its requirements above and below it. */
export interface PlanNode {
  id: string
  /** The paragraph the examiner clicked. */
  chosen?: true
  /** An "as appropriate" paragraph the examiner added: its Choice key (for Remove). */
  extraKey?: string
  before: Group[]
  after: Group[]
}

export interface Plan {
  root: PlanNode
  /** Every form paragraph to insert, in document order (the chosen one included). */
  insert: string[]
  /** Required paragraphs that go elsewhere and are missing, once each, with the first that needs each. */
  elsewhere: { id: string; requiredBy: string }[]
  /** Requirements the examiner can act on: going in (other than met ones) or offered (off). */
  open: number
}

/** The requirement key: "7.21.aia#1". */
export const groupKey = (fpId: string, index: number) => `${fpId}#${index}`

export function planRequirements({ paragraph, byId, has, choices = {}, picks = REQUIREMENT_PICKS }: PlanInput): Plan {
  /** In the plan: going in, or being visited (so cycles end). */
  const planned = new Set<string>([paragraph.id])
  const present = (id: string) => has(id) || planned.has(id)
  const shown = new Set<string>()
  /** Paragraphs the examiner picked an alternative to (the other options of a "one of" going in). */
  const ruledOut = new Set<string>()
  const elsewhere: Plan['elsewhere'] = []
  let open = 0

  const group = (fp: FormParagraph, r: FpRequirement, i: number): Group => {
    const key = groupKey(fp.id, i)
    const pick = picks[fp.id]?.[i]
    const choice = choices[key] ?? {}
    const optional = r.strength !== 'must' || !!r.when
    const base = { key, requiredBy: fp.id, requirement: r, optional, elsewhere: [] as string[], extras: [], fps: [] as PlanNode[] }
    const asAppropriate = AS_APPROPRIATE[key] ?? []
    const andOr = AND_OR[key] ?? []

    // Met: one option is all there already (an elsewhere paragraph counts only when it's in the document;
    // "as appropriate" ones aren't needed; one and/or paragraph is enough).
    const metIndex = r.options.findIndex((o) => optionMet(key, o, present))
    if (metIndex >= 0) {
      const ids = r.options[metIndex].filter(present)
      return { ...base, state: 'met', picked: [metIndex], metBy: { ids, inDocument: ids.every(has) } }
    }
    if (r.options.every((o) => o.some((id) => ruledOut.has(id)))) return { ...base, state: 'ruledOut', picked: [] }

    const picked = pickedOptions(r, choice, pick)
    const same = JSON.stringify([r.options, r.when ?? ''])
    if (shown.has(same)) return { ...base, state: 'repeat', picked }
    shown.add(same)

    const on = !optional || (choice.on ?? (pick?.default === 'on' ? true : pick?.default === 'off' ? false : r.strength === 'should' && !r.when))
    if (!on) {
      open++
      return { ...base, state: 'off', picked }
    }

    // The and/or paragraphs of the chosen option: the examiner's pick (one, the other, or both).
    const andOrIds = andOr.filter((id) => picked.some((j) => r.options[j].includes(id)))
    const andOrPicked = andOrIds.length
      ? (() => {
          const js = (choices[andOrKey(key)]?.picked ?? []).filter((j) => Number.isInteger(j) && j >= 0 && j < andOrIds.length)
          return js.length ? [...new Set(js)].sort((a, b) => a - b) : [0]
        })()
      : []
    const andOrOff = andOrIds.filter((_, j) => !andOrPicked.includes(j))
    const ids = [...new Set(picked.flatMap((j) => r.options[j]))].filter((id) => !present(id) && !andOrOff.includes(id))
    const extras = ids
      .filter((id) => asAppropriate.includes(id) && byId.has(id))
      .map((id) => ({ id, key: `${key}~${id}`, on: choices[`${key}~${id}`]?.on ?? false }))
    const far = ids.filter((id) => requiredElsewhere(id, fp.id))
    for (const id of far) if (!elsewhere.some((e) => e.id === id)) elsewhere.push({ id, requiredBy: fp.id })
    const here = ids.filter((id) => !far.includes(id) && byId.has(id) && extras.every((x) => x.id !== id || x.on))
    if (here.length === 0) return { ...base, state: 'elsewhere', picked, elsewhere: far }
    // Claim them now; they're visited once all this paragraph's requirements are decided.
    for (const id of here) planned.add(id)
    // The alternatives not picked are ruled out for the paragraphs below (and the and/or ones left out).
    const chosenIds = new Set(picked.flatMap((j) => r.options[j]))
    if (r.pick === 'one') for (const o of r.options) for (const id of o) if (!chosenIds.has(id)) ruledOut.add(id)
    for (const id of andOrOff) ruledOut.add(id)
    open++
    toVisit.set(key, here)
    return {
      ...base,
      state: 'in',
      picked,
      elsewhere: far,
      extras,
      ...(andOrIds.length ? { andOr: { key: andOrKey(key), ids: andOrIds, picked: andOrPicked } } : {}),
    }
  }
  /** Paragraphs claimed by an "in" group, by its key, not yet visited. */
  const toVisit = new Map<string, string[]>()

  const visit = (fp: FormParagraph, chosen = false): PlanNode => {
    const pickOf = (i: number) => picks[fp.id]?.[i]?.gap
    const indexed = fp.requirements.map((r, i) => ({ r, i, gap: pickOf(i) })).filter((x) => !REPLACEMENTS.has(groupKey(fp.id, x.i)))
    const goesBefore = (x: (typeof indexed)[number]) =>
      x.r.position === 'before' || (x.r.position === 'with' && x.gap !== undefined && x.gap < 0)
    // Farthest first above it, nearest first below it; ties (no data) keep the note's order.
    const before = indexed.filter(goesBefore).sort((a, b) => (a.gap ?? -0.5) - (b.gap ?? -0.5))
    const after = indexed.filter((x) => !goesBefore(x)).sort((a, b) => (a.gap ?? 0.5) - (b.gap ?? 0.5))
    // All of this paragraph's requirements are decided (in the note's order) before any chosen
    // paragraph's own: the same requirement asked again further down (7.06 by 7.15.aia and by 7.07.aia)
    // is then a repeat of the one nearer the clicked paragraph, which decides it.
    const groups = new Map<number, Group>()
    for (const x of indexed) groups.set(x.i, group(fp, x.r, x.i))
    for (const g of groups.values()) {
      const ids = toVisit.get(g.key)
      if (!ids) continue
      toVisit.delete(g.key)
      g.fps = ids.map((id) => {
        const node = visit(byId.get(id)!)
        const extra = g.extras.find((x) => x.id === id)
        return extra ? { ...node, extraKey: extra.key } : node
      })
    }
    return {
      id: fp.id,
      ...(chosen ? { chosen: true as const } : {}),
      before: before.map((x) => groups.get(x.i)!),
      after: after.map((x) => groups.get(x.i)!),
    }
  }

  const root = visit(paragraph, true)
  // An Add row decided before a later requirement put its paragraph in (7.30.05's conditional "one or
  // more of 7.30.06, 7.30.07" before its "7.30.06 after it", which real actions start on) is met by the plan after all: no Add row.
  const settle = (node: PlanNode) => {
    for (const g of [...node.before, ...node.after]) {
      if (g.state === 'off') {
        const j = g.requirement.options.findIndex((o) => o.every(present))
        if (j >= 0) {
          const ids = g.requirement.options[j]
          Object.assign(g, { state: 'met', picked: [j], metBy: { ids, inDocument: ids.every(has) } })
          open--
        }
      }
      g.fps.forEach(settle)
    }
  }
  settle(root)
  return { root, insert: flatten(root), elsewhere, open }
}

/** The options a requirement starts on, or the examiner's pick. */
function pickedOptions(r: FpRequirement, choice: Choice, pick?: RequirementPick): number[] {
  if (r.pick === 'all') return [0]
  const valid = (js?: number[]) => js?.filter((j) => Number.isInteger(j) && j >= 0 && j < r.options.length)
  const mine = valid(choice.picked)
  const typical = Array.isArray(pick?.default) ? valid(pick.default) : undefined
  const js = mine?.length ? mine : typical?.length ? typical : [0]
  return r.pick === 'one' ? js.slice(0, 1) : [...new Set(js)].sort((a, b) => a - b)
}

/** The form paragraphs going in, in document order. */
export function flatten(node: PlanNode): string[] {
  const groups = (gs: Group[]) => gs.flatMap((g) => (g.state === 'in' ? g.fps.flatMap(flatten) : []))
  return [...groups(node.before), node.id, ...groups(node.after)]
}
