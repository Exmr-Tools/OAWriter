// The kinds of notice the Outline and Claims panels show about the action (agreed with the user,
// 2026-12-10), and which kind each check's notice is. One place, so the same finding looks the same
// wherever it shows.
//
//   mistake        something in the action is wrong                      red, circled "!"
//   contradiction  two parts of the action disagree; the examiner        amber, triangle "!"
//                  decides which is wrong
//   todo           not done yet, normal while writing                    gray, clock
//
// Two more kinds of text aren't notices about the action, so they aren't here: information (the
// status line, a canceled claim's status, "(no statement)"), plain gray; and the panel's own problems
// ("Could not read the outline: …"), a red message at the top of the panel (PanelError).
//
// Some to-dos are mistakes once the action is finished (a claim with no disposition, in an action
// ready to mail). A "ready to mail" check could raise them later; for now they stay to-dos.

export type NoticeKind = 'mistake' | 'contradiction' | 'todo'

/** What each kind is called, for screen readers ("Mistake: Claim 4 is discussed but …"). */
export const NOTICE_NAME: Record<NoticeKind, string> = {
  mistake: 'Mistake',
  contradiction: 'Contradiction',
  todo: 'To do',
}

/** The kind of each check's notice. */
export const NOTICE_KIND = {
  /** "Claims 3–4 are discussed with no rejection statement above" (Outline). */
  unstated: 'mistake',
  /** "Claim 4 is discussed but not listed in the statement" (Outline); "Rejected under § 103 over Smith, but not listed in the statement" (Claims). */
  unlisted: 'mistake',
  /** Allowed or allowable but also rejected; "This action makes no § 112(b) rejection of these claims" (both tabs). */
  conflict: 'contradiction',
  /** "Canceled, but also rejected" (Claims). */
  actedOnAfterAll: 'contradiction',
  /** "Not written up yet: 12–14": claims pasted under a statement (Outline). */
  unwritten: 'todo',
  /** "No disposition yet" (Claims). */
  undisposed: 'todo',
  /** "The action doesn't say which claims are pending yet" (Claims). */
  pendingUnstated: 'todo',
  /** "07-03-aia (AIA status) is missing. 07-21-aia needs it." (Outline, at the top). */
  missingRequired: 'mistake',
  /** "07-21-aia needs 07-20-aia or 07-103 before it." (Outline, at the top; red by the user's choice, 2026-12-19). */
  missingNeighbour: 'mistake',
} as const satisfies Record<string, NoticeKind>
