// @vitest-environment node
import { unzipSync, strFromU8 } from 'fflate'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  blockParaProps,
  blockPPr,
  fillinInstr,
  fragmentBody,
  fragmentDocx,
  headingBookmarkName,
  startsWithItemLabel,
  uniqueBookmark,
  xmlEscape,
} from '@/editor/fpDocx'
import type { FormParagraph, FormParagraphData } from '@/types/formParagraph'

const data = JSON.parse(readFileSync(resolve(__dirname, '../data/form-paragraphs.json'), 'utf8')) as FormParagraphData
const fp = (id: string): FormParagraph => {
  const p = data.paragraphs.find((x) => x.id === id)
  if (!p) throw new Error(`no ${id}`)
  return p
}
const template = new Uint8Array(readFileSync(resolve(__dirname, '../../public/templates/oa-template.docx')))
const plain = (xml: string) => xml.replace(/<w:instrText[^>]*>[^<]*<\/w:instrText>/g, '').replace(/<[^>]+>/g, '')

describe('bookmark names', () => {
  it('names headings as OACS does', () => {
    expect(headingBookmarkName('Claim Rejections - 35 USC § 102')).toBe('HEADING_CLAIM_REJECTIONS_35_USC_102_')
    expect(headingBookmarkName('Notice of Pre-AIA or AIA Status')).toBe('HEADING_NOTICE_OF_PRE_AIA_OR_AIA_STATUS_')
    expect(headingBookmarkName('Election/Restrictions')).toBe('HEADING_ELECTION_RESTRICTIONS_')
    // Word's 40-character limit (as in the reference office actions).
    expect(headingBookmarkName('Information Disclosure Statement')).toBe('HEADING_INFORMATION_DISCLOSURE_STATEMENT')
  })

  it('adds _2, _3 … to a taken name, within 40 characters', () => {
    expect(uniqueBookmark('FP_07_03_AIA', new Set())).toBe('FP_07_03_AIA')
    expect(uniqueBookmark('FP_07_03_AIA', new Set(['FP_07_03_AIA']))).toBe('FP_07_03_AIA_2')
    expect(uniqueBookmark('FP_07_03_AIA', new Set(['FP_07_03_AIA', 'FP_07_03_AIA_2']))).toBe('FP_07_03_AIA_3')
    const long = 'HEADING_INFORMATION_DISCLOSURE_STATEMENT'
    const next = uniqueBookmark(long, new Set([long]))
    expect(next).toHaveLength(40)
    expect(next.endsWith('_2')).toBe(true)
  })
})

describe('fragmentBody', () => {
  it('writes 7.15.aia with an FP bookmark and four bold FILLIN fields with note prompts', () => {
    const body = fragmentBody([{ kind: 'fp', paragraph: fp('7.15.aia') }])
    expect(body.bookmarks).toEqual(['FP_07_15_AIA'])
    expect(body.hasFields).toBe(true)
    expect(body.paragraphs).toHaveLength(1)
    const p = body.paragraphs[0]
    expect(p).toContain('<w:spacing w:line="480" w:lineRule="auto"/><w:ind w:firstLine="720"/>')
    expect(p.indexOf('<w:bookmarkStart w:id="1" w:name="FP_07_15_AIA"/>')).toBeLessThan(p.indexOf('Claim(s)'))
    expect(p.endsWith('<w:bookmarkEnd w:id="1"/></w:p>')).toBe(true)
    expect(p.match(/FILLIN/g)).toHaveLength(4)
    expect(p).toContain(xmlEscape(fillinInstr('Insert the claim numbers which are under rejection.', 1)))
    expect(p).toContain('<w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">[ 1 ]</w:t></w:r>')
    expect(plain(p)).toBe('Claim(s) [ 1 ] is/are rejected under 35 U.S.C. 102 [ 2 ] as being [ 3 ] by [ 4 ].')
  })

  it('indents and single-spaces statute quotes', () => {
    const body = fragmentBody([{ kind: 'fp', paragraph: fp('12.256') }])
    const quote = body.paragraphs.find((p) => p.includes('<w:ind w:left="720" w:right="720"/>'))
    expect(quote).toBeDefined()
    expect(quote).toContain('<w:spacing w:after="240" w:line="240" w:lineRule="auto"/>') // 12 pt after each quote paragraph
    // The bookmark spans the form paragraph: start in the first paragraph, end in the last.
    expect(body.paragraphs[0]).toContain('w:name="FP_12_256"')
    expect(body.paragraphs.at(-1)).toContain('<w:bookmarkEnd w:id="1"/>')
  })

  it('reports the kind of each paragraph, for numbering in a list', () => {
    const body = fragmentBody([{ kind: 'heading', label: 'Claim Rejections - 35 USC § 102' }, { kind: 'fp', paragraph: fp('7.30.01') }])
    expect(body.kinds).toEqual(['heading', 'para', 'quote', 'para', 'quote'])
    expect(body.kinds).toHaveLength(body.paragraphs.length)
  })

  it('treats paragraphs with their own (A) / (a) / (1) label as sub-items, not numbered', () => {
    const body = fragmentBody([{ kind: 'fp', paragraph: fp('7.30.05') }])
    expect(body.kinds).toEqual(['para', 'para', 'subpara', 'subpara', 'subpara', 'para', 'para', 'para'])
    expect(startsWithItemLabel([{ text: '(a) the claim' }])).toBe(true)
    expect(startsWithItemLabel([{ text: '(12) item' }])).toBe(true)
    expect(startsWithItemLabel([{ text: '(iv) item' }])).toBe(true)
    expect(startsWithItemLabel([{ text: 'See (A) above' }])).toBe(false)
    // Typed labels: 7.23.aia's "1. Determining…", 7.82.03's "1) Patent Center…", 24.17.26's "a. the name…".
    for (const text of ['1. Determining', '12) item', 'a. the name', 'b) item', 'iv. item', '1.\titem'])
      expect(startsWithItemLabel([{ text }])).toBe(true)
    for (const text of ['e.g. a claim', 'i.e. the claim', '1.5 mm', 'See 1. above', '2023. Then', 'A. Heading'])
      expect(startsWithItemLabel([{ text }])).toBe(false)
    expect(startsWithItemLabel([{ field: 1 }, { text: '(A)' }])).toBe(false)
  })

  it('keeps italic, underline and superscript', () => {
    const iu = fragmentBody([{ kind: 'fp', paragraph: fp('8.30') }]).paragraphs.join('')
    expect(iu).toContain('<w:i/><w:iCs/>')
    expect(iu).toContain('<w:u w:val="single"/>')
    const sup = fragmentBody([{ kind: 'fp', paragraph: fp('6.20') }]).paragraphs.join('')
    expect(sup).toContain('<w:vertAlign w:val="superscript"/>')
  })

  it('escapes XML and turns straight quotes in prompts into curly ones', () => {
    expect(xmlEscape('a & b < c > "d"')).toBe('a &amp; b &lt; c &gt; &quot;d&quot;')
    expect(fillinInstr('Insert "x" here', 1)).toBe(' FILLIN "Insert “x” here" \\d "[ 1 ]" ')
    expect(fillinInstr('a\\b', 2)).toBe(' FILLIN "a\\\\b" \\d "[ 2 ]" ')
    const body = fragmentBody([{ kind: 'fp', paragraph: fp('2.07') }]).paragraphs.join('')
    // No raw quote ends the prompt early inside the field code.
    const codes = [...body.matchAll(/<w:instrText[^>]*>([^<]*)</g)].map((m) => m[1].replace(/&quot;/g, '"'))
    expect(codes).toHaveLength(2)
    for (const code of codes) expect(code.match(/"/g)).toHaveLength(4)
  })

  it('adds a sub-item indent to body paragraphs', () => {
    const blocks = fp('5.02').blocks.filter((b) => b.indentPt)
    expect(blocks.length).toBeGreaterThan(0)
    expect(blockPPr(blocks[0])).toContain(`w:left="${Math.round(blocks[0].indentPt! * 20)}"`)
  })

  it('writes headings centered, bold italic, kept with the next line, in a HEADING_ bookmark', () => {
    const body = fragmentBody([
      { kind: 'heading', label: 'Claim Rejections - 35 USC § 102' },
      { kind: 'fp', paragraph: fp('7.15.aia') },
    ])
    expect(body.bookmarks).toEqual(['HEADING_CLAIM_REJECTIONS_35_USC_102_', 'FP_07_15_AIA'])
    expect(body.first).toEqual({ kind: 'heading' })
    const h = body.paragraphs[0]
    expect(h).toContain('<w:keepNext/><w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/>')
    expect(h).toContain('<w:b/><w:bCs/><w:i/><w:iCs/>')
    expect(plain(h)).toBe('Claim Rejections - 35 USC § 102')
  })

  it('makes bookmark names unique against the document and within one insert', () => {
    const body = fragmentBody(
      [
        { kind: 'fp', paragraph: fp('7.03.aia') },
        { kind: 'fp', paragraph: fp('7.03.aia') },
      ],
      ['FP_07_03_AIA'],
    )
    expect(body.bookmarks).toEqual(['FP_07_03_AIA_2', 'FP_07_03_AIA_3'])
  })
})

describe('blockParaProps', () => {
  it('mirrors blockPPr for re-applying the first paragraph', () => {
    expect(blockParaProps('para')).toMatchObject({ indentFirst: 36, lineSpacing: { rule: 'multiple', value: 2 }, numbering: { num: 0 } })
    expect(blockParaProps('quote')).toMatchObject({ indentLeft: 36, indentRight: 36, spaceAfter: 12, lineSpacing: { value: 1 } })
    expect(blockParaProps('para')).toMatchObject({ spaceAfter: 0 })
    expect(blockParaProps('heading')).toMatchObject({ align: 'center', keepNext: true })
  })
})

describe('fragmentDocx', () => {
  it("replaces the template's body, keeping its section properties and a final empty paragraph", () => {
    const body = fragmentBody([{ kind: 'fp', paragraph: fp('7.15.aia') }])
    const files = unzipSync(fragmentDocx(template, body))
    const doc = strFromU8(files['word/document.xml'])
    expect(doc).toContain('w:name="FP_07_15_AIA"')
    expect(doc).not.toContain('next_fp_insert_point')
    expect(doc).toMatch(/<\/w:p><w:p\/><w:sectPr[\s\S]*<\/w:sectPr><\/w:body><\/w:document>$/)
    // The rest of the package is the template's (styles, numbering, headers).
    expect(strFromU8(files['word/styles.xml'])).toBe(strFromU8(unzipSync(template)['word/styles.xml']))
  })
})
