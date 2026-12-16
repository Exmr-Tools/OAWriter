// Parser for the MPEP form paragraph chapter (mpep-9095-Form-Paragraph-Chapter.html).
// Used by scripts/build-form-paragraphs.mjs (Node strips the types) and by the unit tests.
import { parse, HTMLElement, NodeType, type Node } from 'node-html-parser'
import type { FormParagraph, FpBlock, FpField, FpPrereq, FpRun, FpTextRun } from '../src/types/formParagraph.ts'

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

// ── Examiner notes → prompts and prerequisites ────────────────────────────────────────────────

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

const PREREQ_RE = /\bpreceded (?:either )?by\b|\bmust (?:be used with|follow)\b|\b(?:use|used) (?:only )?(?:with|in conjunction with)\b/i

/**
 * The note's text with its "followed by / with …" clauses blanked out (each up to the next
 * "preceded" or the end of its sentence): the form paragraphs named there come after this one, so
 * they aren't prerequisites ("must be preceded by 7.30.03.h and followed with form paragraph
 * 7.30.05"). Blanked, not cut, so positions still match the note.
 */
function withoutFollowedBy(text: string): string {
  const re = /\bfollowed\s+(?:by|with)\b/gi
  let out = text
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const rest = text.slice(m.index)
    const end = rest.search(/\bpreceded\b|\.(?=\s|$)(?<!\d\.)/)
    const stop = m.index + (end > 0 ? end : rest.length)
    out = out.slice(0, m.index) + ' '.repeat(stop - m.index) + out.slice(stop)
  }
  return out
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Blank (keep positions) every match of `re` in `text`. */
const blank = (text: string, re: RegExp) => text.replace(re, (m) => ' '.repeat(m.length))

/** Where each linked form paragraph is named in `text`, in order. */
function namedAt(text: string, links: string[]): { id: string; at: number; end: number }[] {
  const found: { id: string; at: number; end: number }[] = []
  for (const id of new Set(links)) {
    const re = new RegExp(`(?<![\\d.])${escapeRe(id)}(?![\\d]|\\.\\d|\\.[a-z])`, 'gi')
    for (const m of text.matchAll(re)) found.push({ id, at: m.index!, end: m.index! + m[0].length })
  }
  // "7.03" inside "7.03.aia" when both are linked: keep the longer.
  return found
    .filter((f) => !found.some((g) => g !== f && g.at <= f.at && g.end >= f.end && g.end - g.at > f.end - f.at))
    .sort((a, b) => a.at - b.at)
}

/**
 * The prerequisites one "must be preceded by …" clause names, as groups that are each required,
 * every group a list of options (one option: required as is; several: the examiner picks one).
 *   "7.20.aia or 7.103"                       → [[7.20.aia], [7.103]]
 *   "either 7.07.aia and 7.08.aia or by 7.103" → [[7.07.aia, 7.08.aia], [7.103]]
 *   "14.24 or 14.25 AND 14.26"                → [[14.24], [14.25]] and [[14.26]]
 *   "7.30.02 or 7.103 and 7.34.01"            → [[7.30.02], [7.103]] and [[7.34.01]]
 */
export function optionGroups(clause: string, links: string[]): string[][][] {
  const ids = namedAt(clause, links)
  if (ids.length === 0) return []
  // How each id joins the one before it.
  type Join = 'group' | 'looseOr' | 'or' | 'and' | 'comma'
  const joins: Join[] = ids.map((f, i) => {
    if (i === 0) return 'comma'
    const between = clause.slice(ids[i - 1].end, f.at)
    if (/\bAND\b|\band then\b/.test(between)) return 'group'
    if (/\bor\b/i.test(between)) return /\bby\b|\bparagraphs?\b/i.test(between) ? 'looseOr' : 'or'
    return /\band\b/i.test(between) ? 'and' : 'comma'
  })
  const groups: { id: string; join: Join }[][] = [[]]
  ids.forEach((f, i) => {
    if (joins[i] === 'group') groups.push([])
    groups[groups.length - 1].push({ id: f.id, join: joins[i] })
  })
  const uniq = (xs: string[]) => [...new Set(xs)]
  return groups.flatMap((g): string[][][] => {
    // "either A and B, or by C": the "or by" splits options, each all of its ids.
    if (g.some((x) => x.join === 'looseOr')) {
      const options: string[][] = [[]]
      g.forEach((x, i) => (i > 0 && x.join === 'looseOr' ? options.push([x.id]) : options[options.length - 1].push(x.id)))
      return [options.map(uniq)]
    }
    if (g.some((x) => x.join === 'or')) {
      // "A, B, or C": any one of them.
      if (!g.some((x) => x.join === 'and')) return [uniq(g.map((x) => x.id)).map((id) => [id])]
      // "A or B and C": "or" binds tighter, so a choice of A or B, and C.
      const parts: string[][] = []
      g.forEach((x) => (x.join === 'or' ? parts[parts.length - 1].push(x.id) : parts.push([x.id])))
      return parts.map((p) => uniq(p).map((id) => [id]))
    }
    return [[uniq(g.map((x) => x.id))]]
  })
}

/**
 * The sentences of a note item that say this form paragraph must come after others, each with
 * the clause naming them and the condition it holds under, if any.
 */
function prereqClauses(text: string): { clause: string; when?: string }[] {
  // Sentences end at ". " before a capital (ids like "7.03.aia" have no space after their dots).
  const sentences = stripItemNumber(text).split(/(?<=\.)\s+(?=[A-Z(])/)
  const out: { clause: string; when?: string }[] = []
  for (const s of sentences) {
    const m = PREREQ_RE.exec(s)
    if (!m) continue
    let clause = withoutFollowedBy(s.slice(m.index + m[0].length))
    clause = blank(clause, /\([^()]*\)/g) // asides: "(to set forth … 112(f) or pre-AIA …)"
    clause = blank(clause, /\bmay (?:also )?be used\b.*$/i) // optional companions
    clause = blank(clause, /\bone or more of\b[^,;]*(?:as appropriate)?/gi) // "one or more of 7.08 to 7.14 as appropriate"
    clause = blank(clause, /\S+,?\s+if appropriate\b/gi) // "7.30.06, if appropriate"
    clause = clause.replace(/\band\/or\b/gi, 'and   ')
    // "For applications claiming priority …, this form paragraph must be preceded by": a condition.
    const lead = s.slice(0, m.index).match(/^(.*?)\s*(?:this (?:form )?paragraph|it)\s+(?:\w+\s+){0,3}$/i)?.[1]
    const when = /^this (?:form )?paragraph\b/i.test(lead ?? '') ? undefined : lead?.replace(/(?:,|\s+and)+$/, '').trim() || undefined
    out.push({ clause, ...(when ? { when } : {}) })
  }
  return out
}

function prerequisitesFrom(noteItems: { text: string; links: string[] }[]): FpPrereq[] {
  return noteItems
    .filter((i) => i.links.length && PREREQ_RE.test(i.text))
    .flatMap((i) =>
      prereqClauses(i.text).flatMap(({ clause, when }) =>
        optionGroups(clause, i.links).map((options) => ({
          note: i.text,
          ids: [...new Set(options.flat())],
          options,
          alternatives: options.length > 1,
          ...(when ? { when } : {}),
        })),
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
      prerequisites: prerequisitesFrom(noteItems),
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
