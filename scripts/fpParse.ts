// Parser for the MPEP form paragraph chapter (mpep-9095-Form-Paragraph-Chapter.html).
// Used by scripts/build-form-paragraphs.mjs (Node strips the types) and by the unit tests.
import { parse, HTMLElement, NodeType, type Node } from 'node-html-parser'
import type { FormParagraph, FpBlock, FpField, FpRequirement, FpRun, FpTextRun } from '../src/types/formParagraph.ts'

export interface ParseResult {
  paragraphs: FormParagraph[]
  /** Anchors on the page that produced no entry, with why. */
  excluded: { anchor: string; reason: string }[]
  /** Anchors whose heading shows a different number (the heading wins). */
  renamed: { anchor: string; id: string }[]
}

type Style = Omit<FpTextRun, 'text'>

const ws = (s: string) => s.replace(/[\s ]+/g, ' ')

/** "08.23.03" → "8.23.03"; trims. */
export function normalizeId(raw: string): string {
  return raw.trim().replace(/^0+(?=\d)/, '')
}

// ── Inline content → runs ──────────────────────────────────────────────────────────────────────

/** Collect styled text segments from inline content (bold is dropped: it's the site's link styling). */
function collectSegments(node: Node, style: Style, out: FpTextRun[]) {
  if (node.nodeType === NodeType.TEXT_NODE) {
    const t = ws(node.text)
    if (t) out.push({ text: t, ...style })
    return
  }
  if (!(node instanceof HTMLElement)) return
  const tag = node.tagName?.toUpperCase()
  if (tag === 'BR') {
    out.push({ text: ' ', ...style })
    return
  }
  const next: Style = { ...style }
  if (tag === 'I' || tag === 'EM') next.italic = true
  if (tag === 'U' || (tag === 'SPAN' && /\bUnderline\b/i.test(node.getAttribute('class') ?? ''))) next.underline = true
  if (tag === 'SUP') next.sup = true
  for (const c of node.childNodes) collectSegments(c, next, out)
}

const sameStyle = (a: FpTextRun, b: FpTextRun) => !!a.italic === !!b.italic && !!a.underline === !!b.underline && !!a.sup === !!b.sup

/**
 * No space inside quotes. The page breaks the line between “ and a bold [1], which reads as “ [1]”.
 * Spaces after “ go. A straight " with a space before it and none after opens, one with no space
 * before it closes; one with spaces on both sides closes if the last straight quote opened (and
 * hasn't closed), as in `Defective " dated` (24.19.26), and otherwise opens (`limitation " [1]"`,
 * 7.34.23). Spaces after an opening one and before a closing one go. Works across the runs' edges.
 */
export function tidyQuoteSpaces(runs: FpTextRun[]): void {
  const joined = runs.map((r) => r.text).join('')
  const drop = new Set<number>()
  const dropSpaces = (from: number, step: 1 | -1) => {
    for (let i = from; joined[i] === ' '; i += step) drop.add(i)
  }
  let open = false // the last straight quote opened
  for (let i = 0; i < joined.length; i++) {
    const ch = joined[i]
    if (ch === '“') dropSpaces(i + 1, 1)
    if (ch !== '"') continue
    const spaceBefore = i === 0 || /[\s([]/.test(joined[i - 1])
    const spaceAfter = i === joined.length - 1 || joined[i + 1] === ' '
    if (!spaceBefore) open = false
    else if (!spaceAfter) open = true
    else if (open) {
      dropSpaces(i - 1, -1) // closes
      open = false
    } else {
      dropSpaces(i + 1, 1) // opens
      open = true
    }
  }
  if (drop.size === 0) return
  let at = 0
  for (const r of runs) {
    const start = at
    at += r.text.length
    r.text = [...r.text].filter((_, k) => !drop.has(start + k)).join('')
  }
}

/** Inline nodes → runs: whitespace collapsed, [n] brackets (even split across tags) become fields. */
export function inlineToRuns(nodes: Node[]): FpRun[] {
  const segs: FpTextRun[] = []
  for (const n of nodes) collectSegments(n, {}, segs)
  // Merge adjacent same-style segments; collapse spaces across boundaries.
  const merged: FpTextRun[] = []
  let atSpace = true // start of block, or the text so far ends in a space
  for (const s of segs) {
    const prev = merged[merged.length - 1]
    let text = s.text
    if (atSpace) text = text.replace(/^ +/, '')
    if (!text) continue
    atSpace = text.endsWith(' ')
    if (prev && sameStyle(prev, s)) prev.text += text
    else merged.push({ ...s, text })
  }
  // Trim the block's ends.
  if (merged.length) merged[0].text = merged[0].text.replace(/^ +/, '')
  if (merged.length) merged[merged.length - 1].text = merged[merged.length - 1].text.replace(/ +$/, '')
  // Tidy " ." / " ," left where tags met punctuation.
  for (const m of merged) m.text = m.text.replace(/ +([.,;:)])/g, '$1').replace(/\( +/g, '(')
  tidyQuoteSpaces(merged)

  // Find brackets over the joined text, then cut runs around them.
  const joined = merged.map((m) => m.text).join('')
  const re = /\[ *(\d+) *\]/g
  const cuts: { start: number; end: number; n: number }[] = []
  for (let m = re.exec(joined); m; m = re.exec(joined)) cuts.push({ start: m.index, end: m.index + m[0].length, n: Number(m[1]) })
  const runs: FpRun[] = []
  let pos = 0
  let ci = 0
  for (const seg of merged) {
    const segEnd = pos + seg.text.length
    let i = pos
    while (i < segEnd) {
      const c = cuts[ci]
      if (c && i >= c.start) {
        // Inside a bracket (it may span segments): emit the field where it ends.
        i = Math.min(segEnd, c.end)
        if (i === c.end) {
          runs.push({ field: c.n })
          ci++
        }
        continue
      }
      const stop = c ? Math.min(segEnd, c.start) : segEnd
      pushText(runs, { ...seg, text: joined.slice(i, stop) })
      i = stop
    }
    pos = segEnd
  }
  return runs
}

function pushText(runs: FpRun[], r: FpTextRun) {
  const prev = runs[runs.length - 1]
  if (prev && !('field' in prev) && sameStyle(prev, r)) prev.text += r.text
  else runs.push(r)
}

export const runsText = (runs: FpRun[]) => runs.map((r) => ('field' in r ? `[${r.field}]` : r.text)).join('')

// ── Examiner notes → prompts ────────────────────────────────────────────────

/** "1 and 2", "1-3", "1, 2 and 4", "1 through 3" → [1,2,...]. */
function bracketNumbers(s: string): number[] {
  const out: number[] = []
  for (const part of s.replace(/[[\]]/g, '').split(/,|\band\b|\bor\b|&/)) {
    const range = part.match(/(\d+)\s*(?:-|–|through|to)\s*(\d+)/)
    if (range) for (let n = +range[1]; n <= +range[2]; n++) out.push(n)
    else for (const m of part.matchAll(/\d+/g)) out.push(+m[0])
  }
  return out
}

/** "2. In bracket…" / "1 In bracket…" → "In bracket…" */
const stripItemNumber = (i: string) => i.replace(/^\d+(?:\.\s*|\s+(?=[A-Z(]))/, '')

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const NUMS = String.raw`\[?\d+\]?(?:\s*(?:,|-|–|and|&|or|through|to)\s*\[?\d+\]?)*`

/** Split a note item into sentences (not at "U.S.C." / "e.g." / "1.97"-style dots). */
function sentences(item: string): string[] {
  return item.split(/(?<=[a-z)”"’\]][.;])\s+(?=[A-Z(“"])/).map((x) => x.trim()).filter(Boolean)
}

function finishPrompt(s: string): string {
  let prompt = cap(s.trim()).replace(/\s*--\s*([^-]+?)\s*--\s*/g, '—$1—').replace(/\s+/g, ' ')
  if (prompt.length > 255) prompt = prompt.slice(0, 254).trimEnd() + '…'
  return prompt
}

/**
 * Prompts from examiner note items, the way OACS makes FILLIN prompts:
 *   "2. In bracket 1, insert the claim numbers…"  → 1: "Insert the claim numbers…"
 * then, for brackets still without one, any sentence that names the bracket
 *   "Insert the same claim numbers in brackets 3 and 4." → 3, 4: that sentence.
 */
export function promptsFromNotes(items: string[]): Map<number, string> {
  const prompts = new Map<number, string>()
  const lead = new RegExp(String.raw`(?<=^|[.;]\s+|\([a-z]\)\s*)In (?:the )?brackets?\s+(${NUMS})\s*[,:]?\s*([\s\S]*?)(?=\s*(?:\([a-z]\)\s*)?\bIn (?:the )?brackets?\s+\[?\d|$)`, 'gi')
  const items2 = items.map((i) => stripItemNumber(i))
  for (const item of items2) {
    for (const m of item.matchAll(lead)) {
      if (!/[a-z]/i.test(m[2])) continue
      for (const n of bracketNumbers(m[1])) if (!prompts.has(n)) prompts.set(n, finishPrompt(m[2]))
    }
  }
  const named = new RegExp(String.raw`\bbrackets?\s+(${NUMS})`, 'gi')
  for (const item of items2) {
    for (const sentence of sentences(item)) {
      for (const m of sentence.matchAll(named)) {
        for (const n of bracketNumbers(m[1])) if (!prompts.has(n)) prompts.set(n, finishPrompt(sentence))
      }
    }
  }
  return prompts
}

/** Prompt for a bracket with no note: the words just before it. */
export function fallbackPrompt(text: string, n: number): string {
  const at = text.indexOf(`[${n}]`)
  const before = text.slice(0, Math.max(0, at)).replace(/\[\d+\]/g, '…').trim().split(/\s+/).slice(-5).join(' ')
  return before ? `Fill in [${n}] (after "…${before}")` : `Fill in [${n}]`
}

// ── Examiner notes → requirements (form paragraphs that must come before or after this one) ──

type Position = FpRequirement['position']
type Strength = FpRequirement['strength']
type PickKind = FpRequirement['pick']

/**
 * Words that start a clause naming other form paragraphs, and where those go relative to this one.
 * `idsBefore`: the form paragraphs are named before the words ("Form paragraph 6.40 must follow.").
 * `flip`: "must follow" is either ("This form paragraph must follow 7.81": 7.81 comes before) or
 * ("Form paragraph 6.40 must follow": 6.40 comes after), decided by whether ids come first.
 * Order matters: the first trigger to match a span wins.
 */
interface Trigger { re: RegExp; position: Position; idsBefore?: true; flip?: true }
const TRIGGERS: Trigger[] = [
  { re: /\bpreceded\s+(?:either\s+)?by\b/gi, position: 'before' },
  { re: /\bshould\s+precede\s+this\b/gi, position: 'before', idsBefore: true },
  { re: /\b(?:must|should|may)\s+follow\s+(?:this|the|all)\b/gi, position: 'after', idsBefore: true },
  { re: /\b(?:must|should|may|is to|are to)\s+(?:also\s+)?follow\b/gi, position: 'before', flip: true },
  { re: /\bused\s+following\s+this\b/gi, position: 'after', idsBefore: true },
  { re: /\b(?:included|used|alone or)\s+following\b/gi, position: 'before' },
  { re: /\bfollowed:?\s+(?:either\s+)?(?:by|with)\b/gi, position: 'after' },
  { re: /\bfollow(?:ing)?\s+(?:this\s+(?:form\s+)?paragraph\s+|the\s+explanation\s+|explanation\s+)?(?:with|by)\b/gi, position: 'after' },
  { re: /\bconclude\b[^,.]{0,70}?\bwith\b/gi, position: 'after' },
  { re: /\bend with\b/gi, position: 'after' },
  { re: /\bmay\s+be\s+used\s+in\s+addition\s+to\s+this\b/gi, position: 'with', idsBefore: true },
  { re: /\busing\b(?=[^.]*\bshould also be made\b)|\balso be made\b[^.]*?\busing\b/gi, position: 'with' },
  { re: /\b(?:(?:must|should|may|can)\s+(?:also\s+)?)?(?:be\s+)?used\s+(?:only\s+)?(?:with|in conjunction with)\b|\buse\s+(?:only\s+)?(?:with|in conjunction with)\b/gi, position: 'with' },
  { re: /(?:^|,\s*)use(?=\s+form paragraphs?\s+[\w.]+\s+before this\b)/gi, position: 'before' },
  { re: /\bAlso use\b/g, position: 'with' },
  { re: /(?:^|,\s*)use(?=\s+form paragraph)/gi, position: 'with' },
]

/** Sentences that name other form paragraphs but don't ask for them. */
const NOT_A_REQUIREMENT = /\binstead\b|\bin lieu of\b|\bdoes not need\b|\bdo not use\b|\bwithout form paragraph\b|\brather than\b|\bshould not be used\b/i

/** Before / after / with, how strongly, and whether the examiner picks one or several. */
export const REQUIREMENT_RE = new RegExp(TRIGGERS.map((t) => t.re.source).join('|'), 'i')

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Blank (keep positions) every match of `re` in `text`. */
const blank = (text: string, re: RegExp) => text.replace(re, (m) => ' '.repeat(m.length))

/**
 * Where each form paragraph is named in `text`, in order: the note's links, plus ids written
 * without a link that are real form paragraphs (`known`), e.g. a range's far end.
 */
function namedAt(text: string, links: string[], known?: Set<string>): { id: string; at: number; end: number }[] {
  const candidates = new Set(links)
  if (known) {
    for (const m of text.matchAll(/(?<![\w.§])\d{1,2}\.\d+(?:\.(?:\d+|aia|fti|AE|h)\b)*/g)) {
      const before = text.slice(Math.max(0, m.index! - 10), m.index!)
      if (known.has(m[0]) && !/(?:CFR|U\.S\.C\.|§|Rule)\s*$/i.test(before)) candidates.add(m[0])
    }
  }
  const found: { id: string; at: number; end: number }[] = []
  for (const id of candidates) {
    const re = new RegExp(`(?<![\\d.])${escapeRe(id)}(?![\\d]|\\.\\d|\\.[a-z])`, 'gi')
    for (const m of text.matchAll(re)) found.push({ id, at: m.index!, end: m.index! + m[0].length })
  }
  // "7.03" inside "7.03.aia" when both are named: keep the longer.
  return found
    .filter((f) => !found.some((g) => g !== f && g.at <= f.at && g.end >= f.end && g.end - g.at > f.end - f.at))
    .sort((a, b) => a.at - b.at)
}

const suffixOf = (id: string) => id.match(/\.([a-z]+)$/i)?.[1].toLowerCase() ?? ''

/** "7.122 – 7.126" → every form paragraph between them, of the ends' kind (.fti ones for .fti ends). */
function expandRange(a: string, b: string, known?: Set<string>): string[] {
  if (!known) return [a, b]
  const sameSuffix = suffixOf(a) === suffixOf(b)
  const chapter = a.split('.')[0]
  const between = [...known]
    .filter((id) => id.split('.')[0] === chapter && compareIds(id, a) > 0 && compareIds(id, b) < 0)
    .filter((id) => !sameSuffix || suffixOf(id) === suffixOf(a))
  return [a, ...between, b].sort(compareIds)
}

export interface OptionGroup {
  /** Ways to meet it: one set (`pick: 'all'`), or several to choose from. */
  options: string[][]
  pick: PickKind
  /** "and then optionally by …", "7.30.06, if appropriate" */
  optional?: true
  /** The note says more than the options can ("7.07.aia and 7.08.aia, and 7.12.aia as appropriate, or by 7.103"). */
  approximate?: true
}

/**
 * The groups one clause names, each required on its own, every group a list of options.
 *   "7.20.aia or 7.103"                        → one of [7.20.aia], [7.103]
 *   "either 7.07.aia and 7.08.aia or by 7.103" → one of [7.07.aia, 7.08.aia], [7.103]
 *   "14.24 or 14.25 AND 14.26"                 → one of [14.24], [14.25]; and all of [14.26]
 *   "one or more of 7.82, 7.82.01 or 7.83"     → one or more of [7.82], [7.82.01], [7.83]
 *   "7.122 – 7.126 as appropriate"             → one or more of 7.122 … 7.126
 */
export function optionGroups(clause: string, links: string[], known?: Set<string>): OptionGroup[] {
  // "7.27.fti: 7.07.fti, one or more of 7.08.fti to 7.14.fti as appropriate, and 7.20.fti or by 7.103":
  // a choice inside a choice is more than the list can say; keep the required parts.
  if (/\bor\s+by\b/i.test(clause)) clause = blank(clause, /\bone or more of\b[^,;]*(?:as appropriate)?/gi)
  const ids = namedAt(clause, links, known)
  if (ids.length === 0) return []
  type Join = 'group' | 'looseOr' | 'or' | 'andor' | 'and' | 'range' | 'comma'
  const joins: Join[] = ids.map((f, i) => {
    if (i === 0) return 'comma'
    const between = clause.slice(ids[i - 1].end, f.at)
    if (/\bAND\b|\band then\b/.test(between)) return 'group'
    if (/^[\s,]*(?:-|–|—|to|through)?[\s,]*(?:form paragraphs?\s*)?$/i.test(between) && !/,/.test(between)) return 'range'
    if (/\band\/or\b/i.test(between)) return 'andor'
    if (/\bor\b/i.test(between)) return /\bby\b|\bparagraphs?\b/i.test(between) ? 'looseOr' : 'or'
    return /\band\b/i.test(between) ? 'and' : 'comma'
  })
  // "7.30.06, if appropriate": that one is optional.
  const soft = new Set(
    ids.filter((f, i) => /^[\s,]*(?:if|when|where) (?:appropriate|applicable)\b/i.test(clause.slice(f.end, ids[i + 1]?.at ?? clause.length))).map((f) => f.at),
  )
  const groups: { id: string; join: Join; at: number }[][] = [[]]
  ids.forEach((f, i) => {
    if (joins[i] === 'group') groups.push([])
    groups[groups.length - 1].push({ id: f.id, join: joins[i], at: f.at })
  })
  const uniq = (xs: string[]) => [...new Set(xs)]
  const manyWords = /\bone or more\b|\bany of\b|\band\/or\b|\bas (?:appropriate|applicable)\b/i
  return groups.flatMap((g, gi): OptionGroup[] => {
    // The group's own words: from the end of the previous group to the start of the next.
    const from = gi === 0 ? 0 : groups[gi - 1][groups[gi - 1].length - 1].at
    const to = gi + 1 < groups.length ? groups[gi + 1][0].at : clause.length
    const text = clause.slice(from, to)
    const optional = (gi > 0 && /\boptionally\b/i.test(clause.slice(from, g[0].at))) || soft.has(g[g.length - 1].at) ? ({ optional: true } as const) : {}
    // Ranges first: "A - B" becomes every id from A to B, each its own option.
    const items: { ids: string[]; join: Join; at: number }[] = []
    g.forEach((x) => {
      if (x.join === 'range' && items.length) {
        const prev = items[items.length - 1]
        const from = prev.ids[prev.ids.length - 1]
        prev.ids = [...prev.ids.slice(0, -1), ...expandRange(from, x.id, known)]
        ;(prev as { range?: true }).range = true
      } else items.push({ ids: [x.id], join: x.join, at: x.at })
    })
    const hasRange = items.some((x) => (x as { range?: true }).range)
    const many = manyWords.test(text) || items.some((x) => x.join === 'andor')
    if (items.some((x) => x.join === 'looseOr')) {
      const options: string[][] = [[]]
      items.forEach((x, i) => (i > 0 && x.join === 'looseOr' ? options.push([...x.ids]) : options[options.length - 1].push(...x.ids)))
      const approximate = /\bas appropriate\b|\bone or more\b|\band\/or\b/i.test(text) ? ({ approximate: true } as const) : {}
      return [{ options: options.map(uniq), pick: 'one', ...optional, ...approximate }]
    }
    const choice = items.some((x) => x.join === 'or' || x.join === 'andor') || hasRange || /\bone (?:or more )?of\b|\bany of\b|\beither\b/i.test(text)
    if (choice) {
      if (!items.some((x) => x.join === 'and') || hasRange || many) {
        const options = uniq(items.flatMap((x) => x.ids)).map((id) => [id])
        if (options.length === 1) return [{ options, pick: 'all', ...optional }]
        return [{ options, pick: many || (hasRange && !/\bone of\b|\beither\b/i.test(text)) ? 'oneOrMore' : 'one', ...optional }]
      }
      // "A or B and C": "or" binds tighter, so a choice of A or B, and C.
      const parts: { ids: string[]; last: number }[] = []
      items.forEach((x) => {
        if (x.join === 'or') parts[parts.length - 1].ids.push(...x.ids)
        else parts.push({ ids: [...x.ids], last: x.at })
        parts[parts.length - 1].last = x.at
      })
      const optionally = gi > 0 && /\boptionally\b/i.test(clause.slice(from, g[0].at))
      return parts.map((p) => ({
        options: uniq(p.ids).map((id) => [id]),
        pick: p.ids.length > 1 ? 'one' : 'all',
        ...(optionally || soft.has(p.last) ? { optional: true as const } : {}),
      }))
    }
    // "7.34.01 and 7.30.06, if appropriate": the optional ones apart.
    const firm = items.filter((x) => !soft.has(x.at)).flatMap((x) => x.ids)
    const extra = items.filter((x) => soft.has(x.at)).flatMap((x) => x.ids)
    return [
      ...(firm.length ? [{ options: [uniq(firm)], pick: 'all' as const, ...(optional && !extra.length ? optional : {}) }] : []),
      ...(extra.length ? [{ options: [uniq(extra)], pick: 'all' as const, optional: true as const }] : []),
    ]
  })
}

function strengthIn(text: string): Strength | undefined {
  const modals = [...text.matchAll(/\b(must|is to|are to|should|may|can|consider|optionally)\b/gi)]
  const last = modals[modals.length - 1]?.[1].toLowerCase()
  if (!last) return undefined
  if (last === 'should') return 'should'
  if (last === 'may' || last === 'can' || last === 'consider' || last === 'optionally') return 'may'
  return 'must'
}

interface Clause { clause: string; position: Position; strength: Strength; when?: string }

/** The clauses of one note item that ask for other form paragraphs. */
function requirementClauses(text: string, links: string[], known?: Set<string>): Clause[] {
  const sentences = stripItemNumber(text).split(/(?<=\.)\s+(?=[A-Z(])/)
  const out: Clause[] = []
  for (const s of sentences) {
    if (NOT_A_REQUIREMENT.test(s)) continue
    // Every trigger in the sentence, first match wins where they overlap.
    const hits: { at: number; end: number; t: Trigger }[] = []
    for (const t of TRIGGERS) {
      for (const m of s.matchAll(new RegExp(t.re.source, t.re.flags.includes('g') ? t.re.flags : t.re.flags + 'g'))) {
        const at = m.index! + (m[0].match(/^,?\s*/)?.[0].length ?? 0)
        const end = m.index! + m[0].length
        if (!hits.some((h) => at < h.end && end > h.at)) hits.push({ at, end, t })
      }
    }
    if (!hits.length) continue
    hits.sort((a, b) => a.at - b.at)
    // "If …, this form paragraph …" / "For applications …, this form paragraph …": a condition.
    const lead = s.match(/^((?:If|For|When|Where|Whenever)\b.*?),\s+(?=this\b|it\b|then\b|form paragraphs?\b|the examiner\b|a rejection\b|use\b|follow\b)/i)?.[1]
    hits.forEach((h, i) => {
      const prevEnd = i > 0 ? hits[i - 1].end : 0
      const nextAt = i + 1 < hits.length ? hits[i + 1].at : s.length
      const before = s.slice(prevEnd, h.at)
      const subjectIds = namedAt(before, links, known).length > 0 && !/\bthis (?:form )?paragraph\b/i.test(before)
      let position = h.t.position
      let idsBefore = !!h.t.idsBefore
      if (h.t.flip && subjectIds && i === 0) {
        position = 'after'
        idsBefore = true
      }
      const raw = idsBefore ? before : s.slice(h.end, nextAt)
      let clause = blank(raw, /\([^()]*\)/g) // asides: "(to set forth … 112(f) or pre-AIA …)"
      const strength = strengthIn(s.slice(prevEnd, h.end)) ?? 'must' // an instruction ("Follow with …", "Conclude with …")
      // A condition after the last id: "… 7.30.06 when, despite the absence of …".
      const named = namedAt(clause, links, known)
      let when = lead
      if (named.length && !idsBefore) {
        const cut = named[named.length - 1].end
        const t = raw.slice(cut).match(/^[\s,]*((?:when|where|whenever|if)\b(?!\s+(?:appropriate|applicable)\b).*?)[.\s]*$/i)?.[1]
        if (t) {
          when = when ? `${when}; ${t}` : t
          clause = clause.slice(0, cut)
        }
      }
      out.push({ clause, position, strength, ...(when ? { when } : {}) })
    })
  }
  return out
}

function requirementsFrom(noteItems: { text: string; links: string[] }[], self: string, known?: Set<string>): FpRequirement[] {
  const seen = new Set<string>()
  return noteItems
    .filter((i) => REQUIREMENT_RE.test(i.text))
    .flatMap((i) =>
      requirementClauses(i.text, i.links, known).flatMap(({ clause, position, strength, when }) =>
        optionGroups(clause, i.links, known).flatMap((g): FpRequirement[] => {
          const options = g.options.map((o) => o.filter((id) => id !== self)).filter((o) => o.length)
          if (!options.length) return []
          const pick: PickKind = options.length > 1 ? g.pick : 'all'
          const r: FpRequirement = {
            note: i.text,
            position,
            strength: g.optional ? 'may' : strength,
            pick,
            ids: [...new Set(options.flat())],
            options: pick === 'all' ? [[...new Set(options.flat())]] : options,
            ...(when ? { when } : {}),
            ...(g.approximate ? { approximate: true as const } : {}),
          }
          const key = JSON.stringify([r.position, r.strength, r.pick, r.options, r.when])
          if (seen.has(key)) return []
          seen.add(key)
          return [r]
        }),
      ),
    )
}

// ── Page → paragraphs ─────────────────────────────────────────────────────────────────────────

const HEADING_RE = /^(\d+\.[\dA-Za-z.]*[\dA-Za-z])\s+(.*)$/

function blockKind(el: HTMLElement): Pick<FpBlock, 'kind' | 'indentPt'> {
  const align = (el.getAttribute('align') ?? '').toLowerCase()
  const style = el.getAttribute('style') ?? ''
  if (align === 'center' || /text-align:\s*center/i.test(style)) return { kind: 'center' }
  const indent = style.match(/margin-left:\s*([\d.]+)pt/i)
  return indent ? { kind: 'para', indentPt: Number(indent[1]) } : { kind: 'para' }
}

function noteItemText(el: HTMLElement): { text: string; links: string[] } {
  const text = ws(el.text).trim().replace(/ +([.,;:)])/g, '$1')
  const links = el
    .querySelectorAll('a[href^="#fp"]')
    .map((a) => normalizeId((a.getAttribute('href') ?? '').slice(3)))
    .filter(Boolean)
  return { text, links }
}

export function parseFormParagraphPage(html: string): ParseResult {
  const root = parse(html)
  const result: ParseResult = { paragraphs: [], excluded: [], renamed: [] }
  const seen = new Set<string>()
  // Every form paragraph on the page, so notes can name ones they don't link (a range's far end).
  const known = new Set(
    root.querySelectorAll('div.formPara1 h1').map((h) => ws(h.text).trim().match(HEADING_RE)?.[1]).filter((x): x is string => !!x).map(normalizeId),
  )

  for (const div of root.querySelectorAll('div.formPara1')) {
    const anchor = normalizeId(div.querySelector('a[name]')?.getAttribute('name')?.replace(/^fp/, '') ?? '')
    const h1 = div.querySelector('h1')
    const heading = ws(h1?.text ?? '').trim()
    const hm = heading.match(HEADING_RE)
    if (!hm) {
      result.excluded.push({ anchor, reason: `unrecognized heading "${heading}"` })
      continue
    }
    const title = hm[2].trim()
    if (/^\[?reserved\]?$/i.test(title)) {
      result.excluded.push({ anchor, reason: 'reserved' })
      continue
    }
    const id = normalizeId(hm[1])
    if (anchor && anchor !== id) result.renamed.push({ anchor, id })
    if (seen.has(id)) {
      result.excluded.push({ anchor, reason: `duplicate of ${id}` })
      continue
    }

    const blocks: FpBlock[] = []
    const noteItems: { text: string; links: string[] }[] = []
    let inNote = false
    let inline: Node[] = []
    const pushBlock = (nodes: Node[], kind: Pick<FpBlock, 'kind' | 'indentPt'>) => {
      const runs = inlineToRuns(nodes)
      if (runs.length && runsText(runs).trim()) blocks.push({ ...kind, runs })
    }
    const flush = () => {
      if (inline.length) pushBlock(inline, { kind: 'para' })
      inline = []
    }

    for (const child of div.childNodes) {
      if (!(child instanceof HTMLElement)) {
        if (!inNote && child.nodeType === NodeType.TEXT_NODE && child.text.trim()) inline.push(child)
        continue
      }
      const tag = child.tagName.toUpperCase()
      if (tag === 'H1' || (tag === 'A' && child.getAttribute('name'))) continue
      if (tag === 'P' && /\[top\]/i.test(child.text)) continue
      if (/^H[2-6]$/.test(tag) && /examiner note/i.test(child.text)) {
        flush()
        inNote = true
        continue
      }
      if (inNote) {
        if (tag === 'UL' || tag === 'OL') child.querySelectorAll('li').forEach((li) => noteItems.push(noteItemText(li)))
        else if (tag === 'P' && child.text.trim()) noteItems.push(noteItemText(child))
        continue
      }
      if (tag === 'P') {
        flush()
        pushBlock(child.childNodes, blockKind(child))
      } else if (tag === 'BLOCKQUOTE') {
        flush()
        const parts = child.querySelectorAll('p, li')
        if (parts.length) parts.forEach((p) => pushBlock(p.childNodes, { kind: 'quote' }))
        else pushBlock(child.childNodes, { kind: 'quote' })
      } else if (tag === 'UL' || tag === 'OL') {
        flush()
        child.querySelectorAll('li').forEach((li) => pushBlock(li.childNodes, { kind: 'para' }))
      } else if (tag === 'DIV') {
        flush()
        const ps = child.querySelectorAll('p')
        if (ps.length) ps.forEach((p) => pushBlock(p.childNodes, blockKind(p)))
        else pushBlock(child.childNodes, blockKind(child))
      } else if (/^H[2-6]$/.test(tag)) {
        flush()
        pushBlock(child.childNodes, { kind: 'center' })
      } else {
        inline.push(child) // B, I, A, SPAN, BR … at top level
      }
    }
    flush()

    if (!blocks.length) {
      result.excluded.push({ anchor, reason: 'no body text' })
      continue
    }
    seen.add(id)

    const text = blocks.map((b) => runsText(b.runs)).join('\n\n')
    const examinerNote = noteItems.map((i) => i.text).filter(Boolean)
    const notePrompts = promptsFromNotes(examinerNote)
    const numbers = [...new Set(blocks.flatMap((b) => b.runs.flatMap((r) => ('field' in r ? [r.field] : []))))].sort((a, b) => a - b)
    // A single bracket described as "the bracket" ("Capitalize each letter of the term in the bracket…").
    if (numbers.length === 1 && !notePrompts.has(numbers[0])) {
      const s = examinerNote.map((i) => stripItemNumber(i)).find((i) => /\bthe bracket\b/i.test(i))
      if (s) notePrompts.set(numbers[0], cap(s).slice(0, 255))
    }
    const fields: FpField[] = numbers.map((n) =>
      notePrompts.has(n)
        ? { n, prompt: notePrompts.get(n)!, fromNote: true }
        : { n, prompt: fallbackPrompt(text, n), fromNote: false },
    )
    const suffix = id.match(/\.(aia|fti)$/i)?.[1].toLowerCase() as 'aia' | 'fti' | undefined

    result.paragraphs.push({
      id,
      chapter: id.split('.')[0],
      title,
      ...(suffix ? { regime: suffix } : {}),
      blocks,
      fields,
      examinerNote,
      requirements: requirementsFrom(noteItems, id, known),
      text,
    })
  }

  result.paragraphs.sort((a, b) => compareIds(a.id, b.id))
  return result
}

/** Numeric-aware ordering: 7.9 < 7.10 < 7.10.01 < 7.10.aia. */
export function compareIds(a: string, b: string): number {
  const pa = a.split('.')
  const pb = b.split('.')
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i]
    const y = pb[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny && +x !== +y) return +x - +y
    if (nx !== ny) return nx ? -1 : 1
    if (x !== y) return x.localeCompare(y)
  }
  return 0
}
