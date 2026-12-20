// @vitest-environment node
// The pieces around "Insert with required paragraphs": the section heading it offers, reading the
// document (FP_ bookmarks, the cursor's section) and where each inserted item lands.
import data from '@/data/form-paragraphs.json'
import type { FormParagraphData } from '@/types/formParagraph'
import type { OutlineParagraph } from '@/editor/outline'
import { isSection, sectionHeadingFor } from '@/components/form-paragraphs/sectionHeading'
import { bookmarkIndex, fpIdOfBookmark, fpsInDocument } from '@/editor/fpBookmarks'
import { docStateOf } from '@/components/form-paragraphs/docState'
import { fragmentBody } from '@/editor/fpDocx'
import { fpForHeading } from '@/editor/headingFps'
import { planRequirements } from '@/components/form-paragraphs/requirementsPlan'

const { paragraphs } = data as unknown as FormParagraphData
const byId = new Map(paragraphs.map((p) => [p.id, p]))
const index = bookmarkIndex(byId.keys())

describe('section heading', () => {
  it('is the Categories tab’s heading for the paragraph’s section, not DETAILED ACTION', () => {
    expect(sectionHeadingFor('7.21.aia', 'aia')).toBe('103 rejections')
    expect(sectionHeadingFor('7.15.aia', 'aia')).toBe('102 rejections')
    expect(sectionHeadingFor('not.an.fp', 'aia')).toBeNull()
  })

  it('counts the template’s headings as the same section', () => {
    expect(isSection('Claim Rejections - 35 USC § 103', '103 rejections')).toBe(true)
    expect(isSection('103 rejections', '103 rejections')).toBe(true)
    expect(isSection('Claim Rejections - 35 USC § 112', '112 rejections (including 112, 2nd indefiniteness)')).toBe(true)
    expect(isSection('Claim Rejections - 35 USC § 102', '103 rejections')).toBe(false)
    expect(isSection(null, '103 rejections')).toBe(false)
  })
})

describe('FP_ bookmarks', () => {
  it('maps names to form paragraphs, Word’s _2 copies included', () => {
    expect(fpIdOfBookmark('FP_07_21_AIA', index)).toBe('7.21.aia')
    expect(fpIdOfBookmark('FP_07_03_AIA_2', index)).toBe('7.03.aia')
    expect(fpIdOfBookmark('FP_07_20_01_AIA', index)).toBe('7.20.01.aia')
    expect(fpIdOfBookmark('HEADING_DETAILED_ACTION_', index)).toBeNull()
    expect(fpIdOfBookmark('FP_CFP606864', index)).toBeNull()
  })

  it('counts a paragraph only where its bookmark still holds text', () => {
    const found = fpsInDocument([['FP_07_03_AIA'], [], ['FP_07_20_AIA'], ['FP_07_21_AIA']], ['The present application…', '', 'The following…', ''], index)
    expect([...found]).toEqual([['7.03.aia', [0]], ['7.20.aia', [2]]])
  })
})

describe('docStateOf', () => {
  const heading = (index: number): OutlineParagraph => ({ index, heading: true })
  const item = (index: number): OutlineParagraph => ({ index, heading: false, list: { num: 1, level: 0 } })
  const info = (caret: number | null) => ({
    texts: ['DETAILED ACTION', 'Notice of Pre-AIA or AIA Status', 'The present application…', 'Claim Rejections - 35 USC § 103', 'The following…', ''],
    bookmarks: [['HEADING_DETAILED_ACTION_'], [], ['FP_07_03_AIA'], [], ['FP_07_20_AIA'], []],
    paragraphs: [heading(0), heading(1), item(2), heading(3), item(4)],
    caret,
  })

  it('lists the form paragraphs and the section the cursor is in', () => {
    const d = docStateOf(info(5), index)
    expect([...d.fps]).toEqual(['7.03.aia', '7.20.aia'])
    expect(d.section).toBe('Claim Rejections - 35 USC § 103')
    expect(docStateOf(info(2), index).section).toBe('Notice of Pre-AIA or AIA Status')
    expect(docStateOf(info(null), index).section).toBeNull()
  })
})

describe('fragmentBody ranges', () => {
  it('says where each item’s paragraphs are, so the cursor can go to the chosen one', () => {
    const body = fragmentBody([
      { kind: 'heading', label: '103 rejections' },
      { kind: 'fp', paragraph: byId.get('7.20.aia')! },
      { kind: 'fp', paragraph: byId.get('7.21.aia')! },
    ])
    const n = body.paragraphs.length
    expect(body.ranges[0]).toEqual([0, 1])
    expect(body.ranges[1][0]).toBe(1)
    expect(body.ranges[2]).toEqual([body.ranges[1][1], n])
    expect(body.ranges[2][1] - body.ranges[2][0]).toBe(1)
  })
})

describe('a heading standing in for a form paragraph', () => {
  it('"Claim Interpretation" counts as 7.30.03.h, so 7.30.03 doesn’t add it again', () => {
    expect(fpForHeading('Claim interpretation')).toBe('7.30.03.h')
    expect(fpForHeading('CLAIM INTERPRETATION:')).toBe('7.30.03.h')
    expect(fpForHeading('Claim Rejections - 35 USC § 103')).toBeNull()
    const d = docStateOf(
      {
        texts: ['DETAILED ACTION', 'Claim interpretation', ''],
        bookmarks: [[], ['HEADING_CLAIM_INTERPRETATION_'], []],
        paragraphs: [{ index: 0, heading: true }, { index: 1, heading: true }],
        caret: 2,
      },
      index,
    )
    expect(d.fps.has('7.30.03.h')).toBe(true)
    const plan = planRequirements({ paragraph: byId.get('7.30.03')!, byId, has: (id) => d.fps.has(id) })
    expect(plan.insert).not.toContain('7.30.03.h')
    expect(plan.insert[0]).toBe('7.30.03')
    // Without the heading, 7.30.03.h goes in, first.
    expect(planRequirements({ paragraph: byId.get('7.30.03')!, byId, has: () => false }).insert[0]).toBe('7.30.03.h')
  })
})
