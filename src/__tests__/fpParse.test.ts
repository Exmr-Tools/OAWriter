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

// Form paragraphs named after "followed by / with" come after this one.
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

const AFTER = `
  <a name="fp6.43"></a>
  <h1 class="page-title">6.43  Must follow</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. Form paragraph <b><a href="#fp6.40">6.40</a></b> or <b><a href="#fp6.41">6.41</a></b> must follow.</li>
  </ul>`

const RANGE = `
  <a name="fp7.106"></a>
  <h1 class="page-title">7.106  Requirement for information</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. This form paragraph must be preceded by form paragraph <b><a href="#fp7.105">7.105</a></b>, and should be followed by form paragraphs <b><a href="#fp7.122">7.122</a></b> – <b><a href="#fp7.126">7.126</a></b> as appropriate.</li>
  </ul>`
const stub = (id: string) => `<a name="fp${id}"></a><h1 class="page-title">${id}  Stub</h1><p>Text.</p>`

const NOT_REQUIRED = `
  <a name="fp7.30.05"></a>
  <h1 class="page-title">7.30.05  Claim interpretation</h1>
  <p>Text.</p>
  <h3>Examiner Note:</h3>  <ul style="list-style-type: none;">
  <li class="nobull">1. Follow this form paragraph with form paragraph <b><a href="#fp7.30.06">7.30.06</a></b> when, despite the absence of the word "means," a claim limitation is interpreted under 35 U.S.C. 112(f).</li>
  <li class="nobull">2. If the claim is indefinite, use form paragraph <b><a href="#fp7.34.01">7.34.01</a></b> instead.</li>
  <li class="nobull">3. This form paragraph does not need to be followed by form paragraph <b><a href="#fp8.21">8.21</a></b>.</li>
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

  it('reads requirements from linked form paragraphs, marking either/or choices', () => {
    expect(get('7.15.aia').requirements).toEqual([
      expect.objectContaining({ position: 'before', strength: 'must', pick: 'all', ids: ['7.03.aia'] }),
      expect.objectContaining({ position: 'before', pick: 'one', options: [['7.07.aia', '7.08.aia'], ['7.103']] }),
    ])
    expect(get('7.15.aia').requirements[0].note).toBe('1. This form paragraph must be preceded by form paragraph 7.03.aia.')
  })

  it('reads form paragraphs that come after ("followed by / with", "X must follow")', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(FOLLOWED, FOLLOWED_2, FOLLOWS, AFTER))
    const reqs = (id: string) => ps.find((p) => p.id === id)!.requirements.map((r) => ({ position: r.position, pick: r.pick, options: r.options }))
    expect(reqs('7.30.03')).toEqual([
      { position: 'before', pick: 'all', options: [['7.30.03.h']] },
      { position: 'after', pick: 'all', options: [['7.30.05']] },
    ])
    expect(reqs('14.26')).toEqual([
      { position: 'before', pick: 'one', options: [['14.24'], ['14.25']] },
      // A range: the ends, and whatever lies between them on the page (nothing here).
      { position: 'after', pick: 'oneOrMore', options: [['14.26.01'], ['14.27.03']] },
    ])
    // "This form paragraph must follow 7.81": 7.81 comes before.
    expect(reqs('7.82')).toEqual([{ position: 'before', pick: 'all', options: [['7.81']] }])
    // "Form paragraph 6.40 or 6.41 must follow.": they come after.
    expect(reqs('6.43')).toEqual([{ position: 'after', pick: 'one', options: [['6.40'], ['6.41']] }])
  })

  it('expands ranges to the form paragraphs on the page, and reads strength and "one or more"', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(RANGE, ...['7.122', '7.123', '7.124', '7.124.01', '7.125', '7.126', '7.126.AE'].map(stub)))
    expect(ps.find((p) => p.id === '7.106')!.requirements).toEqual([
      expect.objectContaining({ position: 'before', strength: 'must', pick: 'all', options: [['7.105']] }),
      expect.objectContaining({
        position: 'after',
        strength: 'should',
        pick: 'oneOrMore',
        options: [['7.122'], ['7.123'], ['7.124'], ['7.124.01'], ['7.125'], ['7.126']],
      }),
    ])
  })

  it('skips "instead" and "does not need", and keeps a trailing condition', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(NOT_REQUIRED))
    expect(ps[0].requirements).toEqual([
      expect.objectContaining({ position: 'after', strength: 'must', options: [['7.30.06']], when: 'when, despite the absence of the word "means," a claim limitation is interpreted under 35 U.S.C. 112(f)' }),
    ])
  })

  it('keeps a note\'s condition ("For applications claiming priority …")', () => {
    const { paragraphs: ps } = parseFormParagraphPage(page(CONDITIONAL))
    expect(ps[0].requirements).toEqual([
      expect.objectContaining({ options: [['7.03.aia']], pick: 'all' }),
      expect.objectContaining({ options: [['7.20.aia'], ['7.103']], pick: 'one' }),
      expect.objectContaining({
        options: [['7.06']],
        when: 'For applications claiming priority to, or the benefit of, an application filed before March 16, 2013',
      }),
    ])
    expect(ps[0].requirements[0].when).toBeUndefined()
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
  const opts = (clause: string) => g(clause).map((x) => x.options)
  it('reads choices, sets and groups', () => {
    expect(g(' form paragraph 7.03.aia.')).toEqual([{ options: [['7.03.aia']], pick: 'all' }])
    expect(g(' either form paragraph 7.20.aia or form paragraph 7.103.')).toEqual([{ options: [['7.20.aia'], ['7.103']], pick: 'one' }])
    expect(opts(' either by form paragraphs 7.07.aia and 7.08.aia or by form paragraph 7.103.')).toEqual([[['7.07.aia', '7.08.aia'], ['7.103']]])
    expect(opts(' form paragraph 14.24 or 14.25 AND form paragraph 14.26.')).toEqual([[['14.24'], ['14.25']], [['14.26']]])
    expect(opts(' form paragraphs 14.16.02, 14.16.03 or 14.16.04.fti.')).toEqual([[['14.16.02'], ['14.16.03'], ['14.16.04.fti']]])
    expect(g(' form paragraphs 13.02 and 13.02.01.')).toEqual([{ options: [['13.02', '13.02.01']], pick: 'all' }])
    // "or" binds tighter than "and" between single form paragraphs.
    expect(opts(' 7.30.03.h, 7.30.03, and 7.30.05, and then 7.30.02 or 7.103 and 7.34.01.')).toEqual([
      [['7.30.03.h', '7.30.03', '7.30.05']],
      [['7.30.02'], ['7.103']],
      [['7.34.01']],
    ])
  })
  it('reads "one or more of", "and/or", "if appropriate" and "optionally"', () => {
    expect(g(' one or more of form paragraphs 7.82, 7.82.01 or 7.83.')).toEqual([{ options: [['7.82'], ['7.82.01'], ['7.83']], pick: 'oneOrMore' }])
    expect(g(' form paragraph 7.62.fti and/or 7.63.fti.')).toEqual([{ options: [['7.62.fti'], ['7.63.fti']], pick: 'oneOrMore' }])
    expect(g(' 7.34.01 and 7.30.06, if appropriate.')).toEqual([
      { options: [['7.34.01']], pick: 'all' },
      { options: [['7.30.06']], pick: 'all', optional: true },
    ])
    expect(g(' by one of form paragraphs 14.16.02 or 14.16.03, and then optionally by form paragraph 14.16.06.')).toEqual([
      { options: [['14.16.02'], ['14.16.03']], pick: 'one' },
      { options: [['14.16.06']], pick: 'all', optional: true },
    ])
  })
})
