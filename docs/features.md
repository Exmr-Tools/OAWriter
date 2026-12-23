# OAWriter features: what, why, and where to read more

One entry per feature: what it does, why it is built that way, where the code is, and where the
history is. The details live in the linked docs; this page is the index.

- **Versions** are in `CHANGELOG.md`. Everything up to 0.1.0 (2026-12-01) was built before this
  repository's history starts (its first commit, "OAWriter", is the 0.1.0 app), so those entries
  link to docs, not pull requests.
- **Changes to the WordCraft editor itself** are all listed in `docs/wordcraft-changes.md`.
- **Open work and ideas** are GitHub issues labeled `parked`.

## Foundations

### Editing real .docx files in the browser (0.1.0)

- **What:** the office action is a Word document edited directly in the page, with Word's own
  look (ribbon, rulers, styles, comments, tracked changes). Download .docx saves it.
- **Why:** examiners finish office actions in Word and the Office's tools read the .docx. Editing
  the .docx itself, instead of converting from HTML at the end, keeps fill-ins, bookmarks and
  numbering exactly as Word and OACS expect. WordCraft (Rust compiled to WebAssembly) was chosen
  after comparing editors; SuperDoc was ruled out because its core is no longer open source.
- **Where:** `src/editor/docEditor.ts` drives the editor in a same-origin iframe
  (`public/wordcraft/`, a build of our own WordCraft copy); `public/wordcraft/oa-host.js` runs
  inside it.
- **Read:** `docs/docx-migration.md` › Why, Phase 0 (choosing the editor), Phase 1, Phase A;
  `docs/wordcraft-changes.md`.

### Nothing leaves the browser (0.1.0)

- **What:** no network requests outside the site; the document stays in the browser.
- **Why:** office actions can hold confidential, unpublished application content.
- **Where:** the Content Security Policy in `vite.config.ts` (`cspPlugin`); e2e tests assert zero
  outside requests (`e2e/smoke.spec.ts`).
- **Read:** `docs/docx-migration.md` › Network lockdown; `docs/wordcraft-changes.md` › 4.

### Office action template, header fields, autosave (0.1.0)

- **What:** New starts from the office action template (DETAILED ACTION, the AIA status heading
  and 7.03.aia or 7.03.fti). Application No. and Art Unit in the title bar fill the header's
  `DOCPROPERTY` fields. The document autosaves in the browser (IndexedDB) and comes back after a
  reload.
- **Where:** `public/templates/`, `src/editor/docProps.ts`, `src/editor/persist.ts`.
- **Read:** `docs/docx-migration.md` › Phase 1, Phase C.

## Form paragraphs

### The form paragraph data (0.1.0; requirements in 0.2.0)

- **What:** the 839 current MPEP form paragraphs, parsed from the MPEP's form paragraph chapter
  into `src/data/form-paragraphs.json`: text, fill-in prompts from the examiner's notes, and each
  paragraph's *requirements* (what a note says must go before, after or with it).
- **Why:** the older data had stale and wrong entries; one generated file from the official page
  can be checked and rebuilt.
- **Where:** `scripts/build-form-paragraphs.mjs`, `scripts/fpParse.ts`; the browse trees in
  `src/data/`.
- **Read:** `docs/docx-migration.md` › Phase 2; `docs/data-review.md` (entries checked by hand);
  `docs/fp-requirements.md` (the master list of requirements).

### Inserting a form paragraph the way OACS does (0.1.0; refined in PRs #7, #8)

- **What:** Insert puts the paragraph in at the caret as Word content: an `FP_xx_yy` bookmark
  around it, double spacing with a 0.5″ first-line indent, statute quotes indented and
  single-spaced, each bracket a bold `FILLIN` field. One Undo removes it. It adds no empty
  line: the caret goes to the first fill-in, or to the start of the line below.
- **Why:** office actions written in OAWriter should look like OACS ones to Word and to tools that
  read the `FP_` bookmarks.
- **Where:** `src/editor/fpDocx.ts` (builds a small .docx), `insertDocx` in `src/editor/docEditor.ts`,
  `oa.insertDocx` in our WordCraft copy.
- **Read:** `docs/inserting-form-paragraphs.md` (for anyone building an insert gadget);
  `docs/docx-migration.md` › Phase B. PRs #7, #8.

### Insert with required paragraphs (0.2.0, PR #9)

- **What:** a General Office Action form paragraph gets "Insert with required paragraphs" beside
  "Insert ¶ … only". The first opens a card listing what goes in, in order: the section heading if
  the cursor isn't under it, the required paragraphs, the one clicked. Choices are toggles,
  optional paragraphs Add rows, and paragraphs already in the action aren't inserted again.
- **Why:** examiner's notes say which paragraphs must come together; the card puts them in at once
  instead of the examiner remembering them. Defaults come from what about 15,000 real office
  actions used. The first version (a dialog, 2026-12-15) was removed and redesigned; it is kept in
  `docs/parked/fp-requirements/`.
- **Where:** `src/components/form-paragraphs/RequirementsCard.tsx`, `requirementsPlan.ts`.
- **Read:** `CHANGELOG.md` 0.2.0; `docs/docx-migration.md` › Phase B (Requirements);
  `docs/fp-typical-picks.md`; mock-ups in `docs/design/`.

### Fill-ins (0.1.0; click-to-select in PR #5)

- **What:** after an insert the first fill-in is selected. F9 / Shift+F9 move between fill-ins;
  F10 does the same and shows the prompt. A click on a fill-in selects all of it. Typing replaces
  it with plain text.
- **Why:** OACS habits (F9), and typing straight over the bold placeholder.
- **Where:** `oa.nextFillin` and the click rule in our WordCraft copy; `nextFillin` in
  `docEditor.ts`.
- **Read:** `docs/inserting-form-paragraphs.md` › 4, 5; `docs/wordcraft-changes.md` › 3. PR #5.

## Writing aids

### Office action numbering (0.1.0)

- **What:** typing "1. " starts the office action's own list layout (number at the margin, text at
  the 0.5″ tab, wrapped lines back to the margin); the count continues past headings; inserted
  form paragraphs join the list. Called Patent examiner numbering in WordCraft's AutoCorrect
  options.
- **Why:** Word's automatic lists use a hanging layout that office actions don't.
- **Where:** our WordCraft copy (`crates/engine/src/cmd/oa/`), `src/editor/numbering.ts`.
- **Read:** `docs/docx-migration.md` › Phase D; `docs/wordcraft-changes.md` › Numbering.

### Outline and Claims tabs (0.2.0, PR #1; missing-paragraph notices in PR #9)

- **What:** the side panel's Outline lists the section headings with the rejections, objections
  and allowable subject matter under each; the Claims tab lists every claim with what the action
  does with it. Notices flag mistakes (red), contradictions (amber) and to-dos (gray), including
  required form paragraphs that are missing.
- **Why:** catch what is easy to miss in a long action (a claim discussed but not in the
  statement, a canceled claim still rejected) while writing, from the text alone.
- **Where:** `src/components/outline/`, `src/components/claims/`, rules in `src/editor/claims/`,
  `src/editor/outline.ts`, `src/editor/missingRequired.ts`.
- **Read:** `docs/outline-claims.md`. PRs #1, #9.

### Copy and paste with Word (0.1.0)

- **What:** copies carry Word's own HTML, so numbering, spacing and fill-ins survive a paste into
  Word for Windows, and Word's FILLIN fields paste back as fill-ins. Ctrl+Shift+V pastes plain text.
- **Why:** examiners move text between OAWriter and Word.
- **Where:** `cmd/oa/word_html.rs` in our WordCraft copy; test page `docs/tools/clipboard-probe.html`.
- **Read:** `docs/wordcraft-changes.md` › 2.

## The app around the editor

### Welcome dialog and loading (0.2.0, PRs #2, #3, #6)

- **What:** on the first visit, a dialog with the main features and a real download progress bar;
  the editor can't be used until it is ready, and a failed load says why.
- **Why:** the editor is a large download; a frozen "Loading…" looked broken.
- **Where:** `src/components/ui/WelcomeDialog.tsx`.
- **Read:** `CHANGELOG.md` 0.2.0; screenshots in `docs/images/`. PRs #2, #3 (compressed-download
  test), #6 (fonts error fix).

### Deploy, tests and versions (PRs #4, #10)

- **What:** every merge to `main` runs the unit and browser tests and deploys to GitHub Pages; the
  browser tests run on six machines. Versions follow MAJOR.MINOR.PATCH.
- **Where:** `.github/workflows/`; `e2e/`; `src/__tests__/`.
- **Read:** `docs/docx-migration.md` › Testing, Phase C; `CHANGELOG.md` › How versions work.
  PRs #4, #10.
