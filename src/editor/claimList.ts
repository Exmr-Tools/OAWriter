// The Claims tab: every claim in order, with what the action does with it. Read from the document's text
// alone, like the Outline (src/editor/claims/): the claims a status sentence calls pending ("Claims 1-20
// are pending"), canceled or withdrawn, and the rejections, objections and allowances naming them. Design
// and checks: docs/outline-claims.md.
//
// Later the claims will come from the application itself (a claim tree, with dependency): `ClaimEntry`
// keeps a place for the parent claim, and `buildClaimList` takes the claims to list from its caller.
import { findClaims } from '@/editor/claims/rejections'
import { findDispositions, type Disposition } from '@/editor/claims/dispositions'
import { findClaimStatus, type ClaimStatus } from '@/editor/claims/status'
import { actedOnAfterAll, dispositionConflicts, undisposed } from '@/editor/claims/findings'
import {
  UNLISTED_CLAUSE,
  actedOnClause,
  conflictClause,
  dispositionWhat,
  rejectedStatus,
  sentenceCase,
  statementlessStatus,
} from '@/editor/claims/wording'
import type { ClaimBlock } from '@/editor/claims/text'

/** One thing the action does with a claim, and where. */
export interface ClaimDisposition {
  kind: 'rejected' | Disposition['kind'] | 'canceled' | 'withdrawn'
  /** "Rejected under § 102 over Smith", "Objected to", "Canceled". */
  label: string
  /** The paragraph to go to. */
  at: number
  /** What it contradicts: "rejected under § 102", or "the action makes no § 112(b) rejection". */
  warnings: string[]
  /**
   * What's wrong with it: "but not listed in the statement", a rejection whose discussion treats the
   * claim but whose statement doesn't list it (the Outline's "discussed but not listed").
   */
  mistakes: string[]
}

export interface ClaimEntry {
  claim: number
  /** The claim it depends from, once the claims come with their tree; null for now. */
  parent: number | null
  dispositions: ClaimDisposition[]
  /** Pending (or listed by the caller) but with no rejection, objection, allowance, cancellation or withdrawal yet. */
  undisposed: boolean
}

export interface ClaimList {
  status: ClaimStatus
  claims: ClaimEntry[]
}

/**
 * Every claim the action mentions (and every pending claim), in order, with what it does with each. The
 * caret's paragraph is read as typed, as in the Outline; nothing is flagged about it or from it.
 * `known`: the claims to list besides these (later, the application's own).
 */
export function buildClaimList(blocks: ClaimBlock[], caret: number | null = null, known: number[] = []): ClaimList {
  const status = findClaimStatus(blocks)
  const found = findClaims(blocks, caret)
  const dispositions = findDispositions(blocks)
  const conflicts = dispositionConflicts(found, dispositions, caret)

  const entries = new Map<number, ClaimEntry>()
  const entry = (claim: number) => {
    let e = entries.get(claim)
    if (!e) entries.set(claim, (e = { claim, parent: null, dispositions: [], undisposed: false }))
    return e
  }
  for (const c of [...(status.pending ?? []), ...known]) entry(c)

  for (const g of found.grounds) {
    const label = rejectedStatus(g)
    for (const c of g.claims)
      entry(c).dispositions.push({ kind: 'rejected', label, at: g.statement, warnings: [], mistakes: g.unlisted.includes(c) ? [UNLISTED_CLAUSE] : [] })
  }
  for (const u of found.unstated) {
    const label = statementlessStatus(u)
    for (const c of u.claims) entry(c).dispositions.push({ kind: 'rejected', label, at: u.at, warnings: [], mistakes: [] })
  }
  dispositions.forEach((d, k) => {
    for (const c of d.claims ?? []) {
      const warnings = conflicts[k].filter((x) => x.claims.includes(c)).map(conflictClause)
      entry(c).dispositions.push({ kind: d.kind, label: sentenceCase(dispositionWhat(d)), at: d.at, warnings, mistakes: [] })
    }
  })
  for (const [kind, map] of [['canceled', status.canceled], ['withdrawn', status.withdrawn]] as const) {
    for (const [c, at] of map) {
      const e = entry(c)
      const what = actedOnAfterAll(
        e.dispositions.map((d) => ({ kind: d.kind, at: d.at, unlisted: d.mistakes.length > 0 })),
        at,
        caret,
      )
      e.dispositions.unshift({ kind, label: sentenceCase(kind), at, warnings: what.length ? [actedOnClause(what)] : [], mistakes: [] })
    }
  }

  const claims = [...entries.values()].sort((a, b) => a.claim - b.claim)
  for (const e of claims) e.undisposed = undisposed(e)
  return { status, claims }
}
