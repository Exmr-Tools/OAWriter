// What each pattern in src/editor/claims/ must and must not match: its examples, as tests. Grouped as the
// files are. A pattern's own comment says what it's for; these say it with sentences.
import { describe, expect, it } from 'vitest'
import { CLAIM_LIST, CLAIM_WORD, PARAGRAPH_START, REPLY_TO_APPLICANT, pattern } from '@/editor/claims/patterns'
import { CLAIM_SUBHEADING, FIGURE_CAPTION } from '@/editor/claims/text'
import { OBJECTION_OR_ALLOWANCE, REJECTION_STATEMENT, STATUTELESS_STATEMENT, UNFILLED_STATEMENT } from '@/editor/claims/statements'
import {
  ALSO_REJECTED,
  AND_MORE_CLAIMS,
  CHART_CLAIM,
  CLAIMS_AS_SUBJECT,
  LEAD_IN_CLAIMS,
  LONE_CLAIM_NUMBER,
  PASTED_CLAIM,
  POINTER_BACK,
  SIMILARLY_CLAIMS,
  VERDICTS,
  namedClaims,
  pastedClaim,
  wordingBasis,
} from '@/editor/claims/discussion'
import { ABOUT_AN_EARLIER_ACTION, DEPENDENCY_REASONING, DISPOSITIONS } from '@/editor/claims/dispositions'
import { ABOUT_A_GROUND, CANCELED, EXAMINED, PENDING, WITHDRAWN } from '@/editor/claims/status'
import { CITES_THE_ART } from '@/editor/claims/findings'

/** A pattern without the g flag, so test() keeps no state between sentences. */
const once = (re: RegExp) => new RegExp(re.source, re.flags.replace('g', ''))

/** The sentences each pattern (or any of a list) must match, and must not; a failure names the sentences. */
function examples(res: RegExp | RegExp[], match: string[], not: string[] = []) {
  const all = (Array.isArray(res) ? res : [res]).map(once)
  const hits = (s: string) => all.some((re) => re.test(s))
  expect(match.filter((s) => !hits(s)), 'should match').toEqual([])
  expect(not.filter(hits), 'should not match').toEqual([])
}

/** The claim lists a pattern (or a list of them) finds in a sentence, as typed. */
const lists = (res: RegExp | RegExp[], s: string) =>
  (Array.isArray(res) ? res : [res]).flatMap((re) => [...s.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))].map((m) => m.groups!.list))

describe('patterns.ts: the shared pieces', () => {
  it('CLAIM_WORD and CLAIM_LIST: the word, and the list as the `list` group', () => {
    const claims = pattern('i')`^${CLAIM_WORD}\s*${CLAIM_LIST}`
    expect(lists(claims, 'Claims 1-3, 5 and 7 are pending')).toEqual(['1-3, 5 and 7'])
    expect(lists(claims, 'Claim(s) 4 through 6')).toEqual(['4 through 6'])
    expect(lists(claims, 'claim s 1-2')).toEqual(['1-2'])
    expect(lists(claims, 'Claims 1-6 14 -15 are rejected')).toEqual(['1-6 14 -15'])
    expect(lists(claims, 'Claim1')).toEqual(['1'])
  })

  it('PARAGRAPH_START: a label and a paragraph number', () => {
    examples(pattern('i')`${PARAGRAPH_START}Claims`, [
      'Claims 1-3',
      '12. Claims 1-3',
      'iv) Claims 1-3',
      'a) Claims 1-3',
      '4.1.2) Claims 1-3',
      'GROUND 20: Claims 1-3',
      'Rejection 2. Claims 1-3',
      'Alice – Claims 1-3',
    ])
  })

  it('REPLY_TO_APPLICANT: a reply to the arguments', () => {
    examples(
      REPLY_TO_APPLICANT,
      ['Applicant argues that Smith does not teach a lever.', "Applicant's further remarks …", 'Applicant respectfully disagrees.', 'These arguments are not persuasive.', 'The claims are patent eligible.'],
      ['Claims 1-3 are rejected under 35 U.S.C. 101.', 'Regarding claim 4, Smith teaches a lever.'],
    )
  })
})

describe('text.ts: headings', () => {
  it('a claim sub-heading and a figure caption are no section headings', () => {
    examples(CLAIM_SUBHEADING, ['Claim 4', 'Independent Claim 1:', 'Claims 2-3'], ['Claim 4 recites a lever.', 'Claim Rejections - 35 USC § 103'])
    examples(FIGURE_CAPTION, ['Figure 3', 'Fig. 2', 'Table 1', 'Drawing 4'], ['Figures show a lever', 'Claim Rejections - 35 USC § 103'])
  })
})

describe('statements.ts: rejection statements', () => {
  it('REJECTION_STATEMENT: claims, "rejected", and a basis', () => {
    examples(
      REJECTION_STATEMENT,
      [
        'Claims 1-3 are rejected under 35 U.S.C. 103 as being unpatentable over Smith.',
        'Claim(s) 1-2, 4-10 is/are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Jones.',
        'Claim1 is rejected under 35 U.S.C. 101 because the claimed invention is directed to an abstract idea.',
        'Claims 1 and dependent claims 2-8 are rejected under 35 U.S.C. 112(b) as being indefinite.',
        'Claim 5 in addition to Claims 1-4 is rejected under 35 U.S.C. 103.',
        'Claims 1-3, as best as can be understood, are rejected under 35 U.S.C. 102.',
        'Claims 1-4 are rejected on the ground of nonstatutory double patenting as being unpatentable over claims 1-4 of U.S. Patent No. 9,000,000.',
        '12. Claims 5 and 6 are rejected under 35 U.S.C. 103 as being unpatentable over Smith in view of Jones.',
        'Claims 1, 3-5, an is/are rejected under 35 U.S.C. 103 as being unpatentable over Smith.',
        'Claims 1-3 stand rejected under 35 U.S.C. 103.',
      ],
      [
        'Claims 2-15 are rejected as being dependent on a rejected claim.',
        'The rejection of claims 1-3 under 35 U.S.C. 103 is withdrawn.',
        'Regarding claim 4, Smith teaches a lever.',
        'Claims 1-3 are rejected.',
      ],
    )
    expect(lists(REJECTION_STATEMENT, 'Claims 1, 3-5, an is/are rejected under 35 U.S.C. 103 over Smith.')).toEqual(['1, 3-5'])
  })

  it('UNFILLED_STATEMENT: claims still the fill-in, or empty', () => {
    examples(UNFILLED_STATEMENT, [
      'Claim [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ].',
      'Claims  is/are rejected under 35 U.S.C. 102 as being anticipated by Smith.',
    ])
  })

  it('STATUTELESS_STATEMENT: the statute left to the heading', () => {
    examples(
      STATUTELESS_STATEMENT,
      ['Claim(s) 1-2, 4-10 is/are rejected.', 'Claims 1-3 are rejected as follows:', 'Claims 1-3 are rejected for the following reasons.'],
      ['Claims 1-3 are rejected under 35 U.S.C. 103 as being unpatentable over Smith.'],
    )
  })

  it('OBJECTION_OR_ALLOWANCE: ends a rejection', () => {
    examples(
      OBJECTION_OR_ALLOWANCE,
      ['Claims 2 and 4 are objected to because of the following informalities:', 'Claim 5 would be allowable if rewritten in independent form.', 'Claims 6-9 are allowed.'],
      ['Claims 1-3 are rejected under 35 U.S.C. 103.'],
    )
  })
})

describe('discussion.ts: what a rejection discussion treats', () => {
  it('the statute a statement-less rejection speaks to', () => {
    expect(wordingBasis('There is insufficient antecedent basis for this limitation in the claim.', '')).toBe('§ 112(b)')
    expect(wordingBasis('The specification lacks written description for the lever.', '')).toBe('§ 112(a)')
    expect(wordingBasis('Claim 4 fails to further limit the subject matter of claim 1.', '')).toBe('§ 112(d)')
    expect(wordingBasis('Claim 3 is directed to an abstract idea.', '')).toBe('§ 101')
    expect(wordingBasis('Smith discloses a lever.', '§ 103')).toBe('§ 103')
    expect(wordingBasis('Smith discloses a lever.', '')).toBeNull()
    // The first that fits, within the heading's statute.
    expect(wordingBasis('The term is indefinite; see the written description.', '§ 112')).toBe('§ 112(b)')
  })

  it('claims named, but not as a parent', () => {
    expect([...namedClaims('Smith discloses the lever of claim 2, and claim 5 depends from claim 1.')]).toEqual([5])
    expect([...namedClaims('There is insufficient antecedent basis in claim 1 for "the lever" in claim 3.')]).toEqual([3])
  })

  it('LEAD_IN_CLAIMS, AND_MORE_CLAIMS, SIMILARLY_CLAIMS: "Regarding claim 4, …"', () => {
    examples(
      LEAD_IN_CLAIMS,
      ['Regarding claim 4, Smith teaches a lever.', 'With respect to independent claims 1 and 12, Smith teaches …', 'As per claim 3, …', 'Re: claim 5 …', '3. Regarding the method claim 7, …'],
      ['Smith teaches the lever of claim 4.'],
    )
    expect(lists(LEAD_IN_CLAIMS, 'Regarding claims 1-3 and 5, Smith teaches …')).toEqual(['1-3 and 5'])
    expect(lists(AND_MORE_CLAIMS, ' (each independent) and Claims 9 and 20 (each dependent), Smith …')).toEqual(['9 and 20'])
    expect(lists(SIMILARLY_CLAIMS, ' (similarly claim 10 and 23), Smith teaches …')).toEqual(['10 and 23'])
  })

  it('CLAIMS_AS_SUBJECT and CHART_CLAIM: claims a paragraph starts with', () => {
    examples(
      CLAIMS_AS_SUBJECT,
      ['Claims 11 and 21 recite a lever.', 'Claim 4: wherein the lever is red.', 'Dependent claim 6 further requires a knob.', 'Claim 7.'],
      ['Smith teaches claim 4.', 'Claims 1-3 under the statute …'],
    )
    examples(CHART_CLAIM, ['Claim 2: wherein the lever is red.'], ['Claim 2 recites a lever.'])
  })

  it('PASTED_CLAIM and LONE_CLAIM_NUMBER: a claim pasted into the discussion', () => {
    examples(PASTED_CLAIM, ['14. The method of claim 8, wherein the lever is red.', '1. A widget comprising a lever.', '3. The widget as recited in claim 1, …'], ['The method of claim 8, wherein …'])
    expect(pastedClaim('14. The method of claim 8, wherein the lever is red.')).toBe(14)
    // A parent is a lower number: "3. … of claim 8" is no pasted claim.
    expect(pastedClaim('3. The method of claim 8, wherein the lever is red.')).toBeNull()
    examples(LONE_CLAIM_NUMBER, ['40.', '7)', ' 12 '], ['40. A widget', 'Claim 40'])
  })

  it('VERDICTS, ALSO_REJECTED, POINTER_BACK', () => {
    examples(VERDICTS, ['Claims 2-4 are therefore unpatentable over Smith.', 'Smith anticipates claim 5.', 'Claim 6 is subject to the same rejection.'], ['Claims 2-4 are allowed.'])
    examples(ALSO_REJECTED, ['Dependent claims 2-15 are also rejected for the reasons above.', 'Claim 6 is similarly rejected.'], ['Claim 6 is objected to.'])
    examples(POINTER_BACK, ['Claim 1 is taught as above.', 'Claims 1-3 have been addressed above.', 'Claim 2 was rejected previously.'], ['Claim 1 is taught by Smith.'])
  })
})

describe('dispositions.ts: objections and allowable claims', () => {
  const kindOf = (s: string) => DISPOSITIONS.find(([, re]) => re.test(s))?.[0] ?? null

  it('DISPOSITIONS: the first kind that fits', () => {
    expect(kindOf('Claims 9 and 16 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten in independent form.')).toBe('allowable')
    expect(kindOf('Claims 2 and 4 are objected to because of the following informalities:')).toBe('objected')
    expect(kindOf('Claims 1-11 would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b).')).toBe('allowable-if')
    expect(kindOf('Claims 6-9 are allowed.')).toBe('allowed')
    expect(kindOf('Claims 16-18 are allowable.')).toBe('allowed')
    expect(kindOf('Claims 1, 9, and 17 contain allowable subject matter.')).toBe('allowable-if')
    expect(kindOf('However, dependent claim [ 1 ] is objected to because of the following informalities:')).toBe('objected')
    expect(kindOf('Claims 1-3 are rejected under 35 U.S.C. 103.')).toBeNull()
  })

  it('DEPENDENCY_REASONING: reasoning, not a disposition', () => {
    examples(
      DEPENDENCY_REASONING,
      ['Claim 5 is allowable as it depends from allowed claim 4.', 'Claims 2-15 would be allowable because they depend on claim 1.', 'Claims 3-4 are allowed for the same reasons.'],
      ['Claims 9 and 16 are objected to as being dependent upon a rejected base claim, but would be allowable if rewritten in independent form.'],
    )
  })

  it('ABOUT_AN_EARLIER_ACTION: not this action', () => {
    examples(
      ABOUT_AN_EARLIER_ACTION,
      ['The objection to claim 7 is withdrawn.', 'Claim 9 was objected to in the prior action.', 'Examiner withdraws the previous claim objections.'],
      ['Claim 9 depends from a withdrawn claim.', 'Claim 9 is objected to because of the following informalities:'],
    )
  })
})

describe('status.ts: pending, canceled and withdrawn', () => {
  it('PENDING and EXAMINED', () => {
    expect(lists(PENDING, 'Claims 1-20 are pending.')).toEqual(['1-20'])
    expect(lists(PENDING, 'Claims 1 and 4-6 remain pending in the application.')).toEqual(['1 and 4-6'])
    expect(lists(PENDING, 'Claims (1-4) are presented for examination.')).toEqual(['1-4'])
    expect(lists(PENDING, 'Claims 19-47 were pending.')).toEqual([])
    expect(lists(EXAMINED, 'Claims 1-14 are under examination.')).toEqual(['1-14'])
    expect(lists(EXAMINED, 'Claims 1-3 have been examined on the merits.')).toEqual(['1-3'])
  })

  it('CANCELED: the list right before its verb', () => {
    expect(lists(CANCELED, 'Claims 2 and 3 have been canceled.')).toEqual(['2 and 3'])
    expect(lists(CANCELED, 'Claim 6 is cancelled.')).toEqual(['6'])
    expect(lists(CANCELED, 'Applicant canceled claims 2 and 3.')).toEqual(['2 and 3'])
    expect(lists(CANCELED, 'This action notes the cancellation of claim 4.')).toEqual(['4'])
    expect(lists(CANCELED, 'Applicant amended claims 1-5 and 9, canceled claim 6, and added claim 13.')).toEqual(['6'])
  })

  it('WITHDRAWN', () => {
    expect(lists(WITHDRAWN, 'Claims 11-20 are withdrawn from further consideration.')).toEqual(['11-20'])
    expect(lists(WITHDRAWN, 'Claims 1-20 are pending, with claims 1-15 being previously withdrawn.')).toEqual(['1-15'])
    expect(lists(WITHDRAWN, 'Group II: claims 11, 13-18 and 21, drawn to a method, is withdrawn.')).toEqual(['11, 13-18 and 21'])
    // Rejoined, not withdrawn.
    expect(lists(WITHDRAWN, 'Claims 28-46, previously withdrawn from consideration, require all the limitations of an allowable claim.')).toEqual([])
  })

  it('ABOUT_A_GROUND: a withdrawn rejection, objection or allowability, not withdrawn claims', () => {
    examples(ABOUT_A_GROUND, ['The rejection of ', 'The 35 USC 112(b) of ', 'The indicated allowability of ', 'The objection to '], ['Claims ', 'Group II: '])
  })
})

describe('findings.ts: to-dos', () => {
  it('CITES_THE_ART: a pasted claim mapped to the art', () => {
    examples(
      CITES_THE_ART,
      ['a lever (Smith, 14)', 'a knob [see fig. 3]', 'col. 4, lines 5-9', 'para. [0012]', 'Fig. 2 shows a lever', 'Smith teaches a lever', '(C1-C6 alkyl)'],
      ['14. The method of claim 8, wherein the lever is red.'],
    )
  })
})
