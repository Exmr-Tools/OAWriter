// The Outline panel's sections: the document's headings.
// Headings are the ones Patent examiner numbering looks past (HEADING_ bookmarks, Heading 1–9 styles,
// centered lines; outlineParagraphs, below). A known section heading typed on a plain line counts too;
// a numbered line or a figure caption never does. Under each heading: its rejections and the claims
// they treat (src/editor/claims/).
import type { CatNode } from '@/components/form-paragraphs/categories'
import { FIGURE_CAPTION, dispositionWarnings, findClaims, findDispositions, type ClaimBlock, type Disposition, type Ground } from '@/editor/claims'

/** A body paragraph that's a heading or numbered (outlineParagraphs). */
export interface OutlineParagraph {
  /** The body block's index, as docInspect counts them. */
  index: number
  heading: boolean
  list?: { num: number; level: number }
}

/** A body block as WordCraft's docInspect describes it: what the heading rule reads. */
export interface InspectedBlock {
  type?: string
  style?: string
  list?: { num: number; level: number }
  props?: { align?: string }
  objects?: { type: string; name?: string }[]
}

/**
 * The body's headings and numbered paragraphs, by the rule Patent examiner numbering uses to look past
 * headings (is_heading in our WordCraft copy, crates/engine/src/cmd/oa/numbering.rs): a HEADING_
 * bookmark (a form paragraph heading), a Heading 1–9 style, or centered. docInspect gives a paragraph's
 * own alignment and list, not its style's: a line centered or numbered only through its style isn't
 * seen as such (18 lines in 120 office actions, mostly figure captions, checked against the engine).
 */
export function outlineParagraphs(blocks: InspectedBlock[]): OutlineParagraph[] {
  const out: OutlineParagraph[] = []
  blocks.forEach((b, index) => {
    if (b.type && b.type !== 'paragraph') return
    const heading =
      (b.objects ?? []).some((o) => o.type === 'bookmarkStart' && !!o.name?.startsWith('HEADING_')) ||
      /^heading\s*[1-9]$/i.test(b.style ?? '') ||
      b.props?.align === 'center'
    const list = b.list && b.list.num !== 0 ? { num: b.list.num, level: b.list.level } : undefined
    if (heading || list) out.push(list ? { index, heading, list } : { index, heading })
  })
  return out
}

export interface OutlineSection {
  /** The heading's block index; -1 for what comes before the first heading. */
  index: number
  /** The block to go to: the heading, or the first block with text above the first heading. */
  at: number
  title: string
  /** The caret is in this section. */
  current: boolean
  /** Its rejections, in order. */
  rejections: Rejection[]
  /** Claims discussed under this (rejection) heading before any statement: where, and which. */
  /** Rejections made with no statement, one per statute. */
  unstated: { at: number; claims: number[]; basis: string }[]
  /** Objections and allowable subject matter in this section. */
  dispositions: (Disposition & { current: boolean; warnings: string[] })[]
}

export interface Rejection extends Ground {
  /** The caret is in this rejection (its statement or discussion). */
  current: boolean
}

/** What a docInspect block needs for the outline. */
export interface OutlineBlock {
  text?: string
}

/** Text of a section heading row: one line, spaces collapsed. */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Heading texts the form paragraph panel inserts, lowercased: a typed one counts as a heading. */
export function headingLabels(...trees: CatNode[][]): Set<string> {
  const out = new Set<string>()
  const walk = (nodes: CatNode[]) => {
    for (const n of nodes) {
      const label = n.headingLabel ?? n.label
      if (n.isHeading && label) out.add(clean(label).toLowerCase())
      if (n.children) walk(n.children)
    }
  }
  for (const t of trees) walk(t)
  return out
}

/** Whether a block is a section heading: a non-empty, unnumbered paragraph outlineParagraphs marks as a heading (not a figure caption), or a known heading label. */
function isHeading(text: string, p: OutlineParagraph | undefined, labels: Set<string>): boolean {
  return !!text && !p?.list && ((!!p?.heading && !FIGURE_CAPTION.test(text)) || labels.has(text.toLowerCase()))
}

/** The blocks as the claim readers take them (src/editor/claims/, claimList.ts): text, and whether it's a section heading. */
export function claimBlocksOf(blocks: OutlineBlock[], paragraphs: OutlineParagraph[], labels: Set<string> = new Set()): ClaimBlock[] {
  const engine = new Map(paragraphs.map((p) => [p.index, p]))
  return blocks.map((b, i) => ({ text: b.text ?? '', heading: isHeading(clean(b.text ?? ''), engine.get(i), labels) }))
}

/**
 * The sections, in document order. A heading is a non-empty, unnumbered paragraph that outlineParagraphs
 * marks as a heading or whose text is a known heading label. Text above the first heading gets a
 * section of its own. `caret` is the caret's block index (null when it isn't in the body).
 */
export function buildOutline(
  blocks: OutlineBlock[],
  paragraphs: OutlineParagraph[],
  caret: number | null,
  labels: Set<string> = new Set(),
): OutlineSection[] {
  const engine = new Map(paragraphs.map((p) => [p.index, p]))
  const sections: OutlineSection[] = []

  blocks.forEach((b, i) => {
    const p = engine.get(i)
    const text = clean(b.text ?? '')
    if (isHeading(text, p, labels)) {
      sections.push({ index: i, at: i, title: text, current: false, rejections: [], unstated: [], dispositions: [] })
    } else if (sections.length === 0 && text) {
      sections.push({ index: -1, at: i, title: '(Before the first heading)', current: false, rejections: [], unstated: [], dispositions: [] })
    }
  })

  const headings = new Set(sections.map((s) => s.index))
  const claimBlocks = blocks.map((b, i) => ({ text: b.text ?? '', heading: headings.has(i) }))
  const claims = findClaims(claimBlocks, caret)
  const byIndex = new Map(sections.map((s) => [s.index, s]))
  claims.grounds.forEach((g, k) => {
    // The rejection runs to the next statement or heading.
    const next = claims.grounds[k + 1]
    const nextHeading = sections.find((s) => s.index > g.statement)?.index ?? Infinity
    const end = Math.min(next?.statement ?? Infinity, nextHeading)
    const current = caret !== null && caret >= g.statement && caret < end
    byIndex.get(g.section)?.rejections.push({ ...g, current })
  })
  const dispositions = findDispositions(claimBlocks)
  const warnings = dispositionWarnings(claims, dispositions, caret)
  dispositions.forEach((d, k) => byIndex.get(d.section)?.dispositions.push({ ...d, current: caret === d.at, warnings: warnings[k] }))
  for (const u of claims.unstated) {
    const s = byIndex.get(u.section)
    if (s) s.unstated.push({ at: u.at, claims: u.claims, basis: u.basis })
  }

  if (caret !== null) {
    // The section whose heading is the last one at or above the caret.
    let at = -1
    sections.forEach((s, k) => {
      if (s.index <= caret) at = k
    })
    if (at >= 0) sections[at].current = true
  }
  return sections
}
