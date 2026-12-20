// @vitest-environment node
import {
  compareIds,
  fallbackPrompt,
  normalizeId,
  optionGroups,
  parseFormParagraphPage,
  promptsFromNotes,
  runsText,
  tidyQuoteSpaces,
} from '../../scripts/fpParse.ts'
import { bookmarkName } from '@/types/formParagraph'

// Snippets in the MPEP page's own markup (whitespace and all).
const page = (...divs: string[]) => `<html><body>${divs.map((d) => `<div xmlns="" class="formPara1">${d}</div>`).join('')}</body></html>`

const FP_7_15_AIA = `
  <a name="fp7.15.aia"></a>
  <h1 class="page-title">7.15.aia  Rejection, 35 U.S.C. 102(a)(1)/102(a)(2)</h1>
  <p id="x">Claim(s)
     <b id="">[1]</b> is/are rejected under
     <b>
        <a href="mpep-9015-appx-l.html#al">35 U.S.C. 102</a>
     </b>
     <b id="">[2]</b> as being
     <b id="">[3]</b> by
     <b id="">[4]</b>.
  </p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. This form paragraph must be preceded by form paragraph <b><a href="#fp7.03.aia">7.03.aia</a></b> .</li>
  <li class="nobull">2. In bracket 1, insert the claim numbers which are under rejection.</li>
  <li class="nobull">3. In bracket 2, insert either “(a)(1)” or “(a)(2)” or both.</li>
  <li class="nobull">4. In bracket 3, insert either --clearly anticipated-- or --anticipated-- with an explanation at the end of the paragraph.</li>
  <li class="nobull">5. In bracket 4, insert the prior art relied upon.</li>
  <li class="nobull">6. This rejection must be preceded either by form paragraph <b><a href="#fp7.07.aia">7.07.aia</a></b> and form paragraphs <b><a href="#fp7.08.aia">7.08.aia</a></b>, or by form paragraph <b><a href="#fp7.103">7.103</a></b>.</li>
  </ul>
  <p align="right"><a href="#top">[top]</a></p>`

const FP_2_05 = `
  <a name="fp2.05"></a>
  <h1 class="page-title">2.05  Possible Status as Continuation</h1>
  <p>disclosed in prior Application No.
  <b id="">[1]</b>, filed
  <b id=""> [2</b>], and names the inventor.</p>`

const FP_QUOTE = `
  <a name="fp7.30.01"></a>
  <h1 class="page-title">7.30.01  Statement of Statutory Basis, 35 U.S.C. 101</h1>
  <p>The following is a quotation of 35 U.S.C. 101:</p>
  <blockquote><p>Whoever invents or discovers any new and useful process ... may obtain a patent therefor, subject to the conditions and requirements of this title.</p></blockquote>
  <p align="center">CONCLUSION</p>
  <p style="margin-left: 12pt;">(a) indented item</p>
  <p>This is <span class="Underline">not</span> a <i>prima facie</i> case<sup>1</sup>.</p>`

const RESERVED = `<a name="fp7.05.018"></a><h1 class="page-title">7.05.018 [Reserved]</h1><p></p>`
const LEADING_ZERO = `<a name="fp08.23.03"></a><h1 class="page-title">08.23.03 No Telephone Restriction</h1><p>Text.</p>`

// Form paragraphs named after "followed by / with" come after this one: not prerequisites.
const FOLLOWED = `
  <a name="fp7.30.03"></a>
  <h1 class="page-title">7.30.03  Statement of Statutory Basis, 35 U.S.C. 112(f)</h1>
  <p>The following is a quotation of 35 U.S.C. 112(f):</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">3. This form paragraph must be preceded by <b><a href="#fp7.30.03.h">7.30.03.h</a></b> and followed with form paragraph <b><a href="#fp7.30.05">7.30.05</a></b>.</li>
  </ul>`
const FOLLOWED_2 = `
  <a name="fp14.26"></a>
  <h1 class="page-title">14.26  Rejection, 35 U.S.C. 101</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. This form paragraph MUST be preceded by form paragraph <b><a href="#fp14.24">14.24</a></b> or <b><a href="#fp14.25">14.25</a></b> and followed by one or more of the appropriate form paragraphs <b><a href="#fp14.26.01">14.26.01</a></b> to <b><a href="#fp14.27.03">14.27.03</a></b>.</li>
  </ul>`
const FOLLOWS = `
  <a name="fp7.82"></a>
  <h1 class="page-title">7.82  Follows</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">2. This form paragraph must follow form paragraph <b><a href="#fp7.81">7.81</a></b>.</li>
  </ul>`

const CONDITIONAL = `
  <a name="fp7.21.aia"></a>
  <h1 class="page-title">7.21.aia  Rejection, 35 U.S.C. 103</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. This form paragraph should only be used in an application filed on or after March 16, 2013. This form paragraph must be preceded by form paragraph <b><a href="#fp7.03.aia">7.03.aia</a></b>.</li>
  <li class="nobull">2. This form paragraph must be preceded by either form paragraph <b><a href="#fp7.20.aia">7.20.aia</a></b> or form paragraph <b><a href="#fp7.103">7.103</a></b>.</li>
  <li class="nobull">7. For applications claiming priority to, or the benefit of, an application filed before March 16, 2013, this form paragraph must be preceded by form paragraph <b><a href="#fp7.06">7.06</a></b>.</li>
  </ul>`

describe('parseFormParagraphPage', () => {
  const { paragraphs, excluded } = parseFormParagraphPage(page(FP_7_15_AIA, FP_2_05, FP_QUOTE, RESERVED, LEADING_ZERO))
  const get = (id: string) => paragraphs.find((p) => p.id === id)!

  it('turns brackets into fields and drops the citation-link bold', () => {
    const fp = get('7.15.aia')
    expect(fp.regime).toBe('aia')
    expect(fp.blocks).toEqual([
      {
        kind: 'para',
        runs: [
          { text: 'Claim(s) ' },
          { field: 1 },
          { text: ' is/are rejected under 35 U.S.C. 102 ' },
          { field: 2 },
          { text: ' as being ' },
          { field: 3 },
          { text: ' by ' },
          { field: 4 },
          { text: '.' },
        ],
      },
    ])
    expect(fp.text).toBe('Claim(s) [1] is/are rejected under 35 U.S.C. 102 [2] as being [3] by [4].')
  })

  it('makes OACS-style FILLIN prompts from the examiner note', () => {
    expect(get('7.15.aia').fields).toEqual([
      { n: 1, prompt: 'Insert the claim numbers which are under rejection.', fromNote: true },
      { n: 2, prompt: 'Insert either “(a)(1)” or “(a)(2)” or both.', fromNote: true },
      { n: 3, prompt: 'Insert either—clearly anticipated—or—anticipated—with an explanation at the end of the paragraph.', fromNote: true },
      { n: 4, prompt: 'Insert the prior art relied upon.', fromNote: true },
    ])
  })

  it('reads prerequisites from linked form paragraphs, marking either/or choices', () => {
    expect(get('7.15.aia').prerequisites).toEqual([
      expect.objectContaining({ ids: ['7.03.aia'], alternatives: false }),
      expect.objectContaining({ ids: ['7.07.aia', '7.08.aia', '7.103'], alternatives: true }),
    ])
    expect(get('7.15.aia').prerequisites[0].note).toBe('1. This form paragraph must be preceded by form paragraph 7.03.aia.')
  })

  it('leaves out form paragraphs the note says come after ("followed by / with")', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(FOLLOWED, FOLLOWED_2, FOLLOWS))
    const prereqs = (id: string) => ps.find((p) => p.id === id)!.prerequisites.map((r) => ({ ids: r.ids, alternatives: r.alternatives }))
    expect(prereqs('7.30.03')).toEqual([{ ids: ['7.30.03.h'], alternatives: false }])
    expect(prereqs('14.26')).toEqual([{ ids: ['14.24', '14.25'], alternatives: true }])
    // "Must follow" is a prerequisite.
    expect(prereqs('7.82')).toEqual([{ ids: ['7.81'], alternatives: false }])
  })

  it('keeps a note\'s condition ("For applications claiming priority …")', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(CONDITIONAL))
    expect(ps[0].prerequisites).toEqual([
      expect.objectContaining({ options: [['7.03.aia']], alternatives: false }),
      expect.objectContaining({ options: [['7.20.aia'], ['7.103']], alternatives: true }),
      expect.objectContaining({
        options: [['7.06']],
        when: 'For applications claiming priority to, or the benefit of, an application filed before March 16, 2013',
      }),
    ])
    expect(ps[0].prerequisites[0].when).toBeUndefined()
  })

  it('repairs a bracket split across tags ([2</b>])', () => {
    expect(get('2.05').text).toBe('disclosed in prior Application No. [1], filed [2], and names the inventor.')
    expect(get('2.05').fields.map((f) => f.fromNote)).toEqual([false, false])
  })

  it('keeps quotes, centered lines, indents, underline, italic and superscript', () => {
    const fp = get('7.30.01')
    expect(fp.blocks.map((b) => b.kind)).toEqual(['para', 'quote', 'center', 'para', 'para'])
    expect(fp.blocks[3].indentPt).toBe(12)
    expect(fp.blocks[4].runs).toEqual([
      { text: 'This is ' },
      { text: 'not', underline: true },
      { text: ' a ' },
      { text: 'prima facie', italic: true },
      { text: ' case' },
      { text: '1', sup: true },
      { text: '.' },
    ])
  })

  it('excludes reserved entries and normalizes a leading-zero id', () => {
    expect(excluded).toEqual([{ anchor: '7.5.018'.replace('7.5', '7.05'), reason: 'reserved' }])
    expect(get('8.23.03').chapter).toBe('8')
  })
})

describe('tidyQuoteSpaces', () => {
  const tidy = (...texts: string[]) => {
    const runs = texts.map((text) => ({ text }))
    tidyQuoteSpaces(runs)
    return runs.map((r) => r.text)
  }
  it('drops spaces after “, also across runs', () => {
    expect(tidy('The term “ ', '[1]” in claim')).toEqual(['The term “', '[1]” in claim'])
    expect(tidy('The term “', ' [1]”')).toEqual(['The term “', '[1]”'])
    expect(tidy('“ Basic Search”')).toEqual(['“Basic Search”'])
  })
  it('drops the space inside straight quotes by their shape, and leaves the rest', () => {
    expect(tidy('Claim limitation " [1]" invokes')).toEqual(['Claim limitation "[1]" invokes'])
    expect(tidy('document "Sequence Listing is Defective " dated')).toEqual(['document "Sequence Listing is Defective" dated'])
    expect(tidy('contains a "Sequence Listing as a PDF file')).toEqual(['contains a "Sequence Listing as a PDF file'])
    expect(tidy('a ”Computer Program Listing')).toEqual(['a ”Computer Program Listing'])
  })
})

describe('prompt helpers', () => {
  it('handles bracket lists, ranges, missing commas, colons and mid-item instructions', () => {
    const p = promptsFromNotes([
      '1. In brackets 1 and 3, insert the application number.',
      '2. In bracket 2 insert the filing date.',
      '3. In bracket 4: For international applications, identify the claims.',
      '4. (a) In brackets 5-6, add groups as necessary. (b) In bracket 7, insert “withdrawn”.',
      '5. Insert the same claim numbers in brackets 8 and 9.',
    ])
    expect(Object.fromEntries(p)).toEqual({
      1: 'Insert the application number.',
      3: 'Insert the application number.',
      2: 'Insert the filing date.',
      4: 'For international applications, identify the claims.',
      5: 'Add groups as necessary.',
      6: 'Add groups as necessary.',
      7: 'Insert “withdrawn”.',
      8: 'Insert the same claim numbers in brackets 8 and 9.',
      9: 'Insert the same claim numbers in brackets 8 and 9.',
    })
  })

  it('falls back to the words before the bracket', () => {
    expect(fallbackPrompt('The drawings filed on [1] are objected to.', 1)).toBe('Fill in [1] (after "…The drawings filed on")')
    expect(fallbackPrompt('[1] is rejected.', 1)).toBe('Fill in [1]')
  })

  it('orders ids numerically and normalizes them', () => {
    expect(['7.10', '7.9', '7.10.aia', '7.10.01'].sort(compareIds)).toEqual(['7.9', '7.10', '7.10.01', '7.10.aia'])
    expect(normalizeId(' 08.23.03 ')).toBe('8.23.03')
  })

  it('renders runs back to text', () => {
    expect(runsText([{ text: 'a ' }, { field: 2 }])).toBe('a [2]')
  })
})

describe('bookmarkName', () => {
  it('matches the FP_ bookmarks in real office actions', () => {
    expect(bookmarkName('7.03.aia')).toBe('FP_07_03_AIA')
    expect(bookmarkName('6.52')).toBe('FP_06_52')
    expect(bookmarkName('7.30.01')).toBe('FP_07_30_01')
    expect(bookmarkName('7.15.aia')).toBe('FP_07_15_AIA')
    expect(bookmarkName('18.07.03a')).toBe('FP_18_07_03A')
  })
})

describe('optionGroups', () => {
  const g = (clause: string) => optionGroups(clause, [...clause.matchAll(/\d+\.\d+(?:\.[\w]+)*/g)].map((m) => m[0]))
  it('reads choices, sets and groups from "must be preceded by …"', () => {
    expect(g(' form paragraph 7.03.aia.')).toEqual([[['7.03.aia']]])
    expect(g(' either form paragraph 7.20.aia or form paragraph 7.103.')).toEqual([[['7.20.aia'], ['7.103']]])
    expect(g(' either by form paragraphs 7.07.aia and 7.08.aia or by form paragraph 7.103.')).toEqual([
      [['7.07.aia', '7.08.aia'], ['7.103']],
    ])
    expect(g(' form paragraph 14.24 or 14.25 AND form paragraph 14.26.')).toEqual([[['14.24'], ['14.25']], [['14.26']]])
    expect(g(' form paragraphs 14.16.02, 14.16.03 or 14.16.04.fti.')).toEqual([[['14.16.02'], ['14.16.03'], ['14.16.04.fti']]])
    expect(g(' form paragraphs 13.02 and 13.02.01.')).toEqual([[['13.02', '13.02.01']]])
    // "or" binds tighter than "and" between single form paragraphs.
    expect(g(' 7.30.03.h, 7.30.03, and 7.30.05, and then 7.30.02 or 7.103 and 7.34.01.')).toEqual([
      [['7.30.03.h', '7.30.03', '7.30.05']],
      [['7.30.02'], ['7.103']],
      [['7.34.01']],
    ])
  })
})
