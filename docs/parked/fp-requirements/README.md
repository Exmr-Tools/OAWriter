# Parked: form paragraph requirements (2026-12-15)

> **Built again 2026-12-19,** with a new design: the split Insert button and the card
> (`src/components/form-paragraphs/RequirementsCard.tsx`, planned by `requirementsPlan.ts`), and the
> Outline's notices for missing required paragraphs (`src/editor/missingRequired.ts`). See
> `CHANGELOG.md` (0.2.0) and `docs/docx-migration.md`. This folder is kept as history.

> **Renamed 2026-12-19:** "prerequisites" are now **requirements**, and they include the form
> paragraphs a note says go *after* (or *with*) a paragraph, not only before it. The folder was
> `docs/parked/fp-prerequisites/`. The data field is now `requirements` (`FpRequirement`:
> `position`, `strength`, `pick`, `ids`, `options`, `when`, `approximate`); see
> `docs/fp-requirements.md` for the master list. The text below and the code copies in `code/`
> are as they were when parked, so they still say "prerequisite", `FpPrereq` and `alternatives`
> (`alternatives: true` is now `pick: 'one'`).

**Status:** removed from the app on 2026-12-15 at the user's request, to be re-implemented later.
Clicking Insert on a form paragraph or heading now inserts that item, and only it, at the caret:
no prerequisite check, no dialog, no section heading added for it, nothing put anywhere else.

This folder holds everything needed to bring it back: the design decisions made so far, the
mock-ups, and the code (as `.txt` copies, so they aren't built or run as tests).

**Kept in the app**, because they're data, not the insert feature:
- The parser that reads prerequisites (now requirements) out of Examiner's Notes (`scripts/fpParse.ts`, with its tests),
  and the `prerequisites` field (now `requirements`) it writes into `src/data/form-paragraphs.json`
  (`FpPrereq` in `src/types/formParagraph.ts`: `ids`, `options`, `alternatives`, `when`, `note`).
  It was rewritten this session (see "Parser" below). Nothing in the app reads it now.
- The WordCraft copy's list options used by the anchored inserts (`listBelow`, and the fallback to the
  list below when there's no text above), in `../wordcraft`. Unused by OAWriter now; harmless.
  See `docs/wordcraft-changes.md`.
- Unrelated work from the same session, which stays: no empty numbered line left after an insert
  (`replaceBlank`), 12 pt after each quote paragraph.

## The original problem

Inserting 7.21.aia (note 1: needs 7.03.aia; note 2: needs 7.20.aia **or** 7.103) and clicking
"Insert all + 7.21.aia" put in only the section heading and 7.06. Causes found:
- Alternatives ("either … or …") were listed as text but never inserted.
- 7.06's note is conditional ("For applications claiming priority to … an application filed before
  March 16, 2013"), but the condition was dropped, so 7.06 always counted as required.
- Prerequisites of prerequisites weren't followed (7.20.aia needs 7.03.aia).
- Misread notes: "A or B AND C", "either 7.07.aia and 7.08.aia, or 7.103" stored as one flat list;
  "6.40 must follow", "use 7.126 instead", "may be preceded by" wrongly counted as prerequisites.
- A new AIA document already holds 7.03.aia, so skipping it there was correct.

## Design decisions the user made

1. **Every required form paragraph must be inserted, none missed** (the goal of the work).
2. **Choosing between alternatives: choice A, a radio list in the dialog.** Of four mock-ups
   (`fp-alternative-choice-designs.html`):
   - **A. Radio list** (chosen): each "one of" need is a fieldset of radio buttons. The default pick is
     the option with the most paragraphs already in the document, else the MPEP's first.
   - B. Chips: the same choices as toggle chips, about a third the height (Claude's suggestion, with D).
   - C. No dialog: insert with the default, then a quiet bar ("Added ¶ 7.20.aia · Use 7.103 instead ·
     Add 7.06"). Least obtrusive, but you see what happened only afterwards.
   - D. Remember the last pick as the default. Combines with any of the above.
3. **Conditional prerequisites** (7.06's "For applications claiming priority…") are shown as
   "Only if: …" checkboxes, **off unless ticked**. Hovering an item shows the full examiner note.
   The same need asked for twice (7.06 by both 7.15.aia and 7.07.aia) is listed once.
4. **7.03.aia / 7.03.fti always go at the top**, the way the template does it: under DETAILED ACTION
   and "Notice of Pre-AIA or AIA Status", adding those headings if missing, as item 1 of the list
   below. Everything else (including **7.06: "Leave it at the caret"**) goes at the caret.
5. **One insert function**, not several a developer has to pick between: every insert went through
   one `insertDocx(pieces)` call, each piece saying where it lands.
6. **No "top" anywhere**: each piece lands explicitly at the caret or at a named place.
7. **Anchors, not stored paragraph numbers**: a piece says `{ under: [headings] }`; the document is
   read once per click, the heading found by its text (normalized: case, spaces, a trailing ":" or
   ".") or by its `HEADING_` bookmark, and nothing is kept between clicks. Edge cases handled:
   typed headings with no bookmark; edited heading text with the bookmark kept; Word's truncated
   `_2` bookmark copies; prefix-colliding names rejected; a bookmark left on an empty line, drifted
   into a form paragraph or long text ignored; the status heading above DETAILED ACTION used, not
   duplicated; the first of duplicate headings used; tables skipped; a heading as the last paragraph
   or followed by a table gets a new line; a table at the very start refused. Not handled: a
   document that is only a table; mixed regimes (a 7.03.fti document with an aia paragraph shows
   7.03.aia as missing).
8. **Sidebar buttons (being designed when parked; no layout chosen).** The user's idea: when a
   paragraph has prerequisites, the single "Insert ¶ X" button becomes two: "Insert" (just the
   paragraph) and one for the prerequisites, which opens the dialog only when a choice is needed.
   Four layouts (`fp-insert-button-designs.html`):
   - A. Two equal buttons: "Insert ¶ 7.15.aia" | "+ 3 prerequisites" (or "Choose prerequisites…").
     Closest to the user's description.
   - B. Stacked: primary "Insert with prerequisites" with a line naming what it adds, then
     "Insert ¶ 7.15.aia only". Claude's recommendation.
   - C. One split bar: "Insert ¶ 7.15.aia + 3" | "¶ only". Least room; the "only" side is easy to miss.
   - D. An amber "Missing: …" strip with its own "Insert prerequisites" (prerequisites only), then
     "Insert ¶ 7.15.aia".
   **Open question:** does the second button add the prerequisites *and* the paragraph (A–C) or the
   prerequisites only (D)? With nothing missing, every layout keeps today's single button.

## How it worked (the parked code)

- **Parser** (`scripts/fpParse.ts`, kept): splits each note into sentences, takes the clause after the
  prerequisite phrase, blanks "followed by…", parentheticals, "may (also) be used…", "one or more of …
  as appropriate", "X, if appropriate"; "and/or" counts as "and". `optionGroups` reads the joins
  between ids: `AND` / "and then" group, "or" (and "or … by/paragraph") separates options, or binds
  tighter than and. Emits per group `{ note, ids, options: string[][], alternatives, when? }`.
- **`prereqPlan.ts`**: `planPrereqs({ paragraph, byId, has, picks, on })` → `{ needs, insert }`.
  Recursive: a chosen prerequisite's own prerequisites come first. A need is met if any option is all
  present (in the document or already planned). Need key `${fp.id}#${i}`.
- **Panel** (`FormParagraphPanel.tsx`): `handleInsert` takes a `DocSnapshot` (`hasFp`, `hasHeading`),
  plans, and shows the dialog if anything is missing (or the paragraph's section heading is missing).
  Buttons: "Insert ¶ X" (nothing to add), "Insert all/it + ¶ X", "Insert ¶ X only", Cancel. "Insert all"
  builds two `FpInsert`s: `{ under: STATUS_SECTION }` for 7.03.aia/7.03.fti, and `'caret'` for the
  heading, prerequisites and the paragraph.
- **Insert path** (`docEditor.ts`): `insertDocx(pieces)`, each piece `{ at: 'caret' | { under }, build }`.
  Reads the document once, resolves anchors (`anchors.ts`), builds each piece for its spot (with the
  anchor's missing headings), `planPieces` orders the steps on a model of the document, all in one
  `oa.group` (one undo). Anchored pieces pass `listBelow`.
- **Status section** (`statusSection.ts`): `STATUS_SECTION = ['DETAILED ACTION', 'Notice of Pre-AIA or AIA
  Status']`, `isStatusFp` = `/^7\.03\.(aia|fti)$/i`.

## Files here

- `fp-alternative-choice-designs.html`, `fp-insert-button-designs.html`: the mock-ups (open in a browser).
- `code/current/`: the feature as it was when removed (panel, plan, anchors, status section, insert
  path, OAEditor, their unit tests, the insert/numbering e2e tests, parser, types, the WordCraft
  `lists.rs`). File names are paths with `/` → `_`, plus `.txt`.
- `code/main-18a84f5/`: the simpler first version on main before this work (panel, OAEditor,
  docEditor, insert e2e test).
- `code/prerequisites-vs-main.patch.txt`: `git diff` from main (18a84f5) to the removed version, new
  files included. Read it for the whole change; it also carries the insert changes that were kept.

## To bring it back

Start from `code/current/` (or the patch). The parser and data are still live, so the plan and the
dialog can go straight back in. Decide the sidebar layout (decision 8) first. Re-run the anchors,
planPieces and prereqPlan unit tests and the prerequisite e2e tests (`insert.spec.ts`: "the
prerequisite dialog…"; `numbering.spec.ts`: "Insert all into a list…", "a prerequisite 7.03.aia goes
under the status heading…", "a typed "Detailed Action:"…").
