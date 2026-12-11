import { describe, expect, it } from 'vitest'
import { basisOf, dispositionWarnings, expand, findClaims, findDispositions, formatClaims, priorArtOf, type ClaimBlock } from '@/editor/claims'

/** Paragraphs; a line starting "# " is a section heading. */
const doc = (...lines: string[]): ClaimBlock[] =>
  lines.map((l) => (l.startsWith('# ') ? { text: l.slice(2), heading: true } : { text: l, heading: false }))

const H103 = '# Claim Rejections - 35 USC § 103'
const S103 = 'Claims 1-3 are rejected under 35 U.S.C. 103 as being unpatentable over Smith (US 2020/0001) in view of Jones et al. (US 2019/0002).'

describe('claims each rejection treats', () => {
  it('reads the statement and the claims its discussion treats', () => {
    const { grounds } = findClaims(doc(H103, S103, 'Regarding claim 1, Smith teaches a widget.', 'Regarding claims 2 and 3, Smith teaches more.'))
    expect(grounds).toHaveLength(1)
    expect(grounds[0]).toMatchObject({ statement: 1, section: 0, basis: '§ 103', over: 'Smith, Jones', summary: [1, 2, 3], claims: [1, 2, 3], unlisted: [] })
  })

  it('flags a claim the discussion rejects that the statement leaves out', () => {
    const { grounds } = findClaims(doc(H103, S103, 'Regarding claim 1, Smith teaches a widget.', 'Regarding claim 4, Smith teaches the widget of claim 1, wherein …'))
    expect(grounds[0].claims).toEqual([1, 2, 3, 4])
    expect(grounds[0].unlisted).toEqual([4])
  })

  it('counts "also rejected" and "rejected for the same reasons" anywhere in a paragraph', () => {
    const { grounds } = findClaims(
      doc(
        '# Claim Rejections - 35 USC § 112',
        'Claim 1 is rejected under 35 U.S.C. 112(b) as being indefinite.',
        'Claim 1 recites "the lever", which lacks antecedent basis. Dependent claims 2-5 are also rejected for depending on claim 1.',
        'Claim 11 is substantially similar to claim 1 and is rejected for the same reasons.',
      ),
    )
    expect(grounds[0].basis).toBe('§ 112(b)')
    expect(grounds[0].unlisted).toEqual([2, 3, 4, 5, 11])
  })

  it('takes a pasted claim’s own number, not its parent’s', () => {
    const { grounds } = findClaims(doc(H103, S103, '3. The device of claim 1, wherein the lever is red.', 'Smith teaches red levers.'))
    expect(grounds[0].claims).toEqual([1, 2, 3])
    expect(grounds[0].unlisted).toEqual([])
  })

  it('does not count parent mentions, pointers back, sentence ends, or cancelled claims', () => {
    const { grounds } = findClaims(
      doc(
        '# Claim Rejections - 35 USC § 112',
        'Claims 5 and 6 are rejected under 35 U.S.C. 112(b) as being indefinite.',
        'Claims 5 and 6 recite "the unit filter", which lacks antecedent basis in claim 1.',
        'Claim 1 is taught as above.',
        'claim 9.',
        'Regarding claims 12-15 canceled',
      ),
    )
    expect(grounds[0].claims).toEqual([5, 6])
  })

  it('does not take a double patenting chart’s claims', () => {
    const { grounds } = findClaims(
      doc(
        '# Double Patenting',
        "Claims 1-2 are rejected on the ground of nonstatutory double patenting as being unpatentable over claims 1-7 of U.S. Patent No. 11,111,111.",
        'Claim 7: wherein the lever is red.',
        '5. A device comprising a lever.',
      ),
    )
    expect(grounds[0]).toMatchObject({ basis: 'Double patenting', over: '', claims: [1, 2], unlisted: [] })
  })

  it('does not take "as applied to claim 1 above" as rejected', () => {
    const { grounds } = findClaims(
      doc(H103, 'Claim 9 is rejected under 35 U.S.C. 103 as being unpatentable over Ma as applied to claim 1 above, and further in view of Leabman (US 2020/0191945).'),
    )
    expect(grounds[0]).toMatchObject({ summary: [9], over: 'Ma, Leabman' })
  })

  it('ends a rejection at the next statement, an objection, or a heading, but not at a figure caption', () => {
    const { grounds } = findClaims(
      doc(
        H103,
        S103,
        'Fig. 3 of Smith',
        'Regarding claim 3, Smith teaches it.',
        'Claim 7 is objected to as being dependent upon a rejected base claim.',
        'Regarding claim 7, the prior art does not teach a blue lever.',
        'Claim 8 is rejected under 35 U.S.C. 103 as being unpatentable over Smith.',
        'Regarding claim 8, Smith teaches it.',
        '# Response to Arguments',
        'Regarding claim 1, applicant argues that Smith fails to teach a lever.',
      ).map((b, i) => (i === 2 ? { ...b, heading: true } : b)),
    )
    expect(grounds.map((g) => g.claims)).toEqual([[1, 2, 3], [8]])
    expect(grounds.every((g) => g.unlisted.length === 0)).toBe(true)
  })

  it('reads the claims typed into a form paragraph’s fill-in', () => {
    const fp = (claims: string) => `Claim ${claims} rejected under 35 U.S.C. 112(b) or pre-AIA 35 U.S.C. 112, second paragraph, as being indefinite.`
    expect(findClaims(doc('# Claim Rejections - 35 USC § 112', fp('s 1-3 are'))).grounds[0].summary).toEqual([1, 2, 3])
    expect(findClaims(doc('# Claim Rejections - 35 USC § 112', fp('4 is'))).grounds[0].summary).toEqual([4])
    const fp103 = 'Claim 1-2 is/are rejected under 35 U.S.C. 103 as being unpatentable over Smith.'
    expect(findClaims(doc(H103, fp103)).grounds[0]).toMatchObject({ summary: [1, 2], over: 'Smith' })
  })
})

describe('while the action is being written', () => {
  it('lists a statement whose claims are still the fill-in', () => {
    const { grounds } = findClaims(doc(H103, 'Claim [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ].', 'Regarding claim 4, Smith teaches it.'))
    expect(grounds).toHaveLength(1)
    expect(grounds[0]).toMatchObject({ summary: null, basis: '§ 103', over: '', claims: [4], unlisted: [] })
  })

  it('lists a statement whose fill-in was deleted, leaving no claims', () => {
    const { grounds } = findClaims(doc(H103, 'Claims  is/are rejected under 35 U.S.C. 102 (a)(1) as being anticipated by Greg.'))
    expect(grounds).toHaveLength(1)
    expect(grounds[0]).toMatchObject({ summary: null, basis: '§ 102', over: 'Greg', unlisted: [] })
  })

  it('flags nothing from the paragraph being typed; the statement is read as typed', () => {
    const blocks = doc(H103, S103, 'Regarding claim 1, Smith teaches it.', 'Regarding claim 4')
    expect(findClaims(blocks, 3).grounds[0]).toMatchObject({ claims: [1, 2, 3], unlisted: [] })
    // The caret in the statement (as after clicking the warning): the flag stays until it lists claim 4.
    expect(findClaims(blocks, 1).grounds[0]).toMatchObject({ claims: [1, 2, 3, 4], unlisted: [4] })
    const fixing = (list: string) => findClaims(doc(H103, S103.replace('1-3', list), 'Regarding claim 4, Smith teaches it.'), 1)
    expect(fixing('1-3,').grounds[0].unlisted).toEqual([4])
    expect(fixing('1-').grounds[0]).toMatchObject({ summary: [1], unlisted: [4] }) // a range being typed
    expect(fixing('1-').unstated).toEqual([])
    expect(fixing('1-4').grounds[0].unlisted).toEqual([])
    expect(findClaims(blocks, 2).grounds[0].unlisted).toEqual([4])
  })

  it('reads a claim list at every point of typing it, as far as it goes', () => {
    for (const full of ['1, 3-5, and 8', '1-3, 5, 7-9, 11, and 20', '2 through 6 and 9', '1, 3-5 & 8', '1,3-5,8', '1, 3-5 or 8'])
      for (const word of ['Claims', 'Claim(s)'])
        for (let k = 1; k <= full.length; k++) {
          const typed = full.slice(0, k)
          const r = findClaims(doc(H103, `${word} ${typed} is/are rejected under 35 U.S.C. 103 as being unpatentable over Smith.`, 'Regarding claim 1, Smith teaches it.'), 1)
          expect(r.grounds, typed).toHaveLength(1)
          expect(r.unstated, typed).toEqual([])
          expect([...r.grounds[0].summary!].every((n) => expand(full).has(n)), typed).toBe(true)
        }
  })

  it('flags discussion under a rejection heading that has no statement yet', () => {
    const blocks = doc(H103, 'The following is a quotation of 35 U.S.C. 103.', 'Regarding claims 1-2, Smith teaches a lever.', 'Regarding claim 4, Smith teaches more.')
    expect(findClaims(blocks).unstated).toEqual([{ section: 0, at: 2, claims: [1, 2, 4], basis: '§ 103' }])
    expect(findClaims(blocks, 3).unstated).toEqual([{ section: 0, at: 2, claims: [1, 2], basis: '§ 103' }])
    // Not under a response to arguments, and not before any heading.
    expect(findClaims(doc('# Response to Arguments regarding the rejections', 'Regarding claim 1, applicant argues …')).unstated).toEqual([])
    expect(findClaims(doc('Regarding claim 1, Smith teaches a lever.')).unstated).toEqual([])
    // A § 101 analysis before its statement isn't flagged.
    expect(findClaims(doc('# Claim Rejections - 35 USC § 101', 'Claims 1-10 are directed to a method.')).unstated).toEqual([])
  })
})

describe('§ 112(b) with no statement', () => {
  const H112 = '# Claim Rejections - 35 USC § 112'
  const quote = 'The following is a quotation of 35 U.S.C. 112(b):'

  it('reads 7.34.05 on its own as a § 112(b) rejection of its claim', () => {
    // 15768540: the examiner left out the 7.34.01 statement OACS requires before it.
    const r = findClaims(doc(H112, quote, 'Claim 7 recites the limitation "the" in “the group consisting of”.  There is insufficient antecedent basis for this limitation in the claim.'))
    expect(r.grounds).toEqual([])
    expect(r.unstated).toEqual([{ section: 0, at: 2, claims: [7], basis: '§ 112(b)' }])
  })

  it('takes every claim the paragraph names, but not one it only mentions', () => {
    const r = findClaims(
      doc(
        H112,
        'Claim limitation “a waveform acquisition unit” in claim 1; and “a waveform selection unit” in claims 4 and 5 invoke 35 U.S.C. 112(f). However, the written description fails to disclose the corresponding structure. Therefore, the claim is indefinite and is rejected under 35 U.S.C. 112(b).',
        'Claim 10 recites the limitation "the allotrope graphite" in line 3.  There is insufficient antecedent basis for this limitation in the claim. It lacks antecedent basis in claim 1.',
        'Claim 12 depends from claim 11 and contains the trademark/trade name Bluetooth.',
      ),
    )
    expect(r.unstated).toEqual([{ section: 0, at: 1, claims: [1, 4, 5, 10, 12], basis: '§ 112(b)' }])
  })

  it('reads nothing under Response to Arguments, nor once a statement is above', () => {
    const withdrawn = 'Regarding claim 7, the 112(b) rejection for insufficient antecedent basis is withdrawn.'
    expect(findClaims(doc('# Response to Arguments', withdrawn)).unstated).toEqual([])
    const stated = findClaims(doc(H112, 'Claim 7 is rejected under 35 U.S.C. 112(b) as being indefinite.', 'Claim 7 recites the limitation "the lever" in line 2.  There is insufficient antecedent basis for this limitation in the claim.'))
    expect(stated.unstated).toEqual([])
    expect(stated.grounds[0]).toMatchObject({ basis: '§ 112(b)', claims: [7] })
  })
})

describe('other statutes with no statement', () => {
  const unstated = (heading: string, ...lines: string[]) => findClaims(doc(`# Claim Rejections - 35 USC § ${heading}`, ...lines)).unstated

  it('reads each statute’s own wording, under its heading', () => {
    expect(unstated('101', 'Claim 3 is directed to an abstract idea without significantly more.')).toEqual([{ section: 0, at: 1, claims: [3], basis: '§ 101' }])
    expect(unstated('112', 'Claim 5 contains subject matter which was not described in the specification; the written description does not support it.')).toEqual([
      { section: 0, at: 1, claims: [5], basis: '§ 112(a)' },
    ])
    expect(unstated('112', 'Claim 9 fails to further limit the subject matter of the claim upon which it depends.')).toEqual([{ section: 0, at: 1, claims: [9], basis: '§ 112(d)' }])
    expect(unstated('102', 'Claim 2: Smith discloses the lever (fig. 3).')).toEqual([{ section: 0, at: 1, claims: [2], basis: '§ 102' }])
    expect(unstated('103', 'It would have been obvious to modify Smith for claim 4.')).toEqual([{ section: 0, at: 1, claims: [4], basis: '§ 103' }])
    // Not another statute's wording, nor the art outside § 102 / § 103.
    expect(unstated('102', 'Claim 3 is directed to an abstract idea.')).toEqual([])
    expect(unstated('101', 'Smith discloses the lever of claim 2.')).toEqual([])
  })

  it('one row per statute in a section', () => {
    expect(
      unstated(
        '112',
        'Claim 7 recites the limitation "the lever" in line 2.  There is insufficient antecedent basis for this limitation in the claim.',
        'Claim 5 lacks written description support.',
      ),
    ).toEqual([
      { section: 0, at: 1, claims: [7], basis: '§ 112(b)' },
      { section: 0, at: 2, claims: [5], basis: '§ 112(a)' },
    ])
  })

  it('takes a statement anywhere in the section, before or after (a § 101 analysis often comes first)', () => {
    const analysis = 'Step 2A: claims 1-3 recite a mental process, an abstract idea.'
    const statement = 'Claims 1-3 are rejected under 35 U.S.C. 101 because the claimed invention is directed to an abstract idea without significantly more.'
    expect(unstated('101', analysis, statement)).toEqual([])
    // Only the claims it covers, and only under the same statute.
    expect(unstated('101', 'Step 2A: claims 1-4 recite a mental process.', statement)).toEqual([{ section: 0, at: 1, claims: [4], basis: '§ 101' }])
    expect(
      unstated('112', 'Claim 7 recites the limitation "the lever".  There is insufficient antecedent basis for it.', 'Claim 7 is rejected under 35 U.S.C. 112(a) as failing to comply with the written description requirement.'),
    ).toEqual([{ section: 0, at: 1, claims: [7], basis: '§ 112(b)' }])
    // Not while a statement in the section isn't filled in yet.
    expect(unstated('101', analysis, 'Claim [ 1 ] is/are rejected under 35 U.S.C. 101 because the claimed invention is directed to [ 2 ].')).toEqual([])
  })

  it('reads nothing in a reply to arguments under a rejection-like heading', () => {
    expect(
      findClaims(doc('# 35 U.S.C. 103 Rejections:', 'Applicant argues that Smith does not teach the lever.', 'Claims 12 and 13 were incorporated into claim 1 and Smith does not teach them.')).unstated,
    ).toEqual([])
    expect(unstated('101', 'It is noted that claims 8-25 are considered eligible subject matter, even if they recite an abstract idea.')).toEqual([])
  })
})

describe('pasted claims not written up yet', () => {
  const H102 = '# Claim Rejections - 35 USC § 102'
  const S102 = 'Claims  is/are rejected under 35 U.S.C. 102 (a)(1) as being anticipated by Greg.'
  const c12 = '12.  The widget of claim 11, further comprising a sheet with eye holes cut out.'
  const c13 = '13. The widget of claim 12, wherein the sheet has the bottom edge cut as a zig zag pattern.'
  const ground = (caret: number | null, ...lines: string[]) => findClaims(doc(H102, S102, ...lines), caret).grounds[0]

  it('lists claims pasted under the statement and not written up', () => {
    expect(ground(null, c12, c13)).toMatchObject({ summary: null, claims: [12, 13], unwritten: [12, 13], unwrittenAt: 2 })
  })

  it('takes a claim as written up once discussion follows it, or a citation is in it', () => {
    expect(ground(null, c12, 'Greg shows a sheet 14 with eye holes 16.', c13)).toMatchObject({ unwritten: [13], unwrittenAt: 4 })
    expect(ground(null, '12. The widget of claim 11, further comprising a sheet (14) with eye holes (16) cut out.', c13).unwritten).toEqual([13])
    expect(ground(null, '12. The widget of claim 11, further comprising a sheet, see col. 3, lines 5-9.', c13).unwritten).toEqual([13])
    // The prior art's name, from the statement.
    expect(ground(null, '12. The widget of claim 11, further comprising a sheet with eye holes cut out — Greg, sheet 14.', c13).unwritten).toEqual([13])
  })

  it('leaves out the paragraph the caret is in, and discussion still being typed', () => {
    expect(ground(2, c12, c13).unwritten).toEqual([13])
    // The caret in the discussion under claim 12: it counts once the caret leaves.
    expect(ground(3, c12, 'Greg shows', c13).unwritten).toEqual([12, 13])
    expect(ground(5, c12, 'Greg shows a sheet 14.', c13, '').unwritten).toEqual([13])
  })

  it('reads nothing in a double patenting chart', () => {
    const g = findClaims(
      doc(
        '# Double Patenting',
        'Claims 1-2 are rejected on the ground of nonstatutory double patenting as being unpatentable over claims 1-7 of U.S. Patent No. 11,111,111.',
        '2. The widget of claim 1, wherein the sheet is red.',
      ),
    ).grounds[0]
    expect(g.unwritten).toEqual([])
  })
})

describe('statement wording', () => {
  it.each([
    ['Claims 1-9, 11 and 12, as best as can be understood, are rejected under 35 U.S.C. 103 as being unpatentable over Markison.', '1–9, 11, 12'],
    ['Claims 1-20 are reject on the ground of nonstatutory double patenting as being unpatentable over claims 1-20 of U.S. Patent No. 1.', '1–20'],
    ['Claims 33−34 are rejected under 35 USC §102(a)(1) as being anticipated by Rouyre.', '33, 34'],
    ['Claims 1-6, 16-17, 20, and 26-28 are rejected under 112/b, as indefinite.', '1–6, 16, 17, 20, 26–28'],
    ['Claim(s) (1-7, 12-21) are rejected under 35 U.S.C. 103 as being unpatentable over Goswami.', '1–7, 12–21'],
    ['Claims 1 and dependent claims 2-8 are rejected under 35 U.S.C. 112(b) as being indefinite.', '1–8'],
    ['5.1Claims 1 and 7 are rejected under 35 U.S.C. 101 because the claimed invention is directed to an abstract idea.', '1, 7'],
    ['ii.Claims 3, 4 are rejected under 35 U.S.C. 103 as being unpatentable over ISC.', '3, 4'],
    ['Claim1 is rejected on the ground of nonstatutory double patenting as being unpatentable over claim1 of U.S. Patent No. 8.', '1'],
    ['Claim 1 (and claims 2-12 at least due to dependency from claim 1) is rejected under 35 U.S.C. 112(b).', '1–12'],
    ['Claim(s) 15-16 (as far as the claim(s) are definite and understood) is/are rejected under 35 U.S.C. 103 as being unpatentable over Rothstein.', '15, 16'],
    ['Claims 1-6 14 -15, and 17 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Bachrach.', '1–6, 14, 15, 17'],
  ])('%s', (statement, claims) => {
    const g = findClaims(doc(H103, statement)).grounds
    expect(g).toHaveLength(1)
    expect(formatClaims(g[0].summary!).replace(/(\d+)–(\d+)/g, (m, a, b) => (Number(b) === Number(a) + 1 ? `${a}, ${b}` : m))).toBe(claims)
  })

  it('is not a statement when it says the claims are rejected for depending on another', () => {
    const { grounds } = findClaims(doc(H103, S103, 'Claims 2-3 are rejected as being dependent on claim 1 under 35 U.S.C. 103.'))
    expect(grounds).toHaveLength(1)
  })
})

describe('more statement forms', () => {
  it('reads Word’s brackets kept around the claims, a "1:" number and a short label', () => {
    const one = (t: string, h = H103) => findClaims(doc(h, t)).grounds[0]?.summary
    expect(one('2. Claim(s) [1, 16 and 30] is/are rejected under 35 U.S.C. 102 (a1)  as being anticipated by Choi.')).toEqual([1, 16, 30])
    expect(one('1:Claim(s) 1, 2 and 5-8 are is/are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Guo.')).toEqual([1, 2, 5, 6, 7, 8])
    expect(one('Alice – Claims 1, 5-7 are rejected under 35 U.S.C. 101 because the claimed invention is directed to an abstract idea.')).toEqual([1, 5, 6, 7])
    // The fill-in's own "[ 1 ]" is still no claim.
    expect(one('Claim(s) [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ].')).toBeNull()
  })

  it('reads a statement that leaves its statute to the heading, as the section’s first', () => {
    const r = findClaims(doc('# Claim Rejections - 35 USC § 112', 'Claim(s) 1-2, 4-10 is/are rejected.  Representative claim 1 recites new matter.'))
    expect(r.grounds[0]).toMatchObject({ summary: [1, 2, 4, 5, 6, 7, 8, 9, 10], basis: '§ 112' })
    // Not with no statute in the heading, and not a repeat inside a rejection's discussion.
    expect(findClaims(doc('# Claim Rejections', 'Claims 1-2 are rejected.')).grounds).toEqual([])
    expect(findClaims(doc(H103, S103, 'Claims 1-3 are rejected.')).grounds).toHaveLength(1)
  })
})

describe('labels', () => {
  it('names the statute', () => {
    expect(basisOf('Claims 1-3 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Kim.')).toBe('§ 102')
    expect(basisOf('Claim 7 rejected under 35 U.S.C. 112(a) or pre-AIA 35 U.S.C. 112, first paragraph, as failing …')).toBe('§ 112(a)')
    expect(basisOf('Claim(s) 1 is/are rejected under 35 U.S.C. 102 (a)(1) as anticipated by or, in the alternative, under 35 U.S.C. 103 as obvious over X.')).toBe('§ 102/103')
    expect(basisOf('Claim(s) 12 is/are rejected under § 103 as being unpatentable over Ikegami.')).toBe('§ 103')
    expect(basisOf('Claims 1-15 are rejected as being based upon a defective reissue declaration under 35 U.S.C. 251.')).toBe('§ 251')
    expect(basisOf('Claims 1-3 are rejected on the basis that it contains an improper Markush grouping.')).toBe('')
  })

  it('shortens the prior art to names, or leaves it out', () => {
    expect(priorArtOf('Claims 1-20 are rejected under 35 U.S.C. 103 as being unpatentable over US Pat 9371153 issued to Nouri et al. (hereinafter Nouri) in view of Bois.')).toBe('Nouri, Bois')
    expect(priorArtOf('Claim 4 is rejected under 35 U.S.C. 103 as being unpatentable over Huang and Kao, as applied to claim 1, and further in view of Loos US 2016/0150903.')).toBe('Huang, Kao, Loos')
    expect(priorArtOf('Claims 5-7 are rejected under 35 U.S.C. 103 as being unpatentable over the above combination, as applied to claim 1.')).toBe('')
    expect(priorArtOf('Claim [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ].')).toBe('')
  })

  it('expands and formats claim lists', () => {
    expect([...expand('1-3, 5 and 7 through 9')]).toEqual([1, 2, 3, 5, 7, 8, 9])
    expect([...expand('15-7')]).toEqual([]) // a typo, not a range
    expect(formatClaims([9, 1, 2, 3, 5, 7, 8])).toBe('1–3, 5, 7–9')
  })
})

describe('objections and allowable subject matter', () => {
  const read = (...lines: string[]) => findDispositions(doc(...lines)).map((d) => [d.kind, d.claims, d.overcome || d.overArt || ''])

  it('reads each form, under its heading', () => {
    const ds = findDispositions(
      doc('# Claim Objections', 'Claims 2, 4-6 are objected to because of the following informalities: “teh” should be “the”.', '# Allowable Subject Matter', 'Claim 7 is allowed.'),
    )
    expect(ds.map((d) => [d.section, d.at, d.kind, d.claims])).toEqual([
      [0, 1, 'objected', [2, 4, 5, 6]],
      [2, 3, 'allowed', [7]],
    ])
    expect(
      read(
        'Claims 2-4 and 9 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten in independent form including all of the limitations.',
        'Claims 14-16, 19 objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.',
        'Claim(s) 5 is/are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.',
      ),
    ).toEqual([
      ['allowable', [2, 3, 4, 9], ''],
      ['allowable', [14, 15, 16, 19], ''],
      ['allowable', [5], ''],
    ])
  })

  it('reads which rejections must be overcome, and "allowed over the prior art"', () => {
    expect(
      read(
        'Claims 1-3 would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b) set forth in this Office action.',
        'Claims 7 and 11 would be allowed if rewritten to overcome the rejection of 35 USC 101 and 112b and claim objection.',
        'Claims 1-2 (the claimed invention) would be potentially allowable if rewritten or amended to overcome the outstanding rejection(s).',
        'Claims 1-2 are allowed over prior arts of record.',
        'Claims 1-12 are allowable subject to filing a terminal disclaimer.',
        'Claims 1-20 are allowable over the prior art with regards to 35 U.S.C. § 102 and § 103, pending the 35 USC § 101 rejection.',
      ),
    ).toEqual([
      ['allowable-if', [1, 2, 3], '§ 112(b)'],
      ['allowable-if', [7, 11], '§ 101, § 112(b)'],
      ['allowable-if', [1, 2], ''],
      ['allowed', [1, 2], true],
      ['allowable-if', [...expand('1-12')], 'double patenting'],
      ['allowable-if', [...expand('1-20')], '§ 101'],
    ])
    // Reasoning about dependence restates a disposition; it isn't one.
    expect(
      read(
        'Claim 5 is allowable as it depends from allowed claim 4.',
        'Claims 2-15 would be allowable because they depend on claim 1.',
        'Regarding claims 4-6, the claims are allowable based on their dependence from claim 3.',
        'Dependent claims 15-20 are allowable at least because they depend from an allowable base claim.',
      ),
    ).toEqual([])
    expect(read('Claims 1-10 are allowed because the prior art does not teach a hinge.')).toEqual([['allowed', [...expand('1-10')], '']])
  })

  it('reads sentence by sentence, with lead-ins and the wordings examiners use', () => {
    expect(
      read(
        'No claims are allowed. However, claims 9 and 16 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.',
        'Regarding claim 4, it is objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.',
        'Claims 2-3 are being objected to as being dependent upon a rejected base claim.',
        'Dependent claims 3 and 9-11 are allowed under the same reason as to claim 2.',
        '21.Claims 23 and 24 would be allowable, provided that the 112 rejection is overcome.',
        'Claims 1-3 would be allowable if double patenting rejections and 102 rejection are overcome.',
        'Claim 16 would be allowable if rewritten to overcome the rejection(s) under 35 U.S.C. 112(b) or 35 U.S.C. 112 (pre-AIA), 2nd paragraph.',
        '22.Claims 16-18 are allowable.',
        'Regarding claim 14; claim 14 is allowable.',
        'Claims 16-17; and 30 are allowed.',
      ),
    ).toEqual([
      ['allowable', [9, 16], ''],
      ['allowable', [4], ''],
      ['allowable', [2, 3], ''],
      ['allowed', [3, 9, 10, 11], ''],
      ['allowable-if', [23, 24], '§ 112'],
      ['allowable-if', [1, 2, 3], '§ 102, double patenting'],
      ['allowable-if', [16], '§ 112(b)'],
      ['allowed', [16, 17, 18], ''],
      ['allowed', [14], ''],
      ['allowed', [16, 17, 30], ''],
    ])
    expect(findDispositions(doc('Claims 16-18 are allowable.', 'Claim 2 is allowed.')).map((d) => d.said)).toEqual(['allowable', 'allowed'])
  })

  it('while written: the fill-in reads as no claims yet, a list as far as it is typed', () => {
    expect(read('Claim [ 1 ] objected to because of the following informalities:  [ 2 ].')).toEqual([['objected', null, '']])
    expect(read('Claim [ 1 ] objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.')).toEqual([['allowable', null, '']])
    expect(read('Claims 2, 4- are objected to because of the following informalities:')).toEqual([['objected', [2, 4], '']])
    expect(read('Claims 2, 4 an objected to because of the following informalities:')).toEqual([['objected', [2, 4], '']])
  })

  it('reads nothing in a reply, a withdrawal or a paragraph that names no claim', () => {
    expect(read('# Response to Arguments', 'Applicant argues that claims 3-4 are allowable.')).toEqual([])
    // But a statement of this action, even under Response to Arguments.
    expect(read('# Response to Arguments', 'Claims 3-4 are objected to as being dependent upon a rejected base claim.')).toEqual([['allowable', [3, 4], '']])
    expect(read('# Claim Objections', 'The objection to claim 7 is withdrawn in view of the amendment.', 'Claim 9 was objected to for informalities.')).toEqual([])
    expect(read('No claim is allowed.', 'The drawings are objected to under 37 CFR 1.83(a).')).toEqual([])
    expect(read('Claim 11 is objected to because of the following informalities: it depends from a withdrawn claim (claim 8).')).toEqual([['objected', [11], '']])
    expect(read('Claim 9 objected to in the previous action: the objection is withdrawn in view of the amendment.')).toEqual([])
    // A heading about allowance under a reply-like name still counts.
    expect(read('# Reasons for Allowance', 'Claims 1-3 are allowed.')).toEqual([['allowed', [1, 2, 3], '']])
  })
})

describe('contradictions between rejections, objections and allowance', () => {
  const warnings = (...lines: string[]) => {
    const blocks = doc(...lines)
    const caretAt = lines.findIndex((l) => l.startsWith('|'))
    if (caretAt >= 0) blocks[caretAt].text = blocks[caretAt].text.slice(1)
    const caret = caretAt >= 0 ? caretAt : null
    const ds = findDispositions(blocks)
    return dispositionWarnings(findClaims(blocks, caret), ds, caret).flat()
  }
  const art = ['# Claim Rejections - 35 USC § 102', 'Claims 1-9 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Nakamura.']

  it('flags allowable or allowed claims that are also rejected over the art', () => {
    expect(warnings(...art, '# Allowable Subject Matter', 'Claims 3, 4, 8 and 9 objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.')).toEqual([
      'Claims 3–4, 8–9 are also rejected under § 102',
    ])
    expect(warnings(...art, '# Allowable Subject Matter', 'Claims 1-10 are allowed.')).toEqual(['Claims 1–9 are also rejected under § 102'])
    expect(warnings(...art, '# Allowable Subject Matter', 'Claims 9 and 10 are allowed over the prior art of record.')).toEqual(['Claim 9 is also rejected under § 102'])
    expect(
      warnings(
        '# Claim Rejections - 35 USC § 112',
        'Claim 9 is rejected under 35 U.S.C. 112(b) as being indefinite.',
        ...art,
        '# Allowable Subject Matter',
        'Claim 9 would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b).',
      ),
    ).toEqual(['Claim 9 is also rejected under § 102'])
  })

  it('stays quiet when the paragraph names the rejection, or the claims have only other rejections', () => {
    expect(warnings(...art, '# Allowable Subject Matter', 'Claims 1-3 would be allowable if the 102 rejection is overcome.')).toEqual([])
    expect(
      warnings('# Claim Rejections - 35 USC § 112', 'Claims 1-20 are rejected under 35 U.S.C. 112(a) as failing to comply with the written description requirement.', '# Allowable Subject Matter', 'Claims 1, 9, and 17 contain allowable subject matter.', 'Claims 1-20 are allowed in view of the prior arts of record.'),
    ).toEqual([])
    expect(
      warnings('# Claim Rejections - 35 USC § 112', 'Claims 3-4 are rejected under 35 U.S.C. 112(b) as being indefinite.', '# Allowable Subject Matter', 'Claims 3-4 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.'),
    ).toEqual([])
    expect(
      warnings('# Claim Rejections - 35 USC § 101', 'Claims 1-20 are rejected under 35 U.S.C. 101 because the claimed invention is directed to an abstract idea.', '# Allowable over the Prior Art', 'Claims 1-20 are allowable over the prior art.'),
    ).toEqual([])
  })

  it('flags allowed claims that are also rejected on another ground, or objected to', () => {
    expect(
      warnings('# Double Patenting', 'Claims 1-5 are rejected on the ground of nonstatutory double patenting as being unpatentable over claim 1 of U.S. Patent No. 9,602,818.', '# Allowable Subject Matter', 'Claims 1-5 are allowed.'),
    ).toEqual(['Claims 1–5 are also rejected for double patenting'])
    expect(
      warnings('# Claim Objections', 'Claims 40 and 42 are objected to because of the following informalities: “teh”.', '# Allowable Subject Matter', 'Claims 38-45 are allowed.'),
    ).toEqual(['Claims 40, 42 are also objected to'])
    expect(
      warnings('# Allowable Subject Matter', 'Claims 1-14 are allowed.', 'Claims 10-11 and 13-14 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.'),
    ).toEqual(['Claims 10–11, 13–14 are also objected to as dependent on a rejected base claim'])
  })

  it('does not take a paragraph restating itself, or reasoning, as a contradiction', () => {
    expect(
      warnings(
        '# Allowable Subject Matter',
        'Claim 20 is objected to as being dependent upon a rejected base claim, but would be allowable if rewritten. Claim 20 is allowable over the prior art in view of the evidence.',
        'Claim 19 would be allowable if rewritten. Dependent claim 20 would be allowable for at least the same reason as above.',
      ),
    ).toEqual([])
    expect(findDispositions(doc('Claims 1, 9, and 17 contain allowable subject matter.')).map((d) => [d.kind, d.said])).toEqual([['allowable-if', 'subject matter']])
  })

  it('flags a rejection to overcome that the action does not make', () => {
    expect(
      warnings('# Claim Rejections - 35 USC § 112', 'Claims 1-13 are rejected under 35 U.S.C. 112(a) as failing to comply with the written description requirement.', '# Allowable Subject Matter', 'Claims 2-10 would be allowable if rewritten to overcome the rejection(s) under 35 U.S.C. 112(b).'),
    ).toEqual(['This action makes no § 112(b) rejection of these claims'])
    // One of the claims is enough: examiners lump claims together.
    expect(
      warnings('# Claim Rejections - 35 USC § 112', 'Claims 1 and 7 are rejected under 35 U.S.C. 112(b) as being indefinite.', '# Allowable Subject Matter', 'Claims 1-11 would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b).'),
    ).toEqual([])
  })

  it('while written: nothing about the paragraph being typed, nor from it', () => {
    expect(warnings(...art, '# Allowable Subject Matter', '|Claims 1-10 are allowed.')).toEqual([])
    expect(warnings('# Claim Rejections - 35 USC § 102', '|Claims 1-9 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Nakamura.', '# Allowable Subject Matter', 'Claims 1-10 are allowed.')).toEqual([])
    expect(warnings('# Claim Objections', '|Claims 40 and 42 are objected to because of the following informalities:', '# Allowable Subject Matter', 'Claims 38-45 are allowed.')).toEqual([])
    expect(warnings(...art, '# Allowable Subject Matter', 'Claim [ 1 ] objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.')).toEqual([])
  })
})
