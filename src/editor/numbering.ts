// Office action numbering is our WordCraft copy's Patent examiner numbering (../wordcraft
// crates/engine/src/cmd/oa/numbering.rs and lists.rs): typed "N. ", Enter, the Numbering button and form
// paragraph inserts into a list. What's left here: which inserted paragraphs are body text (bodyRuns),
// and the OA layout, for tests to check lists against.

/** A list level as WordCraft's list.get / list.define describe it (points). */
export interface ListLevel {
  format?: string
  text?: string
  start?: number
  alignedAt?: number
  indentAt?: number
  tabAt?: number | null
  follow?: string
}

/** The parts of a docInspect block these rules use. */
export interface NumBlock {
  type?: string
  text?: string
  style?: string
  list?: { num: number; level: number }
  props?: { align?: string }
  objects?: { type: string; name?: string; instr?: string; result?: string }[]
}

const FORMATS = ['decimal', 'lowerLetter', 'lowerRoman'] as const

/** The OA list's nine levels: 1. / a. / i. repeating, each 0.5" further in. */
export const OA_LEVELS: ListLevel[] = Array.from({ length: 9 }, (_, i) => ({
  format: FORMATS[i % 3],
  text: `%${i + 1}.`,
  start: 1,
  alignedAt: 36 * i,
  indentAt: 36 * i,
  tabAt: 36 * (i + 1),
  follow: 'tab',
}))

const near = (a: number | null | undefined, b: number) => typeof a === 'number' && Math.abs(a - b) < 0.5

/** Whether a list has the OA layout (checked on its first level). */
export function isOaLayout(levels: ListLevel[] | undefined): boolean {
  const l = levels?.[0]
  return !!l && l.format === 'decimal' && l.text === '%1.' && near(l.alignedAt, 0) && near(l.indentAt, 0) && near(l.tabAt, 36)
}

/** [start, end) index ranges of consecutive `para` entries: the paragraphs to number. */
export function bodyRuns(kinds: string[]): [number, number][] {
  const runs: [number, number][] = []
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] !== 'para') continue
    const start = i
    while (i + 1 < kinds.length && kinds[i + 1] === 'para') i++
    runs.push([start, i + 1])
  }
  return runs
}
