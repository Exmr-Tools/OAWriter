// Form paragraph data, built from the MPEP's form paragraph chapter by scripts/build-form-paragraphs.mjs.
// Shaped for insertion into .docx: blocks of styled runs, with each [n] bracket as a field that
// becomes a Word FILLIN field (prompt from the examiner note) in Phase B.

export interface FormParagraph {
  /** As on the MPEP page, normalized: "7.15.aia", "8.23.03". */
  id: string
  /** "7" */
  chapter: string
  title: string
  regime?: 'aia' | 'fti'
  /** What gets inserted, in order. */
  blocks: FpBlock[]
  /** One per bracket number used in `blocks`, ascending. */
  fields: FpField[]
  /** Examiner note items, cleaned ("1. This form paragraph …"). */
  examinerNote: string[]
  /** Note items saying this paragraph must be preceded by / used with others. */
  prerequisites: FpPrereq[]
  /** Plain text with [n] for brackets, blocks separated by blank lines: for search and preview. */
  text: string
}

export interface FpBlock {
  /** para: body text; quote: indented statute/rule quotation; center: centered line. */
  kind: 'para' | 'quote' | 'center'
  /** Extra left indent from the source (points), e.g. sub-items. */
  indentPt?: number
  runs: FpRun[]
}

export type FpRun = FpTextRun | FpFieldRun

export interface FpTextRun {
  text: string
  italic?: true
  underline?: true
  sup?: true
}

export interface FpFieldRun {
  /** Bracket number: [1] → 1. */
  field: number
}

export interface FpField {
  n: number
  /** FILLIN prompt, e.g. "Insert the claim numbers which are under rejection." */
  prompt: string
  /** False when no "In bracket n" note exists and the prompt was made from surrounding text. */
  fromNote: boolean
}

export interface FpPrereq {
  /** The note item it came from. */
  note: string
  /** Linked form paragraph ids, in note order. */
  ids: string[]
  /** The note offers a choice ("either … or …"), so not every id is required. */
  alternatives: boolean
}

export interface FormParagraphData {
  source: { url: string; lastModified: string; sha256: string; builtAt: string }
  paragraphs: FormParagraph[]
}

export const isField = (r: FpRun): r is FpFieldRun => 'field' in r

/** Word bookmark OACS wraps an inserted paragraph in: "7.15.aia" → "FP_07_15_AIA". */
export function bookmarkName(id: string): string {
  const [chapter, ...rest] = id.trim().split('.')
  return ['FP', chapter.padStart(2, '0'), ...rest].join('_').toUpperCase()
}
