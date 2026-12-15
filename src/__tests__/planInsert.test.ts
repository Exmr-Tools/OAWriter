import { planInsert } from '@/editor/docEditor'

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
