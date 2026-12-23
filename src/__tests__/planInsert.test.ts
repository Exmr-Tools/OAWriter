import { endOffset, lastOfFp, listAnchor, listFor, planInsert, startOffset, type InsertPlace } from '@/editor/docEditor'

const doc = (...texts: string[]) => texts.map((text) => ({ text }))
const table = { type: 'table' }

/** A caret in paragraph `n`, or the text selected from paragraph `n` to `to`. */
const caret = (n: number, before: boolean, after: boolean): InsertPlace => ({ from: n, to: n, before, after, overwrite: false })
const over = (from: number, to: number, before: boolean, after: boolean): InsertPlace => ({ from, to, before, after, overwrite: true })
const none = { split: false, newLineAfter: null, replaceLine: false }

describe('planInsert at the caret', () => {
  it('on an empty line: in front of it, and that line stays below', () => {
    expect(planInsert(doc('DETAILED ACTION', 'Notice', '7.03.aia', ''), caret(3, false, false), 3)).toEqual({ ...none, at: 3, below: 6, belowEmpty: true })
    expect(planInsert(doc('One', '', 'Two'), caret(1, false, false), 1)).toEqual({ ...none, at: 1, below: 2, belowEmpty: true })
  })

  it('at the start of a line with text: in front of it, no empty line', () => {
    expect(planInsert(doc('One', 'Two'), caret(1, false, true), 5)).toEqual({ ...none, at: 1, below: 6, belowEmpty: false })
  })

  it('in the middle of a line: splits it, no empty line', () => {
    expect(planInsert(doc('One', 'Two'), caret(0, true, true), 2)).toEqual({ ...none, split: true, at: 1, below: 3, belowEmpty: false })
    expect(planInsert(doc('One'), caret(0, true, true), 1)).toEqual({ ...none, split: true, at: 1, below: 2, belowEmpty: false })
  })

  it('at the end of a line: below it, no empty line added, one already there used', () => {
    expect(planInsert(doc('One', 'Two'), caret(0, true, false), 1)).toEqual({ ...none, at: 1, below: 2, belowEmpty: false })
    expect(planInsert(doc('One', '', 'Two'), caret(0, true, false), 2)).toEqual({ ...none, at: 1, below: 3, belowEmpty: true })
  })

  it('at the bottom of the document, or in front of a table: an empty line added', () => {
    expect(planInsert(doc('One', 'Two'), caret(1, true, false), 2)).toEqual({ ...none, newLineAfter: 1, at: 2, below: 4, belowEmpty: true })
    expect(planInsert([...doc('One'), table], caret(0, true, false), 1)).toEqual({ ...none, newLineAfter: 0, at: 1, below: 2, belowEmpty: true })
  })
})

describe('planInsert over selected text', () => {
  it('part of a line: where the text was', () => {
    expect(planInsert(doc('One two three', 'Next'), over(0, 0, true, true), 1)).toEqual({ ...none, split: true, at: 1, below: 2, belowEmpty: false })
    expect(planInsert(doc('One two', 'Next'), over(0, 0, false, true), 1)).toEqual({ ...none, at: 0, below: 1, belowEmpty: false })
    expect(planInsert(doc('One two', 'Next'), over(0, 0, true, false), 1)).toEqual({ ...none, at: 1, below: 2, belowEmpty: false })
  })

  it('a whole line: takes its place, with no empty line left, unless nothing follows', () => {
    expect(planInsert(doc('One', 'Next'), over(0, 0, false, false), 1)).toEqual({ ...none, replaceLine: true, at: 0, below: 1, belowEmpty: false })
    expect(planInsert(doc('One'), over(0, 0, false, false), 1)).toEqual({ ...none, at: 0, below: 1, belowEmpty: true })
  })

  it('several lines: what follows is after the last one selected', () => {
    expect(planInsert(doc('One', 'Two', 'Next'), over(0, 1, false, false), 1)).toEqual({ ...none, replaceLine: true, at: 0, below: 1, belowEmpty: false })
    expect(planInsert(doc('One', 'Two'), over(0, 1, true, false), 1)).toEqual({ ...none, newLineAfter: 0, at: 1, below: 2, belowEmpty: true })
  })
})

describe('startOffset', () => {
  const fp = { text: 'Claim [ 1 ] is …', objects: [{ type: 'bookmarkStart', name: 'FP_07_21_AIA' }, { type: 'field' }, { type: 'bookmarkEnd', name: 'FP_07_21_AIA' }] }

  it('0 is the start; past a leading bookmark mark, the text has to be read', () => {
    expect(startOffset(fp, 0)).toBe(true)
    expect(startOffset(fp, 3)).toBe('maybe')
  })

  it('further in, or past anything but bookmark marks, is not', () => {
    expect(startOffset(fp, 1)).toBe(false)
    expect(startOffset(fp, 6)).toBe(false) // the second object is a fill-in
    expect(startOffset({ text: 'Plain' }, 3)).toBe(false)
    expect(startOffset(undefined, 3)).toBe(false)
  })
})

describe('endOffset', () => {
  const fp = { text: 'Claim [ 1 ]', len: 15, objects: [{ type: 'bookmarkStart', name: 'FP_1' }, { type: 'field' }, { type: 'bookmarkEnd', name: 'FP_1' }] }

  it('the length is the end; before a trailing bookmark mark, the text has to be read', () => {
    expect(endOffset(fp, 15)).toBe(true)
    expect(endOffset(fp, 12)).toBe('maybe')
    expect(endOffset({ text: 'One' }, 3)).toBe('maybe') // length not known
  })

  it('further back, or before anything but bookmark marks, is not', () => {
    expect(endOffset(fp, 13)).toBe(false)
    expect(endOffset(fp, 9)).toBe(false) // a fill-in after it
    expect(endOffset({ text: 'Plain', len: 5 }, 2)).toBe(false)
  })
})

describe('listFor', () => {
  const list = { num: 1, level: 0 }

  it('pushing down text of a numbered line: its own list, even with nothing numbered above', () => {
    expect(listFor([{ text: 'Plain' }, { text: 'One', list }], caret(1, false, true), 1)).toBe(1)
    expect(listFor([{ text: 'One two', list }], caret(0, true, true), 1)).toBe(0)
  })

  it('in front of an unnumbered line, on an empty one, or below the caret’s line: as listAnchor', () => {
    expect(listFor([{ text: 'One', list }, { text: 'Heading' }], caret(1, false, true), 1)).toBeNull()
    expect(listFor([{ text: 'One', list }, { text: '', list }], caret(1, false, false), 1)).toBeNull()
    expect(listFor([{ text: 'One', list }, { text: 'Two', list }], caret(0, true, false), 1)).toBeNull()
  })
})

describe('lastOfFp', () => {
  const start = (name: string) => ({ type: 'bookmarkStart', name })
  const end = (name: string) => ({ type: 'bookmarkEnd', name })
  // 7.48.aia: its fill-ins in the first paragraph, plain text in the second.
  const fp748 = [
    { text: 'Before' },
    { text: 'Claim [ 1 ] rejected …', objects: [start('FP_07_48_AIA')] },
    { text: 'Failure to present …', objects: [end('FP_07_48_AIA')] },
    { text: 'After' },
  ]

  it('from any of a form paragraph’s paragraphs: its last', () => {
    expect(lastOfFp(fp748, 1)).toBe(2)
    expect(lastOfFp(fp748, 2)).toBe(2)
  })

  it('outside one, or with no end to its bookmark: the paragraph itself', () => {
    expect(lastOfFp(fp748, 0)).toBe(0)
    expect(lastOfFp(fp748, 3)).toBe(3)
    expect(lastOfFp([fp748[1], { text: 'no end' }], 0)).toBe(0)
  })

  it('a bookmark stretched by typing: not past another form paragraph or heading, nor onto an empty line', () => {
    for (const name of ['FP_07_03_AIA', 'HEADING_103_REJECTIONS_']) {
      const stretched = [
        { text: 'Claim 1 …', objects: [start('FP_07_21_AIA')] },
        { text: 'My reasons' },
        { text: 'Next one', objects: [start(name), end(name)] },
        { text: 'More', objects: [end('FP_07_21_AIA')] },
      ]
      expect(lastOfFp(stretched, 0)).toBe(1)
      expect(lastOfFp(stretched, 3)).toBe(3)
    }
    expect(lastOfFp([{ text: 'Claim 1 …', objects: [start('FP_07_21_AIA')] }, { text: '', objects: [end('FP_07_21_AIA')] }], 0)).toBe(0)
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
