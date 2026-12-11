// The checks behind the panels' notices, grouped by the kind of notice each raises (src/editor/notices.ts:
// mistake, contradiction, to do). They take what the readers found (rejections.ts, dispositions.ts,
// status.ts) and say what's wrong or not done yet; wording.ts says it in words.
//
// The live rule for a document being written holds throughout: nothing is flagged about the paragraph
// the caret is in, nor from it (a claim number there may be half typed).
import { addAll, sorted } from '@/editor/claims/numbers'
import { clean, type ClaimBlock } from '@/editor/claims/text'
import { pattern } from '@/editor/claims/patterns'
import { groundBasis, priorArtOf, sameBasis } from '@/editor/claims/statements'
import { pastedClaim } from '@/editor/claims/discussion'
import { conflictSentence, under } from '@/editor/claims/wording'
import type { Claims, RawGround, RawUnstated, Unstated } from '@/editor/claims/rejections'
import type { Disposition } from '@/editor/claims/dispositions'

// ─── Mistakes ─────────────────────────────────────────────────────────────────────────────────────

/** NOTICE_KIND.unlisted: claims the discussion treats (`body`) that the statement doesn't list. */
export function unlistedIn(g: RawGround, body: Set<number>): number[] {
  return g.summary ? sorted([...body].filter((n) => !g.summary!.has(n))) : []
}

/**
 * NOTICE_KIND.unstated: rejections made with no statement, one per section and statute, without the
 * claims a statement in that section covers (a § 101 analysis often comes before its statement). None
 * in a section whose statement isn't filled in yet (its claims are unknown).
 */
export function statementless(raw: { grounds: RawGround[]; unstated: RawUnstated[] }, blocks: ClaimBlock[], caret: number | null): Unstated[] {
  const covered = (section: number, basis: string, n: number) =>
    raw.grounds.some((g) => g.section === section && g.summary?.has(n) && sameBasis(groundBasis(g, blocks), basis))
  const unfilled = new Set(raw.grounds.filter((g) => !g.summary).map((g) => g.section))
  const groups = new Map<string, Unstated & { set: Set<number> }>()
  for (const d of raw.unstated) {
    if (d.index === caret || unfilled.has(d.section)) continue
    const claims = [...d.claims].filter((n) => !covered(d.section, d.basis, n))
    if (!claims.length) continue
    const key = `${d.section} ${d.basis}`
    const u = groups.get(key) ?? { section: d.section, at: d.index, claims: [], basis: d.basis, set: new Set<number>() }
    addAll(u.set, claims)
    groups.set(key, u)
  }
  return [...groups.values()].map(({ set, ...u }) => ({ ...u, claims: sorted(set) }))
}

// ─── Contradictions ───────────────────────────────────────────────────────────────────────────────

/**
 * NOTICE_KIND.conflict: what an objection or allowance contradicts.
 * kind 'also': the claims are also `what` ("rejected under § 102", "objected to");
 * kind 'none': the action makes no `what` rejection ("§ 112(b)") of any of them.
 */
export interface Conflict {
  kind: 'also' | 'none'
  claims: number[]
  what: string
}

const isArt = (basis: string) => /^§ 10[23]/.test(basis)
/** Whether a rejection's basis is the statute an allowable-if paragraph names ("§ 112(b)", "double patenting"). */
function names(statute: string, basis: string): boolean {
  if (statute === 'double patenting') return /double/i.test(basis)
  if (statute.startsWith('§ 112')) return basis.startsWith(statute) || basis === '§ 112' || (statute === '§ 112' && basis.startsWith('§ 112'))
  return basis.startsWith(statute)
}

/**
 * What each objection or allowance contradicts:
 * - allowable (7.43), allowable once a rejection is overcome, or allowed, yet rejected over the art
 *   (unless the paragraph names that rejection: "allowable once the 102 rejection is overcome");
 * - allowed, yet rejected on any other ground ("allowed over the prior art" only minds the art), or
 *   objected to;
 * - allowable once a rejection is overcome that the action doesn't make of any of its claims.
 * An objection for informalities stands beside any rejection. Nothing about the caret's paragraph, nor
 * from it (its rejections are left out of `claims` already).
 */
export function dispositionConflicts(claims: Claims, dispositions: Disposition[], caret: number | null = null): Conflict[][] {
  const rejected = new Map<number, Set<string>>()
  const reject = (c: number, basis: string) => (rejected.get(c) ?? rejected.set(c, new Set()).get(c)!).add(basis)
  // A statement being typed is read as far as it goes (findClaims): not enough to contradict anything yet.
  for (const g of claims.grounds) if (g.statement !== caret) for (const c of g.claims) reject(c, g.basis)
  for (const u of claims.unstated) for (const c of u.claims) reject(c, u.basis)
  const objections = dispositions.filter((d) => d.at !== caret && (d.kind === 'objected' || d.kind === 'allowable'))

  return dispositions.map((d) => {
    if (d.at === caret || !d.claims || d.kind === 'objected') return []
    const out: Conflict[] = []
    const overcome = d.overcome ? d.overcome.split(', ') : []
    // Which rejections contradict it: a basis, and its claims.
    const minds = (basis: string) => {
      if (d.kind === 'allowed') return !d.overArt || isArt(basis)
      return isArt(basis) && !overcome.some((s) => names(s, basis))
    }
    const byBasis = new Map<string, number[]>()
    for (const c of d.claims) for (const b of rejected.get(c) ?? []) if (minds(b)) (byBasis.get(b) ?? byBasis.set(b, []).get(b)!).push(c)
    for (const [b, cs] of byBasis) out.push({ kind: 'also', claims: cs, what: `rejected ${under(b)}`.trim() })
    if (d.kind === 'allowed') {
      // Not from its own paragraph: "Claim 20 is objected to as being dependent … Claim 20 is allowable over
      // the prior art …" restates the 7.43.
      const objected = (kind: Disposition['kind'], c: number) => objections.some((o) => o.at !== d.at && o.kind === kind && o.claims?.includes(c))
      for (const kind of ['allowable', 'objected'] as const) {
        const cs = d.claims.filter((c) => objected(kind, c) && (kind === 'allowable' || !objected('allowable', c)))
        if (cs.length) out.push({ kind: 'also', claims: cs, what: `objected to${kind === 'allowable' ? ' as dependent on a rejected base claim' : ''}` })
      }
    }
    for (const s of overcome) {
      if (!d.claims.some((c) => [...(rejected.get(c) ?? [])].some((b) => names(s, b)))) out.push({ kind: 'none', claims: d.claims, what: s })
    }
    return out
  })
}

/** The Outline's notices for each objection or allowance: "Claims 8–9 are also rejected under § 102". */
export function dispositionWarnings(claims: Claims, dispositions: Disposition[], caret: number | null = null): string[][] {
  return dispositionConflicts(claims, dispositions, caret).map((cs) => cs.map(conflictSentence))
}

/** What a claim's status (canceled or withdrawn) can be contradicted by: the kinds of its other dispositions, and where. */
interface Acted {
  kind: 'rejected' | Disposition['kind'] | 'canceled' | 'withdrawn'
  at: number
  /** A rejection that only its discussion gives the claim (a mistake of its own, not an act on it). */
  unlisted: boolean
}

/**
 * NOTICE_KIND.actedOnAfterAll: what a canceled or withdrawn claim is all the same, in order: "rejected",
 * "objected to", "allowed". A statement must list it, or an objection or allowance name it: not a
 * rejection only its discussion treats ("claims 1-15" in passing). Nothing from the caret's paragraph,
 * and nothing when the cancellation itself is there (`at`).
 */
export function actedOnAfterAll(dispositions: Acted[], at: number, caret: number | null): ('rejected' | 'objected to' | 'allowed')[] {
  if (at === caret) return []
  const acted = dispositions.filter((d) => d.at !== caret && d.kind !== 'canceled' && d.kind !== 'withdrawn' && !d.unlisted)
  return [...new Set(acted.map((d) => (d.kind === 'rejected' ? 'rejected' : d.kind === 'objected' || d.kind === 'allowable' ? 'objected to' : 'allowed')))]
}

// ─── To do ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Signs that a pasted claim has been mapped to the art. Claim language with a number in parentheses
 * ("(C1-C6 alkyl)") counts too: a claim missed here is one not listed, never a false "not written up".
 */
export const CITES_THE_ART = pattern('i')`
    [([] [^)\]]* (?:\d|\bsee\b|\bfig|\bcol|\bpara|¶|\bpage|\bp\.) [^)\]]* [)\]]     # "(Smith, 14)", "[see fig. 2]"
  | \bcol(?:umn)?s?\.?\s*\d                                                     # "col. 4"
  | ¶
  | \bpara(?:graph)?s?\.?\s*\[?\d                                               # "para. [0012]"
  | \bfig(?:ure)?s?\.?\s*\d                                                      # "fig. 3"
  | \b(?:teach(?:es|ing)?|disclos(?:es|ing)|shows?|showing|discussed|taught|disclosed)\b
`

/**
 * NOTICE_KIND.unwritten: pasted claims not written up yet, in one rejection's discussion. Not in a
 * double patenting rejection (its chart pastes claims side by side), and not the paragraph the caret is in.
 */
export function unwrittenIn(g: RawGround, blocks: ClaimBlock[], caret: number | null): { claims: number[]; at: number } {
  if (/double patenting/i.test(g.text)) return { claims: [], at: -1 }
  const names = priorArtOf(g.text).split(', ').filter(Boolean)
  const cites = (t: string) => CITES_THE_ART.test(t) || names.some((n) => t.includes(n))
  const body = g.body.filter((d) => d.index >= 0).map((d) => ({ index: d.index, text: clean(blocks[d.index].text) }))
  const claims: number[] = []
  let at = -1
  body.forEach((d, k) => {
    const n = pastedClaim(d.text)
    if (n === null || d.index === caret || cites(d.text)) return
    // Discussion after it, before the next pasted claim.
    for (const e of body.slice(k + 1)) {
      if (pastedClaim(e.text) !== null) break
      if (e.index !== caret) return
    }
    claims.push(n)
    if (at < 0) at = d.index
  })
  return { claims: sorted(new Set(claims)), at }
}

/** NOTICE_KIND.undisposed: a claim the action lists (or the caller knows) with nothing done with it yet. */
export const undisposed = (entry: { dispositions: unknown[] }) => entry.dispositions.length === 0

// NOTICE_KIND.pendingUnstated: no status sentence (ClaimStatus.pending is null).
