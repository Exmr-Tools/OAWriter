import { describe, expect, it } from 'vitest'
import { buildClaimList } from '@/editor/claimList'
import { findClaimStatus, statusLine, type ClaimBlock } from '@/editor/claims'

/** Lines of a document; "# " marks a heading, "|" the paragraph the caret is in. */
const doc = (...lines: string[]): ClaimBlock[] =>
  lines.map((l) => (l.startsWith('# ') ? { text: l.slice(2), heading: true } : { text: l.replace(/^\|/, ''), heading: false }))
const caretOf = (lines: string[]) => {
  const i = lines.findIndex((l) => l.startsWith('|'))
  return i >= 0 ? i : null
}
const status = (...lines: string[]) => {
  const s = findClaimStatus(doc(...lines))
  return { pending: s.pending, at: s.pendingAt, canceled: [...s.canceled.keys()].sort((a, b) => a - b), withdrawn: [...s.withdrawn.keys()].sort((a, b) => a - b) }
}
/** Each claim: [claim, its dispositions' labels (with mistakes and warnings), undisposed]. */
const list = (...lines: string[]) =>
  buildClaimList(doc(...lines), caretOf(lines)).claims.map((e) => [
    e.claim,
    e.dispositions.map((d) => [d.label, ...d.mistakes, ...d.warnings].join(', ')),
    e.undisposed,
  ])

describe('the status sentence', () => {
  it('reads the pending claims and where they are said', () => {
    expect(status('# Status of Claims', 'Claims 1-20 are pending.')).toEqual({ pending: [...Array(20)].map((_, i) => i + 1), at: 1, canceled: [], withdrawn: [] })
    expect(status('Claims 1 and 4-6 remain pending in the application.').pending).toEqual([1, 4, 5, 6])
    expect(status('Claims (1-4) are presented for examination.').pending).toEqual([1, 2, 3, 4])
    expect(status('Claims 1-3 are currently pending and have been examined.').pending).toEqual([1, 2, 3])
    expect(status('This action is not about claims.').pending).toBeNull()
  })

  it('skips history, and reads canceled and withdrawn claims', () => {
    const s = status(
      'Claims 19, 21 and 31-47 were pending. Claims 19, 21, 31-42 and new claim 48 are pending.',
      'Claims 43-44 and 47 are canceled.',
      'In the response, the Applicant amended claim 1 and canceled claims 2 and 3.',
      'Claims 11-20 are withdrawn from further consideration pursuant to 37 CFR 1.142(b).',
    )
    expect(s.pending).toEqual([19, 21, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 48])
    expect(s.canceled).toEqual([2, 3, 43, 44, 47])
    expect(s.withdrawn).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
  })

  it('reads the other ways claims are withdrawn, but not a withdrawn rejection', () => {
    expect(status('Claims 1-5 are pending, with claims 4-5 withdrawn.').withdrawn).toEqual([4, 5])
    expect(status('Claims 1-5 are currently pending with claims 4-5 being previously withdrawn.').withdrawn).toEqual([4, 5])
    // Rejoined, not withdrawn.
    expect(status('Claims 28-30, previously withdrawn from consideration, require all the limitations of an allowable claim.').withdrawn).toEqual([])
    // Amended, not canceled.
    expect(status('Applicant amended claims 1-5 and 9, canceled claim 6, and added claim 13.').canceled).toEqual([6])
    expect(status('Group II: claims 11 and 13, drawn to a method of treating, is withdrawn from further consideration.').withdrawn).toEqual([11, 13])
    expect(status('Claims 1-22 are pending and claims 1-14 are under examination.').withdrawn).toEqual([15, 16, 17, 18, 19, 20, 21, 22])
    expect(
      status(
        'The rejection of claims 1-3 under 35 U.S.C. 102 is withdrawn.',
        'The objection to claim 7 is withdrawn.',
        'The 35 USC 112(b) of claim 20 has been withdrawn.',
        'The indicated allowability of claim 18 is withdrawn in view of the newly discovered reference.',
      ).withdrawn,
    ).toEqual([])
  })

  it('says it in one line', () => {
    const s = findClaimStatus(doc('Claims 1-20 are pending. Claims 2-3 are canceled. Claims 11-15 are withdrawn.'))
    expect(statusLine(s)).toBe('Claims 1–20 pending · 11–15 withdrawn · 2–3 canceled')
    expect(statusLine(findClaimStatus(doc('No status.')))).toBeNull()
  })
})

describe('each claim', () => {
  const action = [
    'Claims 1-5 are pending. Claim 6 has been canceled.',
    '# Claim Rejections - 35 USC § 102',
    'Claims 1-2 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith (US 1,234,567).',
    '# Claim Objections',
    'Claim 3 is objected to because of the following informalities: “teh”.',
    '# Allowable Subject Matter',
    'Claim 3 is objected to as being dependent upon a rejected base claim, but would be allowable if rewritten.',
  ]

  it('lists every claim in order with what the action does with it, and the ones it does nothing with yet', () => {
    expect(list(...action)).toEqual([
      [1, ['Rejected under § 102 over Smith'], false],
      [2, ['Rejected under § 102 over Smith'], false],
      [3, ['Objected to', 'Allowable if rewritten'], false],
      [4, [], true],
      [5, [], true],
      [6, ['Canceled'], false],
    ])
  })

  it('goes to the paragraph that says it', () => {
    const c = buildClaimList(doc(...action)).claims
    expect(c.find((e) => e.claim === 1)!.dispositions[0].at).toBe(2)
    expect(c.find((e) => e.claim === 6)!.dispositions[0].at).toBe(0)
  })

  it('flags a canceled or withdrawn claim the action still acts on, and the contradictions of the Outline', () => {
    expect(
      list(
        'Claims 1-5 are pending. Claim 6 has been canceled. Claim 5 is withdrawn from further consideration.',
        '# Claim Rejections - 35 USC § 102',
        'Claims 1-2, 5 and 6 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.',
        '# Allowable Subject Matter',
        'Claims 2-4 are allowed.',
      ),
    ).toEqual([
      [1, ['Rejected under § 102 over Smith'], false],
      [2, ['Rejected under § 102 over Smith', 'Allowed, but also rejected under § 102'], false],
      [3, ['Allowed'], false],
      [4, ['Allowed'], false],
      [5, ['Withdrawn, but also rejected', 'Rejected under § 102 over Smith'], false],
      [6, ['Canceled, but also rejected', 'Rejected under § 102 over Smith'], false],
    ])
  })

  it('does not flag a canceled claim only a rejection\'s discussion mentions', () => {
    expect(
      list(
        'Claims 1-4 are pending. Claim 3 has been canceled.',
        '# Claim Rejections - 35 USC § 102',
        'Claims 1, 2 and 4 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.',
        'Regarding claims 1-4, Smith teaches a lever.',
      )[2],
    ).toEqual([3, ['Canceled', 'Rejected under § 102 over Smith, but not listed in the statement'], false])
  })

  it('flags a claim a rejection discusses but its statement does not list, as the Outline does', () => {
    const lines = [
      'Claims 1-4 are pending.',
      '# Claim Rejections - 35 USC § 103',
      'Claims 1-3 are rejected under 35 U.S.C. 103 as being unpatentable over Smith.',
      'Regarding claim 4, Smith teaches a lever.',
    ]
    expect(list(...lines)[3]).toEqual([4, ['Rejected under § 103 over Smith, but not listed in the statement'], false])
    expect(list(...lines)[0]).toEqual([1, ['Rejected under § 103 over Smith'], false])
    // Not while the discussion is being typed.
    expect(list(...lines.slice(0, 3), '|Regarding claim 4, Smith teaches a lever.')[3]).toEqual([4, [], true])
  })

  it('without a status sentence: the claims the action mentions', () => {
    expect(list('# Claim Objections', 'Claims 2 and 4 are objected to because of the following informalities:')).toEqual([
      [2, ['Objected to'], false],
      [4, ['Objected to'], false],
    ])
    // The caller can add the claims it knows of.
    expect(buildClaimList(doc('Claim 2 is allowed.'), null, [1, 2, 3]).claims.map((e) => [e.claim, e.undisposed])).toEqual([
      [1, true],
      [2, false],
      [3, true],
    ])
  })

  it('while written: nothing flagged about the paragraph being typed, nor from it', () => {
    // The cancellation being typed: not yet a contradiction.
    expect(list('Claims 1-2 are pending.', '|Claim 2 has been canceled.', '# Claim Rejections - 35 USC § 102', 'Claims 1-2 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')[1]).toEqual([
      2,
      ['Canceled', 'Rejected under § 102 over Smith'],
      false,
    ])
    // The rejection statement being typed: listed as far as it goes (as in the Outline), but no warning from it yet.
    expect(list('Claims 1-2 are pending. Claim 2 has been canceled.', '# Claim Rejections - 35 USC § 102', '|Claims 1-2 are rejected under 35 U.S.C. 102(a)(1) as being anticipated by Smith.')[1]).toEqual([
      2,
      ['Canceled', 'Rejected under § 102 over Smith'],
      false,
    ])
  })
})
