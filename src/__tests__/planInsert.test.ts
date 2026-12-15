import { listAnchor, planInsert } from '@/editor/docEditor'

const doc = (...texts: string[]) => texts.map((text) => ({ text }))
const table = { type: 'table' }

describe('planInsert', () => {
  it('on an empty line takes its place: no empty (numbered) line is left below', () => {
    // A new AIA document: the caret on the empty line under 7.03.aia.
    const blocks = doc('DETAILED ACTION', 'Notice', '7.03.aia', '')
    expect(planInsert(blocks, 3, 3)).toEqual({ newLineAfter: null, at: 3, replaceBlank: true, caret: 5 })
  })

  it('on a line with text: in front of the next paragraph', () => {
    expect(planInsert(doc('One', 'Two'), 0, 1)).toEqual({ newLineAfter: null, at: 1, replaceBlank: false, caret: 1 })
  })

  it('on a line with text and an empty line after it: takes that line', () => {
    expect(planInsert(doc('One', '', 'Two'), 0, 2)).toEqual({ newLineAfter: null, at: 1, replaceBlank: true, caret: 2 })
  })

  it('at the end: a line added and taken', () => {
    expect(planInsert(doc('One', 'Two'), 1, 2)).toEqual({ newLineAfter: 1, at: 2, replaceBlank: true, caret: 3 })
  })

  it('in front of a table: a line added for it', () => {
    expect(planInsert([...doc('One'), table], 0, 1)).toEqual({ newLineAfter: 0, at: 1, replaceBlank: true, caret: 1 })
  })
})

describe('listAnchor', () => {
  const list = { num: 1, level: 0 }
  const start = (name: string) => ({ type: 'bookmarkStart', name })
  const end = (name: string) => ({ type: 'bookmarkEnd', name })

  // 7.03.aia (numbered), then 7.23.aia: its first paragraph numbered, its own "1."–"4." items not.
  const doc723 = [
    { text: 'The present application …', list, objects: [start('FP_07_03_AIA'), end('FP_07_03_AIA')] },
    { text: 'The factual inquiries …', list, objects: [start('FP_07_23_AIA')] },
    { text: '1. Determining …' },
    { text: '2. Ascertaining …' },
    { text: '4. Considering …', objects: [end('FP_07_23_AIA')] },
  ]

  it('under a form paragraph’s own unnumbered items: that form paragraph’s numbered paragraph', () => {
    expect(listAnchor(doc723, 5)).toBe(1) // at the end
    expect(listAnchor([...doc723, { text: '' }], 5)).toBe(1) // on the empty line after it
  })

  it('past empty lines above', () => {
    expect(listAnchor([...doc723, { text: '' }, { text: '' }], 6)).toBe(1)
  })

  it('under a statute quote in a one-paragraph-numbered form paragraph', () => {
    const doc = [
      { text: 'The following is a quotation …', list, objects: [start('FP_07_20_AIA')] },
      { text: 'A patent for a claimed invention …', objects: [end('FP_07_20_AIA')] },
    ]
    expect(listAnchor(doc, 2)).toBe(0)
  })

  it('null (WordCraft decides) under a numbered paragraph, plain text, or a form paragraph not in a list', () => {
    expect(listAnchor(doc723, 2)).toBeNull() // the paragraph above is numbered
    expect(listAnchor([{ text: 'One', list }, { text: 'Plain' }], 2)).toBeNull() // not a form paragraph
    const unnumbered = [{ text: 'Body', objects: [start('FP_7_1')] }, { text: '(A) item', objects: [end('FP_7_1')] }]
    expect(listAnchor(unnumbered, 2)).toBeNull()
    // Text after a form paragraph (outside its bookmark) isn't part of it.
    expect(listAnchor([...doc723, { text: 'My own text' }], 6)).toBeNull()
    expect(listAnchor([], 0)).toBeNull()
    expect(listAnchor([{ type: 'table' }], 1)).toBeNull()
  })
})
