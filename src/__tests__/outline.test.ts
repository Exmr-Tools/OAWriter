import { buildOutline, headingLabels, outlineParagraphs, type OutlineParagraph } from '@/editor/outline'
import { CATEGORIES } from '@/components/form-paragraphs/categories'
import { CATEGORIES_AIA } from '@/components/form-paragraphs/categories-aia'

const item = (index: number, _shown: number, level = 0): OutlineParagraph => ({ index, heading: false, list: { num: 1, level } })
const heading = (index: number): OutlineParagraph => ({ index, heading: true })

// DETAILED ACTION / Notice… / 1, 2 / Claim Rejections… / 3, a., 4 / empty line
const BLOCKS = [
  { text: 'DETAILED ACTION' },
  { text: 'Notice of Pre-AIA or AIA Status' },
  { text: 'The present application…' },
  { text: 'Second.' },
  { text: 'Claim Rejections - 35 USC § 103' },
  { text: 'Claims 1–5 are rejected…' },
  { text: 'A sub-item.' },
  { text: 'Claims 6 and 8 are rejected…' },
  { text: '' },
]
const PARAGRAPHS = [heading(0), heading(1), item(2, 1), item(3, 2), heading(4), item(5, 3), item(6, 1, 1), item(7, 4)]

describe('outlineParagraphs', () => {
  it('finds headings as Patent examiner numbering does, and numbered paragraphs', () => {
    const bookmark = (name: string) => [{ type: 'bookmarkStart', name }, { type: 'bookmarkEnd', name }]
    expect(
      outlineParagraphs([
        { style: 'Normal', props: { align: 'center' }, objects: bookmark('HEADING_DETAILED_ACTION_') },
        { style: 'Normal', objects: bookmark('HEADING_CLAIM_REJECTIONS_35_USC_103_') },
        { style: 'Heading 2' },
        { style: 'heading1' },
        { style: 'Normal', props: { align: 'center' } },
        { style: 'Normal', list: { num: 1, level: 0 }, objects: bookmark('FP_07_03_AIA') },
        { style: 'Normal' },
        { type: 'table' },
        { style: 'Heading 10' },
        { style: 'Normal', list: { num: 0, level: 0 } },
        { style: 'Normal', props: { align: 'both' } },
      ]),
    ).toEqual([
      { index: 0, heading: true },
      { index: 1, heading: true },
      { index: 2, heading: true },
      { index: 3, heading: true },
      { index: 4, heading: true },
      { index: 5, heading: false, list: { num: 1, level: 0 } },
    ])
  })
})

describe('buildOutline', () => {
  it('lists the headings', () => {
    expect(buildOutline(BLOCKS, PARAGRAPHS, null).map((x) => [x.index, x.title])).toEqual([
      [0, 'DETAILED ACTION'],
      [1, 'Notice of Pre-AIA or AIA Status'],
      [4, 'Claim Rejections - 35 USC § 103'],
    ])
  })

  it('marks the section the caret is in', () => {
    expect(buildOutline(BLOCKS, PARAGRAPHS, 6).map((x) => x.current)).toEqual([false, false, true])
    expect(buildOutline(BLOCKS, PARAGRAPHS, 1).map((x) => x.current)).toEqual([false, true, false])
    expect(buildOutline(BLOCKS, PARAGRAPHS, null).some((x) => x.current)).toBe(false)
  })

  it('gives text above the first heading a section of its own, but not empty lines', () => {
    const s = buildOutline([{ text: '' }, { text: 'One' }, { text: 'Heading' }], [item(1, 1), heading(2)], 1)
    expect(s.map((x) => [x.index, x.at, x.current])).toEqual([
      [-1, 1, true],
      [2, 2, false],
    ])
    expect(buildOutline([{ text: '' }, { text: 'Heading' }], [heading(1)], null).map((x) => x.index)).toEqual([1])
  })

  it('takes a known heading typed on a plain line, but not empty or numbered lines', () => {
    const labels = new Set(['claim rejections - 35 usc § 103'])
    const blocks = [{ text: '  Claim Rejections -  35 USC § 103 ' }, { text: '' }, { text: 'Claim Rejections - 35 USC § 103' }]
    const s = buildOutline(blocks, [heading(1), item(2, 1)], null, labels)
    expect(s.map((x) => [x.index, x.title])).toEqual([[0, 'Claim Rejections - 35 USC § 103']])
  })
})

describe('headingLabels', () => {
  it('has the panel’s insertable headings, lowercased', () => {
    const labels = headingLabels(CATEGORIES, CATEGORIES_AIA)
    expect(labels.has('detailed action')).toBe(true)
    expect(labels.has('notice of pre-aia or aia status')).toBe(true)
  })

  it('lists each rejection under its heading, with its claims and the one the caret is in', () => {
    const blocks = [
      { text: 'Claim Rejections - 35 USC § 103' },
      { text: 'Claims 1-3 are rejected under 35 U.S.C. 103 as being unpatentable over Smith in view of Jones.' },
      { text: 'Regarding claim 4, Smith teaches it.' },
      { text: 'Fig. 2 of Smith' },
      { text: 'Claim 9 is rejected under 35 U.S.C. 103 as being unpatentable over Ma.' },
      { text: 'Conclusion' },
    ]
    const s = buildOutline(blocks, [heading(0), heading(3), heading(5)], 2)
    // The centered caption is not a section, and doesn't end the rejection.
    expect(s.map((x) => x.title)).toEqual(['Claim Rejections - 35 USC § 103', 'Conclusion'])
    expect(s[0].rejections.map((r) => [r.statement, r.claims, r.unlisted, r.basis, r.over, r.current])).toEqual([
      [1, [1, 2, 3], [], '§ 103', 'Smith, Jones', true], // claim 4 is in the paragraph being typed: not counted yet
      [4, [9], [], '§ 103', 'Ma', false],
    ])
    expect(buildOutline(blocks, [heading(0), heading(3), heading(5)], 5)[0].rejections[0]).toMatchObject({ claims: [1, 2, 3, 4], unlisted: [4] })
    expect(s[1].rejections).toEqual([])
  })

  it('lists objections and allowable claims under their headings', () => {
    const blocks = [
      { text: 'Claim Objections' },
      { text: 'Claims 2 and 4 are objected to because of the following informalities: “teh”.' },
      { text: 'Allowable Subject Matter' },
      { text: 'Claim 5 is objected to as being dependent upon a rejected base claim, but would be allowable if rewritten in independent form.' },
    ]
    const s = buildOutline(blocks, [heading(0), heading(2)], 3)
    expect(s.map((x) => x.dispositions.map((d) => [d.at, d.kind, d.claims, d.current]))).toEqual([
      [[1, 'objected', [2, 4], false]],
      [[3, 'allowable', [5], true]],
    ])
  })

  it('marks discussion under a rejection heading that has no statement', () => {
    const s = buildOutline([{ text: 'Claim Rejections - 35 USC § 102' }, { text: 'Regarding claim 2, Kim teaches it.' }], [heading(0)], null)
    expect(s[0].unstated).toEqual([{ at: 1, claims: [2], basis: '§ 102' }])
  })
})
