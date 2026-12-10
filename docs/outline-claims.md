# Outline: the claims each rejection treats, objections and allowable subject matter

The Outline lists, under each rejection heading, one row per rejection (a "ground"): the claims it
treats, its statutory basis and the prior art, e.g. *Claims 1–4 · § 103 over Smith*. The rules are in
`src/editor/claims/` (see The code, below); the Outline attaches them in `src/editor/outline.ts`.

## What it reads

The document's text only: no `FP_`/`HEADING_` bookmarks, no fill-in fields. A form paragraph's
unfilled fill-in reads as its placeholder, so a fresh 7.21.aia is
"Claim [ 1 ] is/are rejected under 35 U.S.C. 103 as being unpatentable over [ 2 ]."

- **A ground** starts at a statement ("Claim(s) … rejected under 35 U.S.C. 103 …", "… on the ground
  of nonstatutory double patenting …") and runs to the next statement, an objection or allowable
  subject matter paragraph, or a section heading. Figure captions are not headings.
- **The summary** is the claim list in the statement. **The body** is what the paragraphs after it
  treat: "Regarding claim 4", "Claims 11 and 21 recite …", "14. The method of claim 8, …" (claim 14;
  the parent is a lower number), "40." on a line of its own, "Claims 2-5 are also rejected …", "Claim 6
  is anticipated by …". A parent mentioned in passing ("as in claim 1", "taught as above", "antecedent
  basis in claim 1"), a canceled claim and a double patenting chart's other application don't count.
- **The row's claims** are the summary plus the body. The body is the ground truth: examiners write
  "Claims 1-3 are rejected" and then reject claim 4 as well. A claim the body treats that the summary
  leaves out is flagged: *Claim 4 is discussed but not listed in the statement*.
- **Unstated:** under a rejection heading (not Response to Arguments), discussion before the
  section's first statement is a rejection with no statement. It gets a row and a warning: *Claim 7 ·
  § 112(b)*, then *Claim 7 is discussed with no rejection statement above*. One row per statute.
  Discussion here is a "Regarding claim N" lead-in (basis from its wording, else the heading's), or a
  paragraph that names claims in a statute's own wording, under a heading of that statute:
  - § 112(b): antecedent basis, indefinite, relative term, trademark/trade name, broad recitation
    (7.34.05 without the 7.34.01 OACS requires before it; 7.34.23);
  - § 112(a): written description, enablement, new matter, undue experimentation;
  - § 112(d): fails to further limit, improper dependent form;
  - § 101: abstract idea, judicial exception, law of nature, mental process, significantly more,
    practical application, patent ineligible;
  - § 102 / § 103 (under their heading only): discloses, teaches, anticipates, obvious, modify.

  Every claim it names counts, but not a parent ("of claim 1", "depends from claim 1") or "antecedent
  basis in claim 1". Not flagged: claims a statement of the same statute in the section covers, before
  *or after* (a § 101 analysis often precedes its statement); anything in a section whose statement
  isn't filled in yet; a section once a reply appears in it ("Applicant argues …", "respectfully
  disagree", "are considered eligible"), as under a "35 U.S.C. 103 Rejections:" sub-heading inside
  Response to Arguments. On 600 finished actions: 6, five of them real statement-less § 112(b)
  rejections; one is a statement with a typo ("Claim(s) 15-X").
- **Statement forms** also read: Word's fill-in brackets kept around the claims ("Claim(s) [1, 16 and
  30] is/are rejected …"), a "1:" paragraph number, a short label ("Alice – Claims 1, 5-7 are
  rejected …"), and, as a section's first statement, one that leaves its statute to the heading
  ("Claim(s) 1-2, 4-10 is/are rejected.", basis from the heading). The fill-in's own "[ 1 ]" is still
  no claim.
- **Basis** is § 102, § 103, § 102/103, § 112(a)/(b)/…, § 101, § 251 or Double patenting. **Prior art** is
  the reference names after "over"/"by", only when they read as 1–3 capitalized words each (otherwise
  left out rather than shown garbled).

## While the action is being written

The Outline gives feedback as the examiner writes, so it must stay quiet on half-written text:

- Nothing is read from the paragraph the caret is in (a "Regarding claim 1" being typed as
  "Regarding claim 12" would flag claim 1).
- The statement is read as typed. Clicking a warning puts the caret in the statement; the warning
  stays until the statement lists the claim, then clears. A list being typed reads as far as it
  goes, whatever it ends in: "Claims 1, 3-5, an" (on the way to "1, 3-5, and 8") is claims 1 and
  3–5; so do a trailing "-", ",", "&", "or" and "thr…" (unit test: every prefix of six lists). (An earlier rule flagged nothing while the caret was in the statement, so a
  clicked warning vanished before it was fixed.)
- A statement whose claim list was deleted ("Claims  is/are rejected …") reads like an unfilled one.
- An unfilled statement ("[ 1 ]") reads *Claims not filled in yet*, and flags nothing.
- Claims the statement lists but the body never discusses are **not** flagged: on finished actions
  most such flags were the extractor's misses, and while writing it would flag every claim not yet
  reached.

## Not written up yet

Some examiners paste the whole claim set under the statement, then write each claim up in turn. A
pasted claim ("12. The widget of claim 11, …"; a parent is a lower number) is *not written up yet*
until either:

- its paragraph has a citation: a parenthetical or bracket with a number, "see", "fig.", "col." in it
  ("a sheet (14)"), a column, paragraph or figure cite, a verb of teaching ("shows", "discloses"), or
  a reference name from the statement ("Greg"); or
- a paragraph follows it before the next pasted claim (the discussion).

The paragraph the caret is in counts as neither, so a claim clears once the caret leaves its
discussion. Double patenting is left out (its chart pastes claims side by side). The gray line under
the rejection reads *Not written up yet: 12–13*; clicking it goes to the first.

On 600 finished actions it shows once (one claim in one action). Few of them paste the claim set,
so the corpus says little about the workflow it is for: that is covered by unit tests and an e2e test.

## Objections and allowable subject matter

`findDispositions()` reads, under any heading, sentences that start with the claims and say what is
done with them. Each gets a row under its section (no warning yet):

| Wording | Row |
| --- | --- |
| "Claims 2, 4-6 are objected to because of the following informalities: …" | *Claims 2, 4–6 · objected to* |
| 7.43: "… objected to as being dependent upon a rejected base claim, but would be allowable if rewritten …" | *Claims 3–4 · allowable if rewritten* |
| "Claims 1-11 would be allowable if rewritten or amended to overcome the rejection(s) under 35 U.S.C. 112(b) …" | *Claims 1–11 · allowable once § 112(b) is overcome* |
| "Claims 6-9 are allowed." / "… are allowable." / "… contain allowable subject matter." | *Claims 6–9 · allowed* (or *allowable*, the paragraph's own word) |
| "Claims 1-20 are allowed over prior arts of record." | *Claims 1–20 · allowed over the art* |

- The statutes to overcome are read after the claims: "35 U.S.C. 112(b)", "35 USC 101 and 112b", "the
  112 rejection", "double patenting". "112(b) or 35 U.S.C. 112 (pre-AIA), 2nd paragraph" is one.
- A sentence can follow a lead-in ("However, claims 9 and 16 …", "Regarding claim 4, it is …",
  "Dependent claims …") or a paragraph number; a paragraph can hold several ("No claims are allowed.
  However, claims 9 and 16 are objected to …"; "Regarding claim 14; claim 14 is allowable …").
- Left out: an earlier action's objection ("Claim 9 was objected to …", "… the objection is
  withdrawn"), a reply ("Applicant argues claims 3-4 are allowable"), "No claim is allowed", claims
  withdrawn from consideration, and objections to the drawings, specification or abstract (no claims).
  A 7.43 statement under *Response to Arguments* still counts.
- While written: a paragraph is read as typed, the caret's too ("Claims 2, 4-" reads as 2 and 4); an
  unfilled fill-in "[ 1 ]" reads *Claims not filled in yet*.

Checked on the 600 actions the rules were tuned on (499 rows) and on 200 unseen ones (89 rows): every
row in a sample of 90 read right. Missed in the unseen actions: about 5 odd wordings ("Claims 1+4+5
would be allowable", "Claims 8-9 depend from claim 7, and accordingly are indicated as including
allowable subject matter", "Claim 3 would be objected to be allowable").

## Contradictions

`dispositionWarnings()` compares each objection or allowance with the action's rejections (statements
and discussion, as above) and the other objections, and puts an amber warning under its row:

| Case | Warning |
| --- | --- |
| Allowable (7.43), allowable once a rejection is overcome, or allowed, but also rejected under § 102/103 | *Claims 8–9 are also rejected under § 102* |
| Allowed, but also rejected on another ground (double patenting, § 101, § 112) | *Claims 1–5 are also rejected for double patenting* |
| Allowed, but also objected to | *Claims 40, 42 are also objected to* (*… as dependent on a rejected base claim* for 7.43) |
| Allowable once a rejection is overcome that the action doesn't make of any of its claims | *This action makes no § 112(b) rejection of these claims* |

Quiet:
- an objection for informalities, beside any rejection;
- 7.43 beside a § 112 or double patenting rejection; "allowable once the 102 rejection is overcome"
  beside that rejection;
- "allowed over (or in view of) the prior art" and "contain allowable subject matter" beside anything
  but an art rejection;
- a paragraph restating itself ("Claim 20 is objected to as being dependent … Claim 20 is allowable
  over the prior art …"), and reasoning, which isn't read as a disposition at all: "allowable as it
  depends from allowed claim 4", "… because they depend on claim 1", "for at least the same reason";
- lumped claims: "Claims 1-11 would be allowable … 112(b)" when only some of them have that rejection.

While written: no warning about the paragraph the caret is in, and nothing from it (a statement being
typed doesn't count yet).

On the 800 actions: 16 warnings in 16 actions, each read by hand. 9 are slips (7.43 or "allowed"
claims also anticipated or obvious; "allowed" claims also under 7.43; a § 112(b) rejection to
overcome where the action has only § 112(a)); 7 are flat "allowed" beside a double patenting rejection
(3) or an objection (4), which the user chose to flag too.

## The Claims tab

A third side-panel tab, next to Form paragraphs and Outline (`src/components/claims/ClaimsPanel.tsx`,
rules in `src/editor/claimList.ts`): every claim in order, with what the action does with it.

- **Which claims:** the ones the status sentence calls pending, then any other claim the action rejects,
  objects to, allows, cancels or withdraws. Without a status sentence (480 of 800 actions), only the
  claims it mentions. `buildClaimList` also takes a list of claims from its caller, for when the claims
  come from the application itself; each entry has a place for its parent claim, for the claim tree.
- **The status sentence** (first one wins): "Claims 1-20 are pending", "… remain pending", "… presented
  for examination", "Claims 1-14 are under examination" (pending claims not under examination count as
  withdrawn). Not a history sentence ("Claims 19-47 were pending"). Shown at the top: *Claims 1–20
  pending · 11–15 withdrawn · 2–3 canceled*; clicking it goes there.
- **Canceled:** "Claims 2 and 3 have been canceled", "canceled claims 2 and 3", "cancellation of claim 4";
  not "amended claims 1-5 and 9, canceled claim 6" (only 6).
- **Withdrawn:** "Claims 11-20 are withdrawn from further consideration", "with claims 1-15 (being
  previously) withdrawn", "Group II: claims 11, 13-18 …, is withdrawn". Not a withdrawn rejection,
  objection or allowability ("The 35 USC 112(b) of claim 20 has been withdrawn"), nor rejoined claims
  ("Claims 28-46, previously withdrawn …, require all the limitations of an allowable claim").
- **Each claim's statuses** are the Outline's rows (rejections, statement-less rejections, objections,
  allowances) plus canceled and withdrawn; clicking one goes to its paragraph. A claim with none is *No
  disposition yet* (gray: a to-do while writing).
- **Warnings** (amber, in place of the status): the Phase 3b contradictions, per claim (*Allowed, but
  also rejected under § 102*), and a canceled or withdrawn claim that a statement still lists, or an
  objection or allowance names (*Canceled, but also rejected*). Not a rejection only its discussion
  mentions ("Regarding claims 1-15"). Nothing about the paragraph being typed, nor from it.
- **Mistakes** (red): a claim a rejection's discussion treats but its statement doesn't list, on that
  claim's row (*Rejected under § 103 over Smith, but not listed in the statement*): the Outline's
  "discussed but not listed", so the two tabs flag the same claims (242 in 57 of the 800 actions).

On the 800 actions: a status sentence in 320. *No disposition yet* in 21 of those: about half real
omissions (19261765 never mentions dependents 2–7, 9–14 and 16–20 of its allowable claims 1, 8 and 15),
the rest claims the readers miss (a rejection statement styled as a heading, for one). Canceled or
withdrawn warnings in 14: 12 real (a statement lists a claim the action calls canceled), 2 misreadings
(a reissue's claim history; the applicant's argument quoted in Response to Arguments).

## Notices: one look per kind

Agreed with the user 2026-12-10, before the readability refactor (so the refactor can group the checks
by kind). Every notice the Outline and Claims tabs show about the action is one of three kinds, listed
with the check that raises it in `src/editor/notices.ts` and drawn by one component, `Notice`
(`src/components/outline/Notes.tsx`):

| Kind | Look | Notices |
|---|---|---|
| Mistake: something in the action is wrong | red, circled "!" | a rejection discussed with no statement (Outline); claims discussed but not listed in the statement (both tabs) |
| Contradiction: two parts disagree, the examiner decides which is wrong | amber, triangle "!" | allowed or allowable but also rejected; "This action makes no § 112(b) rejection"; canceled or withdrawn but also rejected |
| To do: normal while writing | gray, clock | not written up yet; no disposition yet; the action doesn't say which claims are pending yet |

Two more kinds of text aren't notices about the action: **information** (the rows, the status line, a
canceled claim's status, "(no statement)"), plain gray with no symbol; and the panel's own **problem**
("Could not read the outline: …"), a red box at the top of the panel (`PanelError`).

Each kind has a symbol as well as a color, and screen readers hear its name first ("Mistake: Claim 4
is discussed but not listed in the statement"), so the kinds differ by more than color (Section 508).

Some to-dos are mistakes once the action is finished: a claim with no disposition, in an action ready
to mail. A "ready to mail" check could raise them later; for now they stay to-dos.

## The code

`src/editor/claims/`, one file per thing it reads, with `index.ts` as the table of contents (the
readability refactor, 2026-12-10):

| File | What it holds |
|---|---|
| `text.ts` | The document as the readers see it: paragraphs, section headings, figure captions |
| `numbers.ts` | Claim lists: reading "1-3, 5 and 7", writing "1–3, 5, 7" |
| `patterns.ts` | The shared pattern pieces (`CLAIM_WORD`, `CLAIM_LIST`, `PARAGRAPH_START`, `IS_ARE`, …) and `pattern`, the way every pattern is written |
| `statements.ts` | Rejection statements; a statement's statute and prior art |
| `discussion.ts` | The claims a rejection's discussion treats; the statute a statement-less rejection's wording speaks to |
| `rejections.ts` | Each rejection, statement and discussion together (`findClaims`) |
| `dispositions.ts` | Objected to, allowable, allowed (`findDispositions`) |
| `status.ts` | Pending, canceled, withdrawn (`findClaimStatus`) |
| `findings.ts` | Every check behind a notice, grouped by kind: mistakes, contradictions, to-dos |
| `wording.ts` | Every sentence the two tabs show: rows, statuses, the status line, notices |

`src/editor/outline.ts` (the Outline) and `src/editor/claimList.ts` (the Claims tab) put the pieces
together.

**Patterns** are written across lines, a `#` comment after any part, with ``pattern('i')`…` `` (or
``piece`…` `` for a part of one). Spaces, line breaks and comments are left out of the pattern, so a
space in the text is `\s`; `${…}` puts in a shared piece:

```ts
export const STATUTELESS_STATEMENT = pattern('i')`
  ${PARAGRAPH_START} ${CLAIM_WORD} ${OPEN_BRACKET} ${CLAIM_LIST} [)\]]? \s*,?\s*
  ${IS_ARE} rejected
  (?: [.:](?:\s|$) | \s+as\s+follows | \s+for\s+the\s+following )      # "rejected.", "rejected as follows:"
`
```

The sentences each pattern must and must not match are tests, `src/__tests__/claimPatterns.test.ts`.

**Checked to change nothing:** every pattern's text is the same as before the refactor (a space now
written `\s`, the same on text whose spaces are collapsed), and every reader's output on the 800
actions, at a dozen caret positions each, is byte for byte the same.

## How it was checked

A Python prototype was tuned on real office actions, then frozen and checked on actions it hadn't
seen; the TypeScript port was compared with it ground by ground.

- 40 hand-labeled grounds: all exact.
- 300 unseen actions: 37 "discussed but not listed" flags in 25 actions, 30 of them real omissions in
  the statement (81%).
- Port vs prototype, 600 actions, 1,915 grounds: identical except where the port's wider statement
  patterns recognize more (24 more statements).
- Unstated warnings on 600 finished actions: 2 (both examiner typos in the statement).
- Writing simulated by cutting 3,000 documents at random paragraphs: no flag that the finished
  document doesn't have.
- Prior art names shown for 1,035 of 1,326 § 102/103 grounds; the rest are left blank.

The corpus scripts are not in the repository (the actions are not ours to commit).

## To do

Queued by the user, 2026-12-10, after Phase 3c (the Claims tab). The user moved item 2 ahead of item 1,
since the kinds of notice shape how the refactor groups the checks. Both are done: the kinds and looks
(see Notices) and the refactor (see The code).

1. **Make the rules readable** (done). `claims.ts` (and now `claimList.ts`) had grown to one long file of regular expressions. Split or
   regroup it so a reader can find a rule by what it is about: by the kind of warning or notice it
   raises, or by the rejection or objection it reads (§ 112, § 102/103, double patenting, objections,
   allowance). Plain names for the shared pieces (claim lists, paragraph numbers, verbs).
2. **One notification scheme** (done: kinds and looks). Once the edge cases settle, sort everything the Outline shows into kinds,
   like with like: the examiner's mistakes (a claim discussed but not in the statement, a
   contradiction), work in progress (not filled in yet, not written up yet), and plain information (the
   rows). Then give each kind one look, used everywhere: e.g. red for a mistake, another for in
   progress, another for a contradiction. Today warnings are all amber and in-progress lines gray.
