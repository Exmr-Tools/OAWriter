// Every sentence the Outline and Claims tabs show about the claims: the rows' labels, the status line, and
// the notices (findings.ts finds them; this says them). One place, so the two tabs say a thing the same way.
import { formatClaims } from '@/editor/claims/numbers'
import type { Disposition } from '@/editor/claims/dispositions'
import type { ClaimStatus } from '@/editor/claims/status'
import type { Conflict } from '@/editor/claims/findings'

// ─── Claims and statutes ──────────────────────────────────────────────────────────────────────────

/** "Claim 4" / "Claims 1–3, 5". */
export const claimWord = (claims: number[]) => `${claims.length === 1 ? 'Claim' : 'Claims'} ${formatClaims(claims)}`
/** "Claim 4 is" / "Claims 1–3 are". */
const subject = (claims: number[]) => `${claims.length > 1 ? 'Claims' : 'Claim'} ${formatClaims(claims)} ${claims.length > 1 ? 'are' : 'is'}`
/** "under § 103", "for double patenting", or '' for no basis. */
export const under = (basis: string) => (/double/i.test(basis) ? 'for double patenting' : basis ? `under ${basis}` : '')
export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** What a disposition does with its claims, as a row says it: "objected to", "allowable if rewritten". */
export function dispositionWhat(d: Disposition): string {
  switch (d.kind) {
    case 'objected':
      return 'objected to'
    case 'allowable':
      return 'allowable if rewritten'
    case 'allowable-if':
      if (d.said === 'subject matter') return 'allowable subject matter'
      return d.overcome ? `allowable once ${d.overcome} ${d.overcome.includes(',') ? 'are' : 'is'} overcome` : 'allowable once the rejections are overcome'
    case 'allowed':
      return d.overArt ? `${d.said} over the art` : d.said
  }
}

// ─── The Outline's rows ───────────────────────────────────────────────────────────────────────────

/** A rejection's row: "Claims 1–3 · § 103 over Smith"; "Claims not filled in yet · § 103". */
export function rejectionRow(r: { summary: number[] | null; claims: number[]; basis: string; over: string }) {
  const claims = r.summary === null ? 'Claims not filled in yet' : claimWord(r.claims)
  const over = r.over ? ` over ${r.over}` : ''
  return r.basis ? `${claims} · ${r.basis}${over}` : claims
}

/** A rejection with no statement's row: "Claim 4 · § 103". */
export const statementlessRow = (u: { claims: number[]; basis: string }) => (u.basis ? `${claimWord(u.claims)} · ${u.basis}` : claimWord(u.claims))

/** An objection's or allowable claims' row: "Claims 2, 4–6 · objected to". */
export const dispositionRow = (d: Disposition) => `${d.claims === null ? 'Claims not filled in yet' : claimWord(d.claims)} · ${dispositionWhat(d)}`

// ─── The Claims tab's statuses ────────────────────────────────────────────────────────────────────

/** "Rejected under § 102 over Smith", "Rejected for double patenting", "Rejected". */
export const rejectedStatus = (g: { basis: string; over: string }) =>
  g.basis ? `Rejected ${/double/i.test(g.basis) ? 'for double patenting' : `under ${g.basis}`}${g.over ? ` over ${g.over}` : ''}` : 'Rejected'
/** "Rejected under § 112(b) (no statement)". */
export const statementlessStatus = (u: { basis: string }) => `Rejected${u.basis ? ` under ${u.basis}` : ''} (no statement)`

/** The heading line: "Claims 1–20 pending · 11–15 withdrawn · 2–3 canceled". */
export function statusLine(status: ClaimStatus): string | null {
  if (!status.pending) return null
  const parts = [`${status.pending.length === 1 ? 'Claim' : 'Claims'} ${formatClaims(status.pending)} pending`]
  if (status.withdrawn.size) parts.push(`${formatClaims(status.withdrawn.keys())} withdrawn`)
  if (status.canceled.size) parts.push(`${formatClaims(status.canceled.keys())} canceled`)
  return parts.join(' · ')
}

// ─── Notices, by kind (src/editor/notices.ts) ─────────────────────────────────────────────────────

// Mistakes
/** The Outline, under a rejection with no statement. */
export const unstatedNotice = (claims: number[]) => `${claimWord(claims)} ${claims.length === 1 ? 'is' : 'are'} discussed with no rejection statement above`
/** The Outline, under a rejection: claims its discussion treats that its statement doesn't list. */
export const unlistedNotice = (claims: number[]) => `${claimWord(claims)} ${claims.length === 1 ? 'is' : 'are'} discussed but not listed in the statement`
/** The Claims tab, after the rejection's status. */
export const UNLISTED_CLAUSE = 'but not listed in the statement'

// Contradictions
/** The Outline, under an objection or allowance: "Claims 8–9 are also rejected under § 102". */
export const conflictSentence = (c: Conflict) =>
  c.kind === 'also' ? `${subject(c.claims)} also ${c.what}` : `This action makes no ${c.what} rejection of ${c.claims.length > 1 ? 'these claims' : 'this claim'}`
/** The Claims tab, after the claim's status: "but also rejected under § 102". */
export const conflictClause = (c: Conflict) => (c.kind === 'also' ? `but also ${c.what}` : `but the action makes no ${c.what} rejection`)
/** The Claims tab, after "Canceled" or "Withdrawn": "but also rejected and objected to". */
export const actedOnClause = (what: string[]) => `but also ${what.join(' and ')}`

// To do
/** The Outline, under a rejection: "Not written up yet: 12–14". */
export const unwrittenNotice = (claims: number[]) => `Not written up yet: ${formatClaims(claims)}`
/** The Claims tab, in place of a status. */
export const UNDISPOSED_NOTICE = 'No disposition yet'
/** The Claims tab, in place of the status line. */
export const PENDING_UNSTATED_NOTICE = 'The action doesn’t say which claims are pending yet (“Claims 1-20 are pending.”).'
