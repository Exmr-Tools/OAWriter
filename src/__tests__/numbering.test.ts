import {
  OA_LEVELS,
  bodyRuns,
  isOaLayout,
  type ListLevel,
} from '@/editor/numbering'

const WORD_DEFAULT: ListLevel[] = [{ format: 'decimal', text: '%1.', start: 1, alignedAt: 18, indentAt: 36, tabAt: null }]

describe('OA list layout', () => {
  it('is number at 0, text at the 0.5" tab, wrapped lines at 0; a. and i. 0.5" further each', () => {
    expect(OA_LEVELS[0]).toMatchObject({ format: 'decimal', text: '%1.', alignedAt: 0, indentAt: 0, tabAt: 36, follow: 'tab' })
    expect(OA_LEVELS[1]).toMatchObject({ format: 'lowerLetter', text: '%2.', alignedAt: 36, indentAt: 36, tabAt: 72 })
    expect(OA_LEVELS[2]).toMatchObject({ format: 'lowerRoman', text: '%3.', alignedAt: 72, indentAt: 72, tabAt: 108 })
    expect(OA_LEVELS).toHaveLength(9)
  })

  it('recognizes the OA layout, not Word\'s default hanging list', () => {
    expect(isOaLayout(OA_LEVELS)).toBe(true)
    expect(isOaLayout(WORD_DEFAULT)).toBe(false)
    expect(isOaLayout(undefined)).toBe(false)
  })
})

describe('bodyRuns', () => {
  it('finds the runs of body paragraphs', () => {
    expect(bodyRuns(['heading', 'para', 'quote', 'para', 'para', 'center', 'subpara'])).toEqual([[1, 2], [3, 5]])
    expect(bodyRuns([])).toEqual([])
  })
})
