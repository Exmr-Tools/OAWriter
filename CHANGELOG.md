# Changelog

What changed in each merge to `main`, for developers. The design and the reasons are in
`docs/docx-migration.md` (by phase). Every change to how WordCraft behaves is recorded in
`docs/wordcraft-changes.md`.

## Unreleased (branch `fp-insert-required`): insert with required paragraphs

- **Insert with required paragraphs:** a General Office Action form paragraph gets two buttons,
  "Insert with required paragraphs" (or "Insert heading and ¶ …" when only its section heading
  would go in) and "Insert ¶ … only". The first opens a card rising from the bottom of the panel
  (`RequirementsCard.tsx`, planned by `requirementsPlan.ts`): a mini page of what goes in, in
  document order (the section heading when the cursor isn't under it, the required paragraphs, the
  one clicked), with choices as toggles or a dropdown, optional ones as dashed Add rows, and
  paragraphs already in the document as faded lines. Choices start on what real actions use most
  (`src/data/fp-requirement-picks.json`). Paragraphs that belong elsewhere (07-03-aia) aren't
  inserted. One Undo removes the whole insert; the cursor goes to the clicked paragraph's first
  fill-in. The side panel stays resizable while the card shows.
- **Outline: missing required paragraphs** (red, at the top; `src/editor/missingRequired.ts`):
  "07-03-aia (AIA status) is missing. 07-21-aia needs it." and "07-21-aia needs 07-20-aia or
  07-103 before it." A click goes to the paragraph that needs it; the notice clears once the
  paragraph is anywhere in the action. A "Claim Interpretation" heading counts as 7.30.03.h.
- **Form paragraph data:** "prerequisites" are now *requirements*: what a note says must go before
  a form paragraph, after it ("must be followed by", "conclude with") or with it, how strongly
  (must / should / may), and whether the examiner picks one or several. A generated master list
  (`docs/fp-requirements.md`) adds the section headings and the requirements of requirements.
  Typical picks, counted from about 15,000 real office actions by their `FP_` bookmarks
  (`scripts/fp-usage/`), give each choice its default (`docs/fp-typical-picks.md`). The parked
  folder moved to `docs/parked/fp-requirements/` (kept as history).
- Tests: `e2e/insert-required.spec.ts` (the card), two Outline tests in `e2e/outline.spec.ts`, and
  unit tests for the planner and the notices.

## Unreleased (branch `fix/duplicate-font-load`): no fonts error on later visits

- **No "OAWriter: could not load fonts … already available: Tinos" in the console.** WordCraft keeps
  fonts added with `font.add` in IndexedDB and restores them when it starts, so on every visit after
  the first, `oa-host.js`'s first `font.add` failed, and it logged the error and stopped. The fonts
  were there all along (restored), so nothing looked wrong. Now "already available" counts as done
  and the loop goes on to the next file.
- Test: `e2e/smoke.spec.ts`, Tinos and Arimo load with no fonts error on the first visit and after
  a reload (fails on the old code).

## Merged (PR #5, branch `fillin-click`): click a fill-in to select it

- **A click on a fill-in selects all of it**, as F9 does, so typing replaces the placeholder with
  plain (not bold) text. A click beside it, a drag, a long press, a double click or Shift/Ctrl/⌘+click
  selects as usual, and no mini toolbar shows (as after F9). In our WordCraft copy
  (`oa::select_clicked_fillin` in `crates/ui-egui/src/oa.rs`, `fillin::around_caret`); the WordCraft
  build in `public/wordcraft/` is rebuilt with it. That build also has `oa.outline`, which OAWriter
  doesn't use (the Outline tab finds headings itself).
- Test: `e2e/insert.spec.ts`, a click on "Claim(s)" places the caret, a click on [ 1 ] selects it, and
  the typed text isn't bold.

## Unreleased (branch `feat/welcome-dialog`): welcome dialog on the first visit

- **A welcome dialog on the first visit** (`src/components/ui/WelcomeDialog.tsx`): six features, then
  how loading is going, over the editor, which keeps loading behind a light backdrop. The feature
  wording is one array in the component, and its colors one object (`WELCOME_COLORS`), the start of the
  purple look.
- **Loading as a growing green bar**: "Loading editor… 47%" as the editor's WebAssembly file downloads
  (`oa:progress` from `oa-host.js`), then "Starting the editor…" until the document is open, then
  "✓ OA Writer is ready". The percentage is real on GitHub Pages too, which compresses the file: the
  app passes its unpacked size from the build (`?wasmSize=`, `__WASM_SIZE__`); the editor's own label in
  the iframe shows a percentage there now as well, instead of megabytes.
- **It can't be closed until the editor is ready**: no ✕, Get started grayed out, Escape ignored.
  Then ✕, Get started or Escape close it; a click on the backdrop never does, and it can't be moved.
  Closing it sets `localStorage['oa-welcome-hidden'] = '1'`, so it shows once; there is no way to
  reopen it but clearing that key.
- **A failed load says so** in the dialog: a red bar, "OA Writer couldn't finish loading." with the
  details, a **Reload page** button, and Close (✕, Escape) to see the page. Failures that used to leave
  OAWriter on "Loading…" forever are now reported: a failed or missing WebAssembly download
  (`oa:failed`) and an editor page that never started (`docEditor.ts` checks `window.oaHost` on the
  iframe's `load`). `docs/wordcraft-changes.md` §2.12.
- The dialog keeps the keyboard while it's open: WordCraft focuses its own canvas when it starts, so
  focus goes back to the dialog's control that last had it. A new document doesn't take the caret
  while the dialog shows; closing the dialog gives focus back to what had it before (the page, on a
  first visit).
- The version shown in the dialog is `package.json`'s, as `__APP_VERSION__` (`define` in
  `vite.config.ts`, declared in `src/globals.d.ts`).
- **The side panel opens 500 px wide** (was 320; still 200–600 by dragging).
- Tests: `openApp` (`e2e/helpers.ts`) sets `oa-welcome-hidden` before loading, so other tests never see
  the dialog. `e2e/welcome.spec.ts` covers a first visit (features, the bar growing with a slowed
  download, locked while loading, a failed download, a missing editor file, no outside requests, focus
  and Tab, Escape, ✕, Get started, the backdrop, after a reload);
  `WelcomeDialog.test.tsx` the component.

## Unreleased (branch `outline-claims`): the Outline and Claims tabs

Design, rules and how they were checked: `docs/outline-claims.md`.

- **The right-hand panel has three tabs: Form paragraphs, Outline and Claims** (`SidePanel`), one
  showing at a time. The title bar's buttons switch to a tab, or close the panel when it's the one
  showing; so does the panel's ×. The choice is kept (`localStorage['oa-side-panel']`), and the form
  paragraphs keep their search and selection while another tab shows. The resize handle moved from
  `FormParagraphPanel` to `SidePanel`.
- **Outline** (`src/components/outline/OutlinePanel.tsx`, rules in `src/editor/outline.ts`): the
  document's section headings, the caret's section highlighted, a click goes to the heading. Headings
  are the ones Patent examiner numbering looks past (`HEADING_` bookmarks, Heading 1–9 styles,
  centered lines; `outlineParagraphs`, read from `docInspect`), plus a known section heading typed on
  a plain line; never a numbered line or a figure caption.
- **Under each heading, its rejections**, read from the document's text alone: *Claims 1–4 · § 103
  over Smith*, with the claims the discussion treats ("Regarding claim 4", pasted claims, "Claims 2-5
  are also rejected"), not only the statement's list. Objections and allowable subject matter get rows
  too (*Claims 3–4 · allowable if rewritten*). Rows and notices go to their paragraph when clicked.
- **Claims tab** (`src/components/claims/ClaimsPanel.tsx`, rules in `src/editor/claimList.ts`): every
  claim in order with what the action does with it (*Rejected under § 102 over Smith*, *Objected to*,
  *Allowable if rewritten*, *Canceled*, *Withdrawn*, or *No disposition yet*), headed by the status
  sentence (*Claims 1–20 pending · 11–15 withdrawn · 2–3 canceled*).
- **Notices, one look per kind** (`src/editor/notices.ts`, `Notice` in `Notes.tsx`): mistakes red with
  a circled "!" (discussion with no rejection statement; claims discussed but not listed in the
  statement), contradictions amber with a triangle (allowed or canceled but also rejected), to-dos gray
  with a clock (claims not filled in or written up yet, no disposition yet). Screen readers hear the
  kind first. Nothing is flagged from the paragraph being typed.
- The claim rules are in `src/editor/claims/`, one file per thing they read, with the sentences each
  pattern must and must not match as tests (`claimPatterns.test.ts`).
- The tabs follow the document through `oa:activity`, a message `oa-host.js` posts after keys, clicks,
  pastes and drops in the editor (`docs/wordcraft-changes.md` §2.11), also taken when WebKit gives it this
  page as its source.

## Unreleased (branch `wordcraft-fork`: OAWriter on our WordCraft copy)

This branch runs a build of our own WordCraft copy (`../wordcraft`, branch `oawriter`; its changes are
listed in its `docs/oawriter.md`) instead of the published 0.19.1 build. Features that `oa-host.js`
and `docEditor.ts` used to fake around WordCraft are now WordCraft's own, so those workarounds are gone
(`docEditor.ts` −380 lines, `numbering.ts` −70). Each removal is marked in `docs/wordcraft-changes.md`.

### Building WordCraft

- **`npm run wc:sync`** (`scripts/sync-wordcraft.sh`) builds the web version of `../wordcraft` into
  `public/wordcraft/` (release build by default, `-- --dev` for a quicker one) and writes
  `public/wordcraft/VERSION` (the WordCraft commit, and whether it had uncommitted changes). The built
  files are gitignored: rerun it after every WordCraft change.
- `npm run dev:local` serves this copy on port 5174.

### Form paragraph inserts (WordCraft `oa.insertDocx`, `oa.group`)

- An insert is one WordCraft command, and one undo step labelled "Insert Form Paragraph". OAWriter's
  undo grouping is gone (`window.oaUndoGroup`, `edit.undoTo`, watching the Undo and Redo buttons).
- Sub-items that start with their own "1." / "a)" / "iv." label (7.23.aia's "1. Determining…") aren't
  numbered, like "(A)" items already weren't (`fpDocx.ts`).

### Numbering (WordCraft's Patent examiner numbering)

- **Patent examiner numbering is a WordCraft option** (File › Options › Proofing › AutoCorrect Options
  › AutoFormat As You Type, under *Automatic numbered lists*, each turning the other off). Typed
  "N. " / "N." + Tab, Enter on an empty item and the Numbering button's OA list happen in WordCraft:
  no keys are held, and `oa:typed`, `oa:pointer` and `window.oaNumberingBusy` are gone.
- `oa-host.js` turns the option on the first time (off if the old title-bar switch was off), and
  removes the `oa-examiner-numbering` and `oa-auto-numbered-lists` keys. The title-bar switch is gone.
- **Continue Numbering** and **Set Numbering Value…** (Word's), in the Numbering menu and on the
  right-click menu. Set Numbering Value at the number the list above would give next joins the lists.

### Fill-ins

- **F9 / Shift+F9** select the next / previous fill-in, and **F10** does the same and opens a Fill-in
  dialog with the field's prompt and a box for the answer (WordCraft `oa.nextFillin`,
  `oa.previousFillin`, `oa.fillinPrompt`). `oa-host.js` only stops the browser's own F9/F10 (Edge's
  Immersive Reader and menu button).
- Typing over a selected fill-in gives plain text in WordCraft, with no extra undo step;
  `window.oaFillinSelected` and its held keys are gone.

### Clipboard, undo keys, start-up

- **Upstream PR #4525 adopted** (unmerged upstream): one paste instead of two, and Cmd/Ctrl+C/X/V
  carry formatting (HTML) to and from other programs. `oa-host.js` no longer drops the Cmd/Ctrl+V key.
- WordCraft cancels the browser's action for the undo and redo keys itself (Safari's "Undo Close
  Tab"), and fires `wordcraft:ready` once `window.wordcraft` exists; `oa-host.js` waits for it
  instead of polling.

### Copy and paste with Word for Windows (step 4)

- **`docs/tools/clipboard-probe.html`** (step 4a): a test page that logs what each clipboard format holds
  on paste and tries five ways of writing HTML, RTF and FILLIN fields for Word, with a report to save.
  Results from Word for Windows (Edge): Word's HTML carries its FILLIN fields, and Edge's
  `clipboard.read()` keeps them; Ctrl+Shift+V is plain text.
- **Copying to Word for Windows** (step 4b): a copy is Word's own HTML. Paragraphs keep their
  alignment, indents, spacing and double spacing; numbered items are Word list items numbered as in
  the office action (a copy of items 6 and 7 starts at 6). No font names, so the text takes the Word
  document's typeface.
- **Pasting from Word:** Word's numbered paragraphs become items of the office action's own list and
  number on from the items above, instead of typed numbers like "1." that were wrong once pasted.
- **The ribbon's and right-click menu's Paste paste what another program copied** (they used to
  paste only the editor's own copy); the browser may ask the first time. They read the clipboard
  unsanitized first (Chrome on the Mac otherwise drops Word's list markup), then as Edge on Windows
  keeps it. Their Copy and Cut put the formatting on the clipboard too, as Ctrl+C does.
- **Fill-ins survive the clipboard both ways** (step 4c): a copied fill-in is a Word FILLIN field
  (with its prompt and placeholder), and Word's FILLIN fields paste as fill-ins that F9 and F10 find.
- **Ctrl+Shift+V always pastes plain text**, as in Word, even after Ctrl+Shift+C (WordCraft pasted
  the picked-up formatting then).
- Steps 4b and 4c are tested in Chromium and against Word's clipboard HTML from step 4a, not yet in
  Word for Windows itself.

### Ready to publish

- **The WordCraft build is committed** (`public/wordcraft/wordcraft-web.js`, the `.wasm`, `snippets/`
  no longer gitignored), since GitHub Pages deploys what's in the repository.
- **No local paths in the build.** `scripts/sync-wordcraft.sh` compiles with
  `--remap-path-prefix` (dependencies' paths start at `~`), refuses a build that still contains the
  home folder, and `VERSION` names the WordCraft copy's commit, not its folder.
- **Licences match the build.** `wc:sync` now refreshes `public/wordcraft/licenses/` from the
  WordCraft copy (its MIT/Apache licences, NOTICE, ATTRIBUTION.md and the OFL texts of the fonts it
  embeds), in place of the published 0.19.1 build's list.
- **README and THIRD-PARTY-NOTICES** describe WordCraft as a modified build (not "unmodified"), and
  the README lists `wc:sync` and `dev:local`. The OAWriter_local banner is gone.
- **The clipboard test page left the site:** `public/clipboard-probe.html` →
  `docs/tools/clipboard-probe.html`.
- `.oxlintrc.json` ignores the build's unhashed `wordcraft-web.js`.

### Form paragraph data

- **Prerequisites no longer include form paragraphs that come after.** An examiner note like "must
  be preceded by 7.30.03.h and followed with form paragraph 7.30.05" made 7.30.05 a prerequisite, so
  inserting 7.30.03 offered to put 7.30.05 above it. Form paragraphs named in a "followed by / with"
  clause are left out now (`scripts/fpParse.ts`); 32 form paragraphs changed, among them 7.30.03,
  7.104–7.124 (which listed 7.122–7.126; 7.122 even listed itself), 14.26, 14.27.011, 14.29.fti, 15.24,
  15.24.03, 15.24.04 and 15.25. `src/data/form-paragraphs.json` was rebuilt from the same MPEP page
  (same sha256); nothing else in it changed.

### Documentation

- **`docs/inserting-form-paragraphs.md`**: for a developer building a form paragraph gadget. The
  .docx an insert takes, the FP_ and HEADING_ bookmarks, FILLIN fields and their F10 prompts, and
  how to run the insert as one undo step.

### Build size

- **Each font is embedded once:** WordCraft carried five interface fonts twice. The editor download
  is 19.9 MB gzipped (was 20.8 MB). A size-optimized build (14.1 MB, but 5–10% slower and slower to
  build) and dropping unused formats were looked at and left out.

### Interface

- **Mini toolbar only for mouse selections**: a new File › Options › General option, exclusive with
  "Show the mini toolbar when text is selected". `oa-host.js` turns it on the first time, so F9, F10
  and keyboard selections get no bar.
- **Ribbon:** a new **OC** tab between File and Home, with an **Actions** group:
  - **eSignature** (Alt+E): `/John Q Examiner/`, then `Art Unit 1234` on the next line.
  - **eInitials** (Ctrl+Alt+E): `/J.Q.E/`, then the same Art Unit line.
  - Both lines are unnumbered, even in a list. The name is the examiner name, the art unit the title
    bar's (`XXXX` if not set). On an empty line they go there, else after the caret's line. One
    undo step. Tests: `e2e/signature.spec.ts`.
  - Mailings, Developer and Zotero are hidden in the default ribbon (Customize Ribbon can show
    them). The Help tab shows only Help (no Check for Updates, Community Discord or Commands).

### New office action

- A new document (first visit, or New from template) starts with **DETAILED ACTION**, **Notice of
  Pre-AIA or AIA Status** and **7.03.aia or 7.03.fti** (the title bar's AIA / Pre-AIA choice),
  numbered 1, with the caret on an empty line numbered 2.
- These are two prebuilt files, `public/templates/oa-new-aia.docx` and `oa-new-fti.docx`, so opening
  one leaves nothing to undo. **`npm run make-new-documents`** (`scripts/make-new-documents.mjs`)
  builds them from the blank template with the form paragraph panel's own builder (`fpDocx`), and
  `npm run make-template` now runs it after rebuilding the template. `oa-template.docx` stays blank:
  every insert is built on it.

### Tests

- `openApp` opens the blank template (Open .docx…) unless `{ newDocument: true }`, so the existing
  tests still start from an empty document. `e2e/new-document.spec.ts` checks the new office action
  (layout, numbering, caret, Undo, the Pre-AIA version); the smoke test uses it too.
- New: F10's dialog (`insert.spec.ts`); copy/paste with HTML (`editing.spec.ts`, Chromium only);
  numbering as a WordCraft option, 7.23.aia's own items, Restart / Continue / Set Numbering Value
  (`numbering.spec.ts`). Unit tests for the removed numbering fix-ups are gone with them.
- `e2e/word-clipboard.spec.ts` (Chromium only): the ribbon's Paste of Word's list HTML gives OA list
  items; the ribbon's Copy gives Word's HTML with the list number; Ctrl+Shift+V after Ctrl+Shift+C
  pastes plain text; a Word fill-in pastes as one F9 finds and copies back as a FILLIN field.

### Patent examiner numbering switch

**Replaced on this branch** by WordCraft's Patent examiner numbering option (above); the title-bar
switch below is gone here.

- **Title-bar checkbox "Patent examiner numbering"** (on by default; `localStorage['oa-examiner-numbering']`,
  read by both `docEditor.ts` and `oa-host.js`). Off, OAWriter's numbering is off as a whole: no
  checks after typed "N. ", Enter or clicks (so no keys are held), and form paragraphs inserted into a
  list aren't joined to it.
- WordCraft's *Automatic numbered lists* (`tools.autocorrect` `numbering`) is off while the switch is
  on, as before. Switching off gives back the examiner's own setting, noted when the switch went on
  (`oa-auto-numbered-lists`; default on). WordCraft's Options dialog can't take a host-defined option,
  hence the title bar.
- Tests: `e2e/numbering.spec.ts` (switch off: WordCraft's hanging list, Enter doesn't end it, setting
  remembered across reloads; a form paragraph not joined to the list).

## 2026-11-29: Numbering, form paragraph inserts, undo (PR #2, merge `01dd587`)

Commits `1f2345b`…`685207e`.

### Numbering in the office action layout (Phase D)

See `docs/docx-migration.md` › *Phase D: numbering*. The rules are in `src/editor/numbering.ts` (pure,
unit-tested), wired in `src/editor/docEditor.ts` and `public/wordcraft/oa-host.js`.

- **Typed "N." then Space or Tab** at the start of a line numbers it in the OA layout: the number at 0,
  the text at the 0.5″ tab, and wrapped lines back at 0. If the list above ends at N−1, the line
  continues it; otherwise it starts at N. WordCraft's own numbering autocorrect is turned off (it made
  Word-style hanging lists).
- **The Numbering button continues the count** instead of starting a new list at 1.
- **Enter on an empty numbered line ends the list.** In a sub-level, it goes up a level instead.
- **Levels:** Tab and Shift+Tab give 1. / a. / i. with the template's indents. A line's own indents
  and the List Paragraph style are dropped, because they override the list's indents.
- **Headings are never numbered,** and numbering continues past them. A heading is a paragraph with a
  `HEADING_` bookmark, a Heading 1–9 style, or centered alignment.
- **No flash:** each fix-up reads what it needs first, then sends all its edits to WordCraft together,
  so they show in one frame (`batch` in `docEditor.ts`).
- **Keys typed while a fix-up runs** are held and replayed in order, so typing never lands in the
  wrong place.

### Form paragraph inserts

- **Inserted into a list,** an FP's body paragraphs continue that list. Quotes, centered lines,
  headings and sub-items stay unnumbered. A sub-item is a paragraph with its own indent or its own
  "(A)" / "(a)" / "(1)" / "(iv)" label, as in 7.30.05 (`startsWithItemLabel` in `src/editor/fpDocx.ts`).
- **With nothing to fill in,** the caret goes to the line below the insert. An empty line there is
  used; if text follows, a new body line is added before it. That line is numbered when the insert is
  in a list (`caretBelow` in `insertDocx`). With fill-ins, the first one is still selected, as before.
- **Fixed:** the line after an insert keeps its own formatting. WordCraft's paste used to give it the
  fragment's last paragraph formatting, so an empty numbered line lost its number and a following
  paragraph lost its spacing.
- **Fixed in the data:** no space just inside quotes. The MPEP page puts a line break between `“` and a
  bold `[1]`, which read as `“ [1]”`. This affected 13 FPs, 07-34-03 among them. The fix is in the
  parser (`tidyQuoteSpaces` in `scripts/fpParse.ts`), so it survives a re-download, and
  `src/data/form-paragraphs.json` was rebuilt.

### Undo

- **Cmd/Ctrl+Z no longer reopens closed browser tabs** in Safari. WordCraft left the browser's default
  action on, so once WordCraft had nothing left to undo, Safari ran "Undo Close Tab".
- **One undo removes a whole form paragraph insert,** with the key or the ribbon button. An insert is
  several WordCraft steps, and WordCraft can't merge undo steps. So `oa-host.js` records the insert's
  step count (`oaUndoGroup`) and runs `edit.undoTo` for all of them. Redo does the same.
  - **Ribbon buttons:** these can't be intercepted. After a click, the host checks whether the history
    shows exactly one of the insert's steps undone (or redone) and does the rest.
  - **Redo:** the redos are sent together, because one at a time each redraws the page, which took
    seconds on CI.

### Tests and CI

- **Tests:** 79 unit tests (new: `numbering.test.ts`, quote spacing) and 29 Playwright tests, each run in
  Chromium and WebKit (new: `e2e/numbering.spec.ts`, `e2e/undo.spec.ts`).
- **CI timing:** CI has no GPU, so numbering tests get triple time there (`test.slow`). They wait for
  OAWriter's fix-ups (`oaNumberingBusy`) rather than fixed delays.

### Open items

- **Lost first keystrokes on CI (WebKit, rare; passed on retry).** Typing immediately after an insert
  with nothing to fill in lost its first letters ("ped" for "Typed") in the test "with nothing to fill
  in, the caret goes below…". This still happens even though the test waits for the editor to have
  focus. Not seen locally. It's not yet known whether a person typing right after clicking Insert on a
  very slow machine could hit it. See *Parked* in `docs/docx-migration.md`.
- **Autosave stalled once on CI** (not reproduced). See *Parked* in `docs/docx-migration.md`.
- **6.64.01** has a backwards quote on the MPEP page (`file a ”Computer Program Listing`). It's left as is.
- **Ribbon clicks in tests are simulated.** WordCraft doesn't report where its buttons are drawn, so
  the tests fire a pointer press and release around the command. The real buttons were not clicked
  in tests.
