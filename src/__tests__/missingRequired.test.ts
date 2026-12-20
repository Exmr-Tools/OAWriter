// The Outline's check for required form paragraphs that go elsewhere (src/editor/missingRequired.ts).
import data from '@/data/form-paragraphs.json'
import { bookmarkName, type FormParagraphData } from '@/types/formParagraph'
import { missingNeighbourNotice, missingNeighbours, missingRequired, missingRequiredNotice } from '@/editor/missingRequired'
import { bookmarkIndex, fpsInDocument } from '@/editor/fpBookmarks'
import { withHeadingFps } from '@/editor/headingFps'

const d = data as unknown as FormParagraphData
const byId = new Map(d.paragraphs.map((p) => [p.id, p]))
const index = bookmarkIndex(byId.keys())

/** A document of form paragraphs (ids) and headings ("# Title"), one block each. */
function check(...doc: string[]) {
  const texts = doc.map((x) => (x.startsWith('# ') ? x.slice(2) : `text of ${x}`))
  const bookmarks = doc.map((x) => (x.startsWith('# ') ? [] : [bookmarkName(x)]))
  const found = withHeadingFps(fpsInDocument(bookmarks, texts, index), doc.map((x, i) => ({ text: texts[i], heading: x.startsWith('# ') })))
  return missingRequired(found, byId)
}

describe('missing required paragraphs that go elsewhere', () => {
  it('07-21-aia without 07-03-aia: one notice; with it, none', () => {
    const m = check('# 103 rejections', '7.20.aia', '7.21.aia')
    expect(m.map((x) => x.id)).toEqual(['7.03.aia'])
    expect(m[0].neededBy).toEqual([
      { id: '7.20.aia', at: 1 },
      { id: '7.21.aia', at: 2 },
    ])
    expect(missingRequiredNotice(m[0])).toBe('07-03-aia (AIA status) is missing. 07-20-aia and 07-21-aia need it.')
    expect(check('7.03.aia', '# 103 rejections', '7.20.aia', '7.21.aia')).toEqual([])
  })

  it('names each paragraph that needs it once, in document order', () => {
    const m = check('7.21.aia', '7.22.aia', '7.21.aia', '7.20.aia')
    expect(m[0].neededBy.map((n) => n.id)).toEqual(['7.21.aia', '7.22.aia', '7.20.aia'])
    expect(missingRequiredNotice({ ...m[0], neededBy: m[0].neededBy.slice(0, 1) })).toBe('07-03-aia (AIA status) is missing. 07-21-aia needs it.')
  })

  it('07-34-23: a Claim Interpretation heading counts as 07-30-03-h; the rest are listed', () => {
    const m = check('7.03.aia', '# Claim Interpretation', '# Claim Rejections - 35 USC § 112', '7.30.02', '7.34.01', '7.34.23')
    expect(m.map((x) => x.id).sort()).toEqual(['7.30.03', '7.30.05'])
    expect(m.every((x) => x.where === 'Claim Interpretation' && x.neededBy[0].id === '7.34.23')).toBe(true)
    // Without the heading, 07-30-03-h is missing too.
    expect(check('7.03.aia', '7.34.23').map((x) => x.id)).toContain('7.30.03.h')
  })

  it('a paragraph whose text was deleted (its bookmark left on an empty line) doesn’t count', () => {
    const found = fpsInDocument([['FP_07_03_AIA'], ['FP_07_21_AIA']], ['', 'Claim 1 is rejected'], index)
    expect(missingRequired(found, byId).map((x) => x.id)).toEqual(['7.03.aia'])
  })

  it('raises nothing for paragraphs that need only neighbours, or for elsewhere ones another paragraph needs', () => {
    expect(check('7.03.aia', '7.15.aia')).toEqual([])
    // 7.30.03 needs 7.30.03.h, but only 7.34.23's need goes elsewhere.
    expect(check('7.03.aia', '7.30.03')).toEqual([])
  })
})

describe('missing required neighbours', () => {
  const neighbours = (...doc: string[]) => {
    const texts = doc.map((x) => (x.startsWith('# ') ? x.slice(2) : `text of ${x}`))
    const bookmarks = doc.map((x) => (x.startsWith('# ') ? [] : [bookmarkName(x)]))
    return missingNeighbours(fpsInDocument(bookmarks, texts, index), byId)
  }
  it('07-21-aia with neither 07-20-aia nor 07-103: "needs 07-20-aia or 07-103 before it"', () => {
    const m = neighbours('7.03.aia', '# 103 rejections', '7.21.aia')
    expect(m.map(missingNeighbourNotice)).toEqual(['07-21-aia needs 07-20-aia or 07-103 before it.'])
    expect(m[0].at).toBe(2)
    expect(neighbours('7.03.aia', '7.103', '7.21.aia')).toEqual([])
    expect(neighbours('7.03.aia', '7.20.aia', '7.21.aia')).toEqual([])
  })
  it('07-15-aia: 07-07-aia with either 07-08-aia or 07-12-aia meets it; 07-03-aia is left to the elsewhere check', () => {
    expect(neighbours('7.07.aia', '7.12.aia', '7.15.aia')).toEqual([])
    expect(neighbours('7.07.aia', '7.08.aia', '7.15.aia')).toEqual([])
    expect(neighbours('7.07.aia', '7.15.aia').map((x) => x.by)).toContain('7.15.aia')
  })
  it('skips conditional and "use form paragraph X" (with) requirements', () => {
    // 7.05.05's "if the claims are allowable, use 7.05.06" isn't a requirement.
    expect(neighbours('7.05.05').map((x) => x.by)).not.toContain('7.05.05')
    // 7.21.aia's 7.06 only applies to pre-AIA priority claims.
    expect(neighbours('7.03.aia', '7.20.aia', '7.21.aia')).toEqual([])
  })
})
