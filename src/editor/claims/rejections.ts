// The claims each rejection treats, read from the document's text alone: the Outline's rows under a
// rejection heading. Ported from a prototype checked against 1,000 real office actions (see
// docs/outline-claims.md); keep the patterns in step with it.
//
// A rejection ("ground") starts at a statement paragraph, "Claim(s) … rejected under 35 U.S.C. 103 …"
// or "… on the ground of … double patenting" (statements.ts), and runs to the next statement, objection
// or section heading. The statement lists claims (the summary); the paragraphs after it treat claims (the
// body, discussion.ts). The body is the ground truth: a claim it rejects that the statement leaves out is
// flagged (findings.ts).
import { addAll, expand, sorted } from '@/editor/claims/numbers'
import { CLAIM_WORD, REPLY_TO_APPLICANT, pattern } from '@/editor/claims/patterns'
import { clean, startsSection, type ClaimBlock } from '@/editor/claims/text'
import {
  OBJECTION_OR_ALLOWANCE,
  REJECTION_STATEMENT,
  STATUTELESS_STATEMENT,
  UNFILLED_STATEMENT,
  basisOf,
  groundBasis,
  priorArtOf,
} from '@/editor/claims/statements'
import { LEAD_IN_CLAIMS, LONE_CLAIM_NUMBER, namedClaims, treated, wordingBasis } from '@/editor/claims/discussion'
import { statementless, unlistedIn, unwrittenIn } from '@/editor/claims/findings'

export interface Ground {
  /** The statement's block index. */
  statement: number
  /** The section heading's block index; -1 when there is none above the statement. */
  section: number
  /** The statement, one line. */
  text: string
  /** "§ 103", "§ 112(b)", "Double patenting", … ('' when the statement names none we know). */
  basis: string
  /** The prior art, shortened: "Smith, Jones" ('' when none). */
  over: string
  /** The claims the statement lists; null while its claims are a fill-in's "[ 1 ]". */
  summary: number[] | null
  /** The claims the rejection covers: the statement's and those its discussion treats. */
  claims: number[]
  /** Claims the discussion treats that the statement doesn't list. */
  unlisted: number[]
  /**
   * Claims pasted under the statement ("12. The widget of claim 11, …") and not written up yet: no
   * citation in the claim's paragraph and no discussion after it before the next pasted claim.
   */
  unwritten: number[]
  /** The first of those claims' paragraphs; -1 when there is none. */
  unwrittenAt: number
}

/**
 * A rejection with no statement: discussion under a rejection heading before any statement
 * ("Regarding claim 4, Smith teaches …", or § 112(b) wording such as 7.34.05's "Claim 7 recites the
 * limitation … insufficient antecedent basis", which OACS says must follow a 7.34.01 statement).
 */
export interface Unstated {
  section: number
  /** The first paragraph that treats a claim. */
  at: number
  claims: number[]
  /** "§ 112(b)" for § 112(b) wording, else the heading's ("§ 103"), or ''. */
  basis: string
}

export interface Claims {
  grounds: Ground[]
  unstated: Unstated[]
}

/** One paragraph of a rejection's discussion, and the claims it treats. */
export interface Discussed {
  index: number
  claims: Set<number>
}

/** A rejection as the text reads, before the live rules. */
export interface RawGround {
  statement: number
  section: number
  text: string
  summary: Set<number> | null
  body: Discussed[]
}

/** Discussion under a rejection heading before any statement. */
export type RawUnstated = Discussed & { section: number; basis: string }

/** A rejection section's heading: its discussion should sit under a rejection statement. */
export const REJECTION_SECTION = /rejection|double patenting/i
/** But not a reply's: "Response to Arguments", "Rejections withdrawn". */
export const RESPONSE_SECTION = /response|argument|remarks|withdrawn/i
/** A parenthetical that names claims: "(and claims 2-12 at least due to dependency …)". */
const NAMES_CLAIMS = pattern('i')`${CLAIM_WORD}`

/** Every rejection in the document, and discussion under a rejection heading before any statement. */
export function scan(blocks: ClaimBlock[]): { grounds: RawGround[]; unstated: RawUnstated[] } {
  const grounds: RawGround[] = []
  const unstated: RawUnstated[] = []
  let cur: RawGround | null = null
  let section = -1
  // Under a rejection heading, before its first statement or objection.
  let open = false
  let pendingLone: number | null = null
  let headingBasis = ''

  blocks.forEach((b, index) => {
    const t = clean(b.text)
    if (!t) return
    if (startsSection(b, t)) {
      cur = null
      section = index
      open = REJECTION_SECTION.test(t) && !RESPONSE_SECTION.test(t)
      headingBasis = open ? basisOf(t) : ''
      pendingLone = null
      return
    }
    // A statute-less statement only as a section's first (not a repeat inside a rejection's discussion).
    const m = REJECTION_STATEMENT.exec(t) ?? (open && headingBasis ? STATUTELESS_STATEMENT.exec(t) : null)
    if (m || UNFILLED_STATEMENT.test(t)) {
      let summary: Set<number> | null = null
      if (m) {
        summary = expand(m.groups!.list)
        addAll(summary, expand(m.groups!.alt ?? ''))
        // "Claim 1 (and claims 2-12 at least due to dependency …) is rejected"
        const paren = m.groups!.paren
        if (paren && NAMES_CLAIMS.test(paren)) addAll(summary, expand(paren))
      }
      cur = { statement: index, section, text: t, summary, body: [] }
      grounds.push(cur)
      open = false
      return
    }
    if (OBJECTION_OR_ALLOWANCE.test(t)) {
      cur = null
      open = false
      return
    }
    const g = cur as RawGround | null
    if (g) {
      g.body.push({ index, claims: treated(t, /double patenting/i.test(g.text), pendingLone) })
      const lone = LONE_CLAIM_NUMBER.exec(t)
      pendingLone = lone ? Number(lone.groups!.n) : null
    } else if (open) {
      // A lead-in ("Regarding claim 4, Smith teaches …"), or a paragraph in its statute's wording that
      // names claims: "Claim 7 recites the limitation … insufficient antecedent basis" (§ 112(b)), "Claim 3
      // is directed to an abstract idea" (§ 101), "Smith discloses the lever of claim 2" under § 102.
      // findClaims drops the claims a statement in the same section covers (a § 101 analysis often
      // comes before its statement).
      // A reply to arguments under a rejection-like sub-heading ("35 U.S.C. 103 Rejections:" inside
      // Response to Arguments): the section is a reply, not a rejection.
      if (REPLY_TO_APPLICANT.test(t)) {
        open = false
        return
      }
      const basis = wordingBasis(t, headingBasis)
      if (LEAD_IN_CLAIMS.test(t)) unstated.push({ index, claims: treated(t, false, null), section, basis: basis ?? headingBasis })
      else if (basis) {
        const claims = namedClaims(t)
        if (claims.size) unstated.push({ index, claims, section, basis })
      }
    }
  })

  // Back-to-back statements: the first one's discussion may follow the second statement.
  for (let k = 0; k + 1 < grounds.length; k++) {
    const [a, b] = [grounds[k], grounds[k + 1]]
    if (a.body.length || a.section !== b.section || !a.summary || !b.summary) continue
    const moved = new Set<number>()
    for (const d of b.body) for (const n of d.claims) if (a.summary.has(n) && !b.summary.has(n)) moved.add(n)
    if (!moved.size) continue
    a.body.push({ index: -1, claims: moved })
    for (const d of b.body) for (const n of moved) d.claims.delete(n)
  }
  return { grounds, unstated }
}

/** The claims a rejection's discussion treats, but not from the paragraph the caret is in. */
function discussedClaims(g: RawGround, caret: number | null): Set<number> {
  const body = new Set<number>()
  for (const d of g.body) if (d.index !== caret) addAll(body, d.claims)
  return body
}

/**
 * The rejections, with the live rule for a document being written: nothing is read from the
 * paragraph the caret is in (a claim number may be half typed). The statement is read as typed, so a
 * flag stays while the examiner fixes the statement and clears once it lists the claim.
 * `caret`: the caret's block index, or null.
 */
export function findClaims(blocks: ClaimBlock[], caret: number | null = null): Claims {
  const raw = scan(blocks)
  const grounds = raw.grounds.map((g): Ground => {
    const body = discussedClaims(g, caret)
    const summary = g.summary ? sorted(g.summary) : null
    const unwritten = unwrittenIn(g, blocks, caret)
    return {
      statement: g.statement,
      section: g.section,
      text: g.text,
      basis: groundBasis(g, blocks),
      over: priorArtOf(g.text),
      summary,
      claims: sorted(new Set([...(summary ?? []), ...body])),
      unlisted: unlistedIn(g, body),
      unwritten: unwritten.claims,
      unwrittenAt: unwritten.at,
    }
  })
  return { grounds, unstated: statementless(raw, blocks, caret) }
}
