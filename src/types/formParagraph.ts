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
  /** Note items naming form paragraphs that go before, after or with this one. */
  requirements: FpRequirement[]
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

/**
 * One requirement from an examiner note: form paragraphs that go before this one ("must be
 * preceded by …", "must follow …"), after it ("must be followed by …", "conclude with …"), or
 * with it in no stated order ("used with …", "also use …"). A note can give several
 * ("14.24 or 14.25 AND 14.26" is a choice of 14.24 or 14.25, and 14.26).
 */
export interface FpRequirement {
  /** The note item it came from. */
  note: string
  /** Where the required form paragraphs go, relative to this one. */
  position: 'before' | 'after' | 'with'
  /** The note's word: must (also "is to", "MUST", an instruction), should, may (also "consider", "optionally"). */
  strength: 'must' | 'should' | 'may'
  /**
   * all: the one option, as is. one: the examiner picks one option ("either 7.20.aia or 7.103").
   * oneOrMore: the examiner picks any number, at least one ("one or more of 7.122 – 7.126").
   */
  pick: 'all' | 'one' | 'oneOrMore'
  /** Every form paragraph in `options`, in note order. */
  ids: string[]
  /** Ways to meet it, each a set of form paragraphs that together do ("7.07.aia and 7.08.aia"). */
  options: string[][]
  /**
   * Required only in some cases: the note's condition, e.g. "For applications claiming priority
   * to, or the benefit of, an application filed before March 16, 2013".
   */
  when?: string
  /**
   * The note says more than `options` can: a choice inside a choice ("7.07.aia and 7.08.aia, and
   * 7.12.aia as appropriate, or by 7.103"). Read `note` for the detail.
   */
  approximate?: true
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
