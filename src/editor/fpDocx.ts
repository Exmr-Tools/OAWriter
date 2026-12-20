// Builds the Word XML for inserting form paragraphs, the way the examiners' OACS toolchain writes them
// (checked against real office actions): each form paragraph wrapped in an FP_xx_yy bookmark, body
// paragraphs double-spaced with a 0.5" first-line indent, statute quotes indented 0.5" both sides and
// single-spaced, each [n] a bold FILLIN field whose prompt comes from the examiner note, and section
// headings centered, bold italic, wrapped in a HEADING_… bookmark.
//
// The result is a small .docx (the OA template's package with this body) that docEditor pastes into
// the office action, so an insert is one paste and one undo step.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { bookmarkName, isField, type FormParagraph, type FpBlock, type FpRun } from '@/types/formParagraph'

export type InsertItem = { kind: 'fp'; paragraph: FormParagraph } | { kind: 'heading'; label: string }

/** Word's limit on bookmark names. */
const MAX_BOOKMARK = 40
const TWIPS_PER_PT = 20

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** OACS's heading bookmark: "Claim Rejections - 35 USC § 102" → "HEADING_CLAIM_REJECTIONS_35_USC_102_". */
export function headingBookmarkName(label: string): string {
  const words = label.toUpperCase().match(/[A-Z0-9]+/g) ?? []
  return `HEADING_${words.join('_')}_`.slice(0, MAX_BOOKMARK)
}

/** `base`, or `base_2`, `base_3`, … if taken (Word needs unique bookmark names, at most 40 characters). */
export function uniqueBookmark(base: string, taken: Set<string>): string {
  const name = base.slice(0, MAX_BOOKMARK)
  if (!taken.has(name)) return name
  for (let i = 2; ; i++) {
    const suffix = `_${i}`
    const candidate = name.slice(0, MAX_BOOKMARK - suffix.length) + suffix
    if (!taken.has(candidate)) return candidate
  }
}

/** A FILLIN prompt as Word field-code text: inside "…", so straight quotes become curly and \ is doubled. */
function fieldText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"([^"]*)"/g, '“$1”').replace(/"/g, '”')
}

export function fillinInstr(prompt: string, n: number): string {
  return ` FILLIN "${fieldText(prompt)}" \\d "[ ${n} ]" `
}

/**
 * A sub-item: a paragraph that starts with its own label, "(A)", "(a)", "(1)", "(iv)", or "1.", "1)",
 * "a.", "a)", "iv." followed by a space or tab (7.23.aia's "1. Determining…"). It isn't given a list
 * number (it already has one), like block quotes and centered lines.
 */
export const startsWithItemLabel = (runs: FpRun[]) => {
  const first = runs[0]
  return (
    !!first &&
    !isField(first) &&
    /^\s*(\(([A-Za-z]{1,4}|\d{1,3})\)|(\d{1,3}|[a-z]|[ivx]{1,4})[.)][ \t])/.test(first.text)
  )
}

const run = (rPr: string, inner: string) => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${inner}</w:r>`
const text = (s: string) => `<w:t xml:space="preserve">${xmlEscape(s)}</w:t>`

function fieldRuns(prompt: string, n: number): string {
  const b = '<w:b/><w:bCs/>'
  return (
    run(b, '<w:fldChar w:fldCharType="begin"/>') +
    run(b, `<w:instrText xml:space="preserve">${xmlEscape(fillinInstr(prompt, n))}</w:instrText>`) +
    run(b, '<w:fldChar w:fldCharType="separate"/>') +
    run(b, text(`[ ${n} ]`)) +
    run(b, '<w:fldChar w:fldCharType="end"/>')
  )
}

function runsXml(runs: FpRun[], prompts: Map<number, string>): string {
  return runs
    .map((r) => {
      if (isField(r)) return fieldRuns(prompts.get(r.field) ?? `Fill in bracket ${r.field}.`, r.field)
      const rPr =
        (r.italic ? '<w:i/><w:iCs/>' : '') +
        (r.underline ? '<w:u w:val="single"/>' : '') +
        (r.sup ? '<w:vertAlign w:val="superscript"/>' : '')
      return run(rPr, text(r.text))
    })
    .join('')
}

/**
 * Paragraph properties OACS gives each kind of block. A quote is single-spaced with 12 pt after
 * each paragraph: double-spaced body text has a line's gap below it, so without the 12 pt the
 * next paragraph (another quote part, or the next form paragraph) would sit right against the
 * quote (the user's choice, 2026-12-15: every quote paragraph, so (a)(1) and (a)(2) stand apart).
 */
export function blockPPr(block: Pick<FpBlock, 'kind' | 'indentPt'>): string {
  const extra = Math.round((block.indentPt ?? 0) * TWIPS_PER_PT)
  switch (block.kind) {
    case 'quote':
      return `<w:spacing w:after="240" w:line="240" w:lineRule="auto"/><w:ind w:left="${720 + extra}" w:right="720"/>`
    case 'center':
      return '<w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/>'
    default:
      return `<w:spacing w:line="480" w:lineRule="auto"/><w:ind ${extra ? `w:left="${extra}" ` : ''}w:firstLine="720"/>`
  }
}

/**
 * The same properties as WordCraft's `para.set` takes, for re-applying them to the first pasted
 * paragraph (a paste merges it into the line it lands on).
 */
export function blockParaProps(kind: FpBlock['kind'] | 'heading', indentPt = 0): Record<string, unknown> {
  const base = { style: 'Normal', numbering: { num: 0, level: 0 }, spaceBefore: 0, spaceAfter: 0 }
  switch (kind) {
    case 'quote':
      return { ...base, spaceAfter: 12, align: 'left', indentLeft: 36 + indentPt, indentRight: 36, indentFirst: 0, lineSpacing: { rule: 'multiple', value: 1 } }
    case 'center':
      return { ...base, align: 'center', indentLeft: 0, indentRight: 0, indentFirst: 0, lineSpacing: { rule: 'multiple', value: 2 } }
    case 'heading':
      return { ...base, align: 'center', indentLeft: 0, indentRight: 0, indentFirst: 0, keepNext: true, lineSpacing: { rule: 'multiple', value: 2 } }
    default:
      return { ...base, align: 'left', indentLeft: indentPt, indentRight: 0, indentFirst: 36, lineSpacing: { rule: 'multiple', value: 2 } }
  }
}

export interface FragmentBody {
  /** `<w:p>` elements, one per inserted paragraph. */
  paragraphs: string[]
  /** Bookmark names used, in order (FP_… and HEADING_…). */
  bookmarks: string[]
  /** Kind of the first paragraph (for re-applying its formatting after the paste). */
  first: { kind: FpBlock['kind'] | 'heading'; indentPt?: number }
  /** Whether any FILLIN fields were written. */
  hasFields: boolean
  /**
   * Each paragraph's kind, in order: 'para' (body text, numbered when inserted into a list),
   * 'subpara' (a sub-item: its own indent, or its own "(A)" / "(1)" label; not numbered), 'quote',
   * 'center', 'heading'.
   */
  kinds: string[]
  /** Each item's paragraphs: [first, end) indexes into `paragraphs` (empty for an item with no text). */
  ranges: [number, number][]
}

/** The paragraphs for `items`, in order. `taken`: bookmark names already in the document. */
export function fragmentBody(items: InsertItem[], taken: Iterable<string> = []): FragmentBody {
  const names = new Set(taken)
  const paragraphs: string[] = []
  const bookmarks: string[] = []
  const kinds: string[] = []
  const ranges: [number, number][] = []
  let first: FragmentBody['first'] | null = null
  let hasFields = false
  let id = 1

  for (const item of items) {
    const from = paragraphs.length
    const name = uniqueBookmark(item.kind === 'fp' ? bookmarkName(item.paragraph.id) : headingBookmarkName(item.label), names)
    names.add(name)
    bookmarks.push(name)
    const bid = id++
    const start = `<w:bookmarkStart w:id="${bid}" w:name="${name}"/>`
    const end = `<w:bookmarkEnd w:id="${bid}"/>`

    if (item.kind === 'heading') {
      first ??= { kind: 'heading' }
      kinds.push('heading')
      paragraphs.push(
        `<w:p><w:pPr><w:keepNext/><w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
          start + run('<w:b/><w:bCs/><w:i/><w:iCs/>', text(item.label)) + end + '</w:p>',
      )
      ranges.push([from, paragraphs.length])
      continue
    }

    const prompts = new Map(item.paragraph.fields.map((f) => [f.n, f.prompt]))
    const blocks = item.paragraph.blocks.filter((b) => b.runs.length > 0)
    blocks.forEach((block, i) => {
      first ??= { kind: block.kind, indentPt: block.indentPt }
      if (block.runs.some(isField)) hasFields = true
      kinds.push(block.kind === 'para' && (block.indentPt || startsWithItemLabel(block.runs)) ? 'subpara' : block.kind)
      paragraphs.push(
        `<w:p><w:pPr>${blockPPr(block)}</w:pPr>` +
          (i === 0 ? start : '') +
          runsXml(block.runs, prompts) +
          (i === blocks.length - 1 ? end : '') +
          '</w:p>',
      )
    })
    ranges.push([from, paragraphs.length])
  }
  return { paragraphs, bookmarks, first: first ?? { kind: 'para' }, hasFields, kinds, ranges }
}

/**
 * A .docx holding `body`'s paragraphs: the template's package (so its styles, fonts and numbering
 * match the office action's) with its body replaced. A final empty paragraph carries the section
 * properties and isn't copied.
 */
export function fragmentDocx(template: Uint8Array, body: FragmentBody): Uint8Array {
  const files = unzipSync(template)
  const doc = strFromU8(files['word/document.xml'])
  const open = doc.indexOf('<w:body>')
  const sect = doc.lastIndexOf('<w:sectPr')
  if (open < 0 || sect < 0) throw new Error('Template has no document body')
  files['word/document.xml'] = strToU8(
    doc.slice(0, open + '<w:body>'.length) + body.paragraphs.join('') + '<w:p/>' + doc.slice(sect),
  )
  return zipSync(files, { level: 1 })
}
