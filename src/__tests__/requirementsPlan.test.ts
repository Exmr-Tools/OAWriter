// @vitest-environment node
// "Insert with required paragraphs": the planner (src/components/form-paragraphs/requirementsPlan.ts),
// on the real form paragraph data and on small made-up paragraphs for the rules.
import data from '@/data/form-paragraphs.json'
import type { FormParagraph, FormParagraphData, FpRequirement } from '@/types/formParagraph'
import {
  GENERAL_SCOPE,
  REQUIREMENT_PICKS,
  hasRequirementsInScope,
  planRequirements,
  type Choice,
  type Group,
  type PlanNode,
  type RequirementPicks,
} from '@/components/form-paragraphs/requirementsPlan'
import { requiredElsewhere } from '@/editor/requiredElsewhere'

const { paragraphs } = data as unknown as FormParagraphData
const byId = new Map(paragraphs.map((p) => [p.id, p]))

const plan = (id: string, opts: { has?: string[]; choices?: Record<string, Choice>; picks?: RequirementPicks } = {}) => {
  const has = new Set(opts.has ?? [])
  return planRequirements({ paragraph: byId.get(id)!, byId, has: (x) => has.has(x), choices: opts.choices, picks: opts.picks })
}

/** Every group in the plan, with the paragraphs below it. */
function groups(node: PlanNode): Group[] {
  return [...node.before, ...node.after].flatMap((g) => [g, ...g.fps.flatMap(groups)])
}
const groupOf = (node: PlanNode, key: string) => groups(node).find((g) => g.key === key)

describe('scope and data', () => {
  it('covers the 243 General Office Action form paragraphs with requirements', () => {
    expect(paragraphs.filter(hasRequirementsInScope)).toHaveLength(243)
    expect(GENERAL_SCOPE.has('7.21.aia')).toBe(true)
    // Has requirements, but isn't in the General branch.
    expect(hasRequirementsInScope(byId.get('7.81')!)).toBe(false)
  })

  it('has picks that line up with each form paragraph’s requirements', () => {
    for (const [id, picks] of Object.entries(REQUIREMENT_PICKS)) {
      const fp = byId.get(id)
      expect(fp, id).toBeDefined()
      expect(picks.length, id).toBe(fp!.requirements.length)
      picks.forEach((p, i) => {
        if (Array.isArray(p.default)) for (const j of p.default) expect(j, `${id}#${i}`).toBeLessThan(fp!.requirements[i].options.length)
      })
    }
  })

  it('lists 7.03.aia as elsewhere for everyone, the claim interpretation ones only for 7.34.23', () => {
    expect(requiredElsewhere('7.03.aia', '7.21.aia')).toBeDefined()
    expect(requiredElsewhere('7.30.03', '7.34.23')).toBeDefined()
    expect(requiredElsewhere('7.30.03', '7.34.24')).toBeUndefined()
    expect(requiredElsewhere('7.20.aia', '7.21.aia')).toBeUndefined()
  })
})

describe('7.21.aia (103 rejection)', () => {
  it('picks 7.20.aia by default; 7.03.aia goes elsewhere; 7.06 starts out', () => {
    const p = plan('7.21.aia')
    expect(p.insert).toEqual(['7.20.aia', '7.21.aia'])
    expect(p.elsewhere).toEqual([{ id: '7.03.aia', requiredBy: '7.21.aia' }])
    expect(groupOf(p.root, '7.21.aia#1')).toMatchObject({ state: 'in', picked: [0] })
    expect(groupOf(p.root, '7.21.aia#2')).toMatchObject({ state: 'off', optional: true })
    expect(groupOf(p.root, '7.21.aia#0')).toMatchObject({ state: 'elsewhere', elsewhere: ['7.03.aia'] })
    expect(p.root.chosen).toBe(true)
  })

  it('swaps the branch to 7.103 when the toggle is switched', () => {
    const p = plan('7.21.aia', { choices: { '7.21.aia#1': { picked: [1] } } })
    expect(p.insert).toEqual(['7.103', '7.21.aia'])
    expect(groupOf(p.root, '7.20.aia#0')).toBeUndefined()
  })

  it('puts an added 7.06 where examiners do: above the statute', () => {
    expect(plan('7.21.aia', { choices: { '7.21.aia#2': { on: true } } }).insert).toEqual(['7.06', '7.20.aia', '7.21.aia'])
  })

  it('takes what the document has: met requirements insert nothing', () => {
    const p = plan('7.21.aia', { has: ['7.03.aia', '7.20.aia'] })
    expect(p.insert).toEqual(['7.21.aia'])
    expect(p.elsewhere).toEqual([])
    expect(groupOf(p.root, '7.21.aia#1')).toMatchObject({ state: 'met', metBy: { ids: ['7.20.aia'], inDocument: true } })
    expect(groupOf(p.root, '7.21.aia#0')).toMatchObject({ state: 'met' })
  })

  it('counts 7.103 in the document as meeting the statute requirement', () => {
    expect(plan('7.21.aia', { has: ['7.103'] }).insert).toEqual(['7.21.aia'])
  })

  it('uses the note’s first option when there is no data', () => {
    expect(plan('7.21.aia', { picks: {} }).insert).toEqual(['7.20.aia', '7.21.aia'])
  })
})

describe('7.15.aia (102 rejection)', () => {
  it('asks about 7.06 once, at the top, even though 7.07.aia asks too', () => {
    const p = plan('7.15.aia')
    expect(p.insert).toEqual(['7.07.aia', '7.08.aia', '7.15.aia'])
    expect(groupOf(p.root, '7.15.aia#3')).toMatchObject({ state: 'off' })
    expect(groupOf(p.root, '7.07.aia#1')).toMatchObject({ state: 'repeat' })
    // Added: once, above the statute.
    expect(plan('7.15.aia', { choices: { '7.15.aia#3': { on: true } } }).insert).toEqual(['7.06', '7.07.aia', '7.08.aia', '7.15.aia'])
  })

  it('asks 7.08.aia | 7.12.aia | Both in the 7.07.aia branch (and/or), 7.08.aia first', () => {
    expect(groupOf(plan('7.15.aia').root, '7.15.aia#2')!.andOr).toEqual({ key: '7.15.aia#2~andOr', ids: ['7.08.aia', '7.12.aia'], picked: [0] })
    expect(plan('7.15.aia', { choices: { '7.15.aia#2~andOr': { picked: [1] } } }).insert).toEqual(['7.07.aia', '7.12.aia', '7.15.aia'])
    expect(plan('7.15.aia', { choices: { '7.15.aia#2~andOr': { picked: [0, 1] } } }).insert).toEqual(['7.07.aia', '7.08.aia', '7.12.aia', '7.15.aia'])
    // 7.12.aia only: its "may 7.08.aia before it" isn't offered (the examiner left 7.08.aia out).
    expect(groupOf(plan('7.15.aia', { choices: { '7.15.aia#2~andOr': { picked: [1] } } }).root, '7.12.aia#1')).toMatchObject({ state: 'ruledOut' })
    // 7.07.aia with either one in the document meets it.
    expect(plan('7.15.aia', { has: ['7.03.aia', '7.07.aia', '7.08.aia'] }).insert).toEqual(['7.15.aia'])
    expect(plan('7.15.aia', { has: ['7.03.aia', '7.07.aia', '7.12.aia'] }).insert).toEqual(['7.15.aia'])
    expect(plan('7.15.aia', { has: ['7.03.aia', '7.07.aia'] }).insert).toEqual(['7.08.aia', '7.15.aia'])
  })

  it('picking 7.07.aia over 7.103 rules out 7.07.aia’s own "7.103 if the statute isn’t cited"', () => {
    expect(groupOf(plan('7.15.aia').root, '7.07.aia#0')).toMatchObject({ state: 'ruledOut' })
    expect(plan('7.15.aia', { choices: { '7.15.aia#2': { picked: [1] } } }).insert).toEqual(['7.103', '7.15.aia'])
  })

  it('leaves out 7.15.01/02/03.aia: the note offers them instead of 7.15.aia, not with it', () => {
    expect(groupOf(plan('7.15.aia').root, '7.15.aia#1')).toBeUndefined()
    expect(groupOf(plan('7.15.fti').root, '7.15.fti#0')).toBeUndefined()
    // 7.15.03.aia on its own brings in 7.12.aia.
    expect(plan('7.15.03.aia').insert).toContain('7.12.aia')
  })
})

describe('pairs that require each other stay small', () => {
  it.each([
    ['14.24', ['14.24', '14.26', '14.26.01']],
    ['24.02', ['24.01', '24.02']],
    ['2.10', ['2.09', '2.10']],
  ])('%s', (id, insert) => {
    expect(plan(id).insert).toEqual(insert)
  })

  it('24.01 needs one of its reasons after it, and 24.02 is then met by 24.01 in the plan', () => {
    const p = plan('24.01', { choices: { '24.01#0': { picked: [0] } } })
    expect(p.insert).toEqual(['24.01', '24.02'])
    expect(groupOf(p.root, '24.02#0')).toMatchObject({ state: 'met', metBy: { ids: ['24.01'], inDocument: false } })
  })

  it('every in-scope form paragraph plans quickly, without repeats, to a short list', () => {
    for (const fp of paragraphs.filter(hasRequirementsInScope)) {
      const p = planRequirements({ paragraph: fp, byId, has: () => false })
      expect(new Set(p.insert).size, fp.id).toBe(p.insert.length)
      expect(p.insert.length, fp.id).toBeLessThanOrEqual(8)
      expect(p.insert).toContain(fp.id)
    }
  })
})

describe('an Add row for a paragraph already going in', () => {
  it('7.30.05’s conditional "7.30.06 or 7.30.07" is met once its "7.30.06 after it" puts 7.30.06 in', () => {
    const p = plan('7.30.03', { has: ['7.30.03.h'] })
    const off = groups(p.root).filter((g) => g.state === 'off')
    expect(off.flatMap((g) => g.requirement.ids)).not.toContain('7.30.06')
    expect(p.insert.filter((id) => id === '7.30.06')).toHaveLength(p.insert.includes('7.30.06') ? 1 : 0)
  })
})

describe('one or more of', () => {
  it('inserts every option picked, in the note’s order', () => {
    const p = plan('24.01', { choices: { '24.01#0': { picked: [2, 0] } } })
    expect(p.insert).toEqual(['24.01', '24.02', '24.05'])
    expect(groupOf(p.root, '24.01#0')!.picked).toEqual([0, 2])
  })

  it('never picks none: an empty pick falls back to the default', () => {
    expect(plan('24.01', { choices: { '24.01#0': { picked: [] } }, picks: {} }).insert).toEqual(['24.01', '24.02'])
  })

  it('"one of" keeps only one pick', () => {
    expect(plan('7.21.aia', { choices: { '7.21.aia#1': { picked: [1, 0] } } }).insert).toEqual(['7.103', '7.21.aia'])
  })
})

describe('7.34.23: claim interpretation paragraphs go elsewhere', () => {
  it('inserts the statute and 7.34.01, not 7.30.03.h, 7.30.03 or 7.30.05', () => {
    const p = plan('7.34.23')
    expect(p.insert).toEqual(['7.30.02', '7.34.01', '7.34.23'])
    expect(p.elsewhere.map((e) => e.id)).toEqual(expect.arrayContaining(['7.30.03.h', '7.30.03', '7.30.05']))
  })
})

// ─── The rules, on made-up paragraphs ────────────────────────────────────────

const fp = (id: string, requirements: Partial<FpRequirement>[] = []): FormParagraph => ({
  id,
  chapter: id.split('.')[0],
  title: id,
  blocks: [],
  fields: [],
  examinerNote: [],
  text: '',
  requirements: requirements.map((r) => ({
    note: '',
    position: 'before',
    strength: 'must',
    pick: 'all',
    ...r,
    options: r.options ?? [],
    ids: (r.options ?? []).flat(),
  })),
})

describe('strengths and conditions', () => {
  const made = new Map(
    [
      fp('1.1', [
        { strength: 'should', options: [['1.2']] },
        { strength: 'may', options: [['1.3']] },
        { strength: 'must', when: 'If so', options: [['1.4']] },
        { strength: 'must', options: [['1.5']] },
      ]),
      fp('1.2'),
      fp('1.3'),
      fp('1.4'),
      fp('1.5'),
    ].map((p) => [p.id, p]),
  )
  const run = (choices?: Record<string, Choice>, picks: RequirementPicks = {}) =>
    planRequirements({ paragraph: made.get('1.1')!, byId: made, has: () => false, choices, picks })

  it('should: in (removable); may and conditional: out; must: in for good', () => {
    const p = run()
    expect(p.insert).toEqual(['1.2', '1.5', '1.1'])
    expect(p.root.before.map((g) => [g.key, g.state, g.optional])).toEqual([
      ['1.1#0', 'in', true],
      ['1.1#1', 'off', true],
      ['1.1#2', 'off', true],
      ['1.1#3', 'in', false],
    ])
    expect(p.open).toBe(4)
  })

  it('the examiner can remove a should and add a may or conditional one, not remove a must', () => {
    const p = run({ '1.1#0': { on: false }, '1.1#1': { on: true }, '1.1#2': { on: true }, '1.1#3': { on: false } })
    expect(p.insert).toEqual(['1.3', '1.4', '1.5', '1.1'])
  })

  it('real-action data can start a should out or a may in', () => {
    const picks: RequirementPicks = { '1.1': [{ default: 'off' }, { default: 'on' }, {}, {}] }
    expect(run(undefined, picks).insert).toEqual(['1.3', '1.5', '1.1'])
  })

  it('orders by the median distance examiners leave, farthest first above it', () => {
    const picks: RequirementPicks = { '1.1': [{ gap: -1 }, {}, {}, { gap: -4 }] }
    expect(run(undefined, picks).insert).toEqual(['1.5', '1.2', '1.1'])
  })
})
