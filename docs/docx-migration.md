# OAWriter: moving to direct .docx editing

Status: Phases 0–C are done and live at https://exmr-tools.github.io/OAWriter/ (merged to `main` in PR #1, 2026-11-28).

## Why

OAWriter used Plate.js to edit HTML-like content and converted it to .docx only on export. Formatting drifted on the way to Word, and a document opened from Word came back changed. An office action is a Word document, so the editor now edits the Word XML (OOXML) itself.

Requirements:

- **Free:** open source with a permissive license.
- **Small and fast:** loads quickly from GitHub Pages.
- **Self-contained:** the editor makes **no requests to any other server**. Unpublished applications are confidential, so the only thing the site loads is its own files. Documents stay in the browser.

## Phases

| Phase | What | State |
|---|---|---|
| 0 | Spike: compare in-browser .docx editors | Done: **open-docx-editor 0.9.1** |
| 1 | Swap the editor | Done |
| 2 | Rebuild the form paragraph data | Done |
| A | Replace open-docx-editor with **WordCraft 0.19.1** | Done |
| B | Form paragraph inserter (FILLIN fields, `FP_` bookmarks, F9 navigation) | Done |
| C | Cleanup and deploy | Done |
| D | Numbering: OA list layout, typed "N. ", continuing lists, form paragraphs in lists | Done (not yet deployed) |

Each phase is planned and reviewed before work starts.

---

## Phase 0: choosing the editor

We tried several in-browser .docx editors against a set of reference office actions (one real one, kept out of git, plus five public ones). We checked round-trip fidelity, how fields and bookmarks are handled, bundle size, license, and network behavior.

**open-docx-editor 0.9.1** (MIT, built on ProseMirror) won:

- It opens and saves .docx directly and keeps the parts it doesn't edit.
- It understands fields (including `DOCPROPERTY` in headers) and bookmarks, which OACS-style documents depend on.
- It runs entirely in the browser with no services. Its bundled web fonts can be turned off.

---

## Phase 1: the editor swap

### What the app is now

- **The document:** a real .docx, edited in place with the engine's own ribbon (Home, Insert, Layout, File, …). The old custom toolbar was removed rather than rebuilt.
- **The title bar** (OAWriter's own UI):
  - **AIA / FTI** toggle.
  - **New from template:** starts a fresh office action from `public/templates/oa-template.docx`.
  - **Application No.** and **Art Unit** inputs: these fill the page header. The header uses the `DOCPROPERTY` fields `FormattedApplicationNumber` and `HeaderArtUnit` (same as OACS), so the values are written to the document's custom properties (`docProps/custom.xml`). The document body isn't touched. An 8-digit number is formatted as `NN/NNN,NNN`.
  - **Save status** and the **Form paragraphs** panel toggle.
- **Open / save:** the engine's File menu. "Open" loads a .docx from disk, and "Create a Copy" downloads the current document.
- **Autosave:** the current document is kept in the browser's IndexedDB (database `oawriter`, store `docs`). It saves 1 second after the last change and again when the tab is hidden or closed, and it is restored on reload.

### How it's wired

| File | Role |
|---|---|
| `src/editor/docEditor.ts` | Thin adapter around open-docx-editor: `mountDocEditor()` and the `DocEditor` interface (`open`, `save`, `dirty`, `markSaved`, `focus`, …). The rest of the app only talks to this. |
| `src/editor/DocxEditorHost.tsx` | React component that mounts the editor once. |
| `src/editor/EditorContext.tsx` | `useDocEditor()` for components that need the editor. |
| `src/editor/docPropsXml.ts`, `docProps.ts` | Read and write custom document properties (header fields). |
| `src/editor/persist.ts`, `src/hooks/useAutoSave.ts` | IndexedDB autosave. |
| `src/components/editor/OAEditor.tsx` | Title bar, template loading, header updates. |
| `scripts/make-template.mjs` | Builds the committed template (see below). |

Details worth knowing:

- **Header updates:** to update the header, the app saves the document, rewrites `custom.xml`, and reopens the document so the engine recalculates the header fields. Updates run one at a time in a queue. They are applied only when focus leaves the Application/Art Unit pair, and focus is put back afterwards. Without this, reopening moved the cursor into the document and the next keystrokes landed in the body.
- **Template:** `npm run make-template` derives `oa-template.docx` from a real office action. It keeps the styles, numbering, header and footer, empties the body to one paragraph, and replaces the header values with `XX/XXX,XXX` / `XXXX`. It also strips metadata. If any identifier from the source document survives, the script refuses to write the template. The source document (in `reference-docs/`) is gitignored, and only the scrubbed template is committed.
- **Styling:** Tailwind is used without its "preflight" reset, which broke the editor's layout. Its `img { display:block }` rule pushed numbered paragraphs onto a new line. OAWriter's own UI opts in to a small reset with the `oa-ui` class.

### Network lockdown

- **Content-Security-Policy:** the production build adds one: `default-src 'self'`, `connect-src 'self'`, `form-action 'none'`, etc. The browser itself blocks any attempt to reach another server. The CSP is added only to the production build (`vite.config.ts`, `cspPlugin`), because the dev server needs inline scripts.
- **No web fonts:** the engine's web fonts are disabled, so documents render in the fonts installed on the machine.
- **Node polyfills** and the other Plate-era dependencies were removed.

### Removed

Plate.js and its plugins, the custom toolbar, the placeholder plugin, the old docx import/export code (`src/lib/docx*`), and utility libraries that were no longer used (clsx, tailwind-merge, cva, lucide-react).

---

## Phase 2: form paragraph data

The form paragraph library was rebuilt so Phase B can insert form paragraphs as proper Word content.

### Problems with the old data (`mpep-paragraphs.json`)

- **Hard line breaks:** source-HTML line breaks inside sentences.
- **Bold citations:** statute citations were bold. On the MPEP site that's just link styling; office actions show citations plain.
- **Formatting loss:** underlined words ("not", "only") were dropped.
- **Broken brackets:** 8 brackets were mangled by the page's markup (`<b> [2</b>]`).
- **No prompts:** OACS needs a prompt for each FILLIN field.
- **Bad prerequisites:** "must be preceded by" form paragraphs came from a text regex, which missed cases and produced junk such as `7.03.`.
- **Missing entries:** 8 form paragraphs were missing, and some IDs had trailing spaces.
- **Size:** all 1.2 MB was bundled into the main JavaScript.

### The new pipeline

```
MPEP form paragraph chapter (HTML)
   │  npm run build:fp -- --fetch     (download once into scripts/.cache/, gitignored)
   ▼
scripts/fpParse.ts                     (parser, unit-tested)
   ▼
src/data/form-paragraphs.json          (committed, minified)
   ▼
src/data/loadFormParagraphs.ts         (loaded on demand as its own chunk)
```

- **Source:** https://www.uspto.gov/web/offices/pac/mpep/mpep-9095-Form-Paragraph-Chapter.html. The JSON records the URL, the page's "Last Modified" date (03/09/2026), a sha256 of the page, and the build date.
- **Rebuilding:** `npm run build:fp` without `--fetch` rebuilds from the cached copy, so builds are reproducible. Each build prints a report: counts, excluded entries, renamed entries, fallback prompts, literal brackets, and tree references that don't resolve.
- **Whitespace:** the page's markup is indented, so its line breaks read as spaces. The parser collapses them, tidies spaces before punctuation and after "(", and drops spaces just inside quotes. That last fix catches the page's line break between `“` and a bold `[1]`, which showed as `“ [1]”` (07-34-03 and 12 others; `tidyQuoteSpaces`). The curly `“` is never followed by a space. A straight `"` is judged by the characters around it, since a few on the page are never closed (24.07).

### Data model (`src/types/formParagraph.ts`)

```ts
interface FormParagraph {
  id: string            // "7.15.aia"
  chapter: string       // "7"
  title: string
  regime?: 'aia' | 'fti'
  blocks: FpBlock[]     // what gets inserted
  fields: FpField[]     // one per bracket number
  examinerNote: string[]
  requirements: FpRequirement[]
  text: string          // plain text with [n], for search and preview
}
FpBlock  = { kind: 'para' | 'quote' | 'center', indentPt?, runs }
FpRun    = { text, italic?, underline?, sup? } | { field: n }
FpField  = { n, prompt, fromNote }
FpRequirement = { note, position, strength, pick, ids, options, when?, approximate? }
// position: before | after | with; strength: must | should | may; pick: all | one | oneOrMore
```

`bookmarkName(id)` gives the OACS bookmark name: `7.15.aia` → `FP_07_15_AIA`, `6.52` → `FP_06_52`.

### Parsing rules

- **Formatting:** bold is dropped (it's link styling). Italic, underline (`span.Underline`) and superscript are kept. Whitespace is normalized.
- **Brackets:** `[n]` becomes a field, including brackets split across tags. Non-numeric brackets (`[patent or]`, `[n]`, `[l]`) stay as literal text.
- **Blocks:** statute quotes (`blockquote`) become `quote` blocks, centered lines become `center` blocks, and indented paragraphs keep their indent.
- **FILLIN prompts** are built from the examiner note the way OACS does it:
  - "In bracket 1, insert the claim numbers which are under rejection." → "Insert the claim numbers which are under rejection."
  - `--clearly anticipated--` → `—clearly anticipated—`.
  - Prompts are capped at 255 characters.
  - The result matches the prompts in a real OACS office action character for character.
- **Fallback prompts:** brackets the note doesn't explain get `Fill in [1] (after "…The drawings filed on")`.
- **Requirements** (called prerequisites until 2026-12-19): the form paragraphs a note names as going before this one ("must be preceded by", "must follow 7.81"), after it ("must be followed by", "Form paragraph 6.40 must follow", "conclude with") or with it ("used with", "also use"). Each records how strongly (must / should / may), whether the examiner takes all, one, or one or more of the options ("either … or …", "one or more of 7.122 – 7.126"; ranges are expanded), and any condition ("For applications claiming priority …", "… when, despite the absence of the word means …"). Sentences that say "instead", "in lieu of", "do not use" or "does not need" are not requirements. Ids are found from the note's links and from real form paragraph numbers written without one. `docs/fp-requirements.md` is the readable master list, with section headings and requirements of requirements.
- **Excluded and normalized entries:** "[Reserved]" entries are excluded. A leading zero is normalized (`08.23.03` → `8.23.03`). Where a heading's number differs from its page anchor, the heading wins.

### Results (from the last build)

| | |
|---|---|
| Entries on the page | 844 |
| Form paragraphs built | 839 |
| Excluded (reserved) | 5: 2.13.01, 2.13.02, 2.14, 7.05.018, 2.13d |
| Heading ≠ anchor | 6: 7.27→7.27.aia, 12.111→12.211, 14.01.04→14.01.04.fti, 14.30→14.30.fti, 15.75.01fti→15.75.01.fti, 24.04→24.17 |
| Brackets | 1394: 843 with note prompts, 551 with fallback prompts |
| Literal brackets | 14.26.02, 22.11, 23.14, 23.14.01 |
| Form paragraphs with requirements | 324, all resolved (2026-12-19; 234 "prerequisites" before) |

### Panel changes

- **Loading:** the form paragraphs load the first time the panel opens ("Loading form paragraphs…"). The main bundle went from 731 KB to 530 KB gzipped. The form paragraphs are a separate 223 KB gzipped chunk, served by the same site, so this is still not a request to any other server.
- **Search:** covers number, title and text.
- **Preview:** selecting a form paragraph shows its text, with each bracket as a chip, followed by the list of FILLIN prompts. A chip is amber when its prompt comes from the examiner note and grey when it's a fallback.
- **Retired entries:** tree entries that the current MPEP no longer has are greyed, struck through, and can't be selected. Their tooltip reads "Not in the current MPEP (… last modified …)". The trees reference 6 such IDs in Categories (6 in Categories-AIA), 106 in Alphabetical and 30 in Subject, mostly chapter 26 and the 12.1xx appeal paragraphs.
- **Not yet enabled:** inserting into the document comes in Phase B.

### Removed

`scripts/scrape-mpep.mjs`, `src/data/mpep-paragraphs.json`, `src/types/mpep.ts`.

---

## Editor fixes after Phase 2 (open-docx-editor, superseded)

Testing open-docx-editor in Safari turned up a run of cursor problems, each needing its own workaround: the cursor drawn in front of a new list number, cursor heights that varied, list numbers that couldn't be selected, and copy/paste dropping numbering. Scrolling and the ruler also needed fixes. These all come from drawing the document as HTML and leaving the cursor to the browser, so we looked at editors that lay out and draw the page themselves.

- **SuperDoc** was ruled out: since mid-2026 its core is a proprietary engine (`@superdoc/docx-engine`) whose license bans AI-assisted analysis and benchmarking.
- **WordCraft** (Rust, drawn on a canvas with WebGPU/WebGL2; MIT OR Apache-2.0) passed a spike in Safari's engine and Chromium. The cursor lands after the new number at text height, triple-click selects the paragraph with its ¶ and pasting keeps the numbering, and it has both rulers, real pages, scrolling and offline spellcheck. It made zero outside requests.

The open-docx-editor version is in git history (`f654fee`).

---

## Phase A: WordCraft

Every difference from vanilla WordCraft, and why, is listed in [wordcraft-changes.md](wordcraft-changes.md).

### How it's wired

- **WordCraft build:** `public/wordcraft/` holds a web build of our modified WordCraft 0.19.1 (`npm run wc:sync`): the wasm (60 MB, about 20 MB gzipped), its JS glue, `snippets/` and `licenses/`. `VERSION` records the source commit and sha256 sums. Vite copies the folder as-is into `dist/wordcraft/`. (Until 2026-12, this was the published 0.19.1 release, unmodified.)
- **Our host page:** `public/wordcraft/oa-host.html` and `oa-host.js` replace WordCraft's `index.html`, whose inline boot script our CSP would block. The host page has its own strict CSP (adds only `'wasm-unsafe-eval'`, which lets it compile its own WebAssembly). `oa-host.js`:
  - writes WordCraft's stored preferences before it starts: no start screen (it would cover the document and take the keyboard) and no community (Discord) button;
  - drops the Cmd/Ctrl+V key press so a paste happens once (upstream bug [#4523](https://github.com/storytold/wordcraft/issues/4523), fix in unmerged PR #4525; remove the workaround once it ships);
  - installs Tinos and Arimo (`public/wordcraft/fonts/`), the metric-compatible stand-ins for Times New Roman and Arial, so lines and pages break as in Word.
- **The iframe:** `src/editor/docEditor.ts` frames `oa-host.html?host=parent` (same origin). WordCraft's host messages carry the document both ways: we post `wordcraft:open` with bytes, and it posts `wordcraft:save` with bytes instead of downloading, plus `wordcraft:dirty`. Commands go through `window.wordcraft.execute(...)` in the iframe. Each open adds a document in WordCraft, so the wrapper closes the others afterwards.
- **Autosave:** the first edit after a save sends `dirty: true`; after 1 s OAWriter runs `file.save` and stores the bytes in IndexedDB. Ctrl+S in the editor also saves to the browser. Closing the tab with unsaved changes asks first.
- **Header fields:** Application No. and Art Unit are set with `file.properties` and the header's `DOCPROPERTY` fields refreshed with `references.updateFields`. No reopen, so undo history survives.
- **Title bar:** New from template, **Open .docx…**, **Download .docx** (named from the application number), AIA/FTI, Application No., Art Unit, Form paragraphs. WordCraft's Save As and exports (PDF, …) become browser downloads.
- **Network lockdown:** the main page's CSP adds `frame-src 'self'`; the host page's CSP allows only its own files. WordCraft's web build has no network features (Zotero is desktop-only, Dictate isn't implemented, no updater).

### Known gaps

- **Section 508:** in a browser, a canvas exposes only one "textbox" to screen readers. WordCraft builds a full accessibility tree (AccessKit) but only hands it to desktop screen readers. A web bridge (a hidden ARIA mirror of that tree) is deferred, ideally built upstream.
- **Pasting from other programs** comes in as plain text (upstream; fixed by the same PR #4525). Pastes within the document keep formatting and numbering.
- **Saving rewrites the package:** WordCraft writes every part itself (header parts are renumbered, unknown ignorable XML and Word's paragraph IDs are dropped). Fields, bookmarks, content controls, styles and numbering survive.
- **Cmd+→** moves a word instead of to the end of the line, and clicking a list number doesn't highlight the numbers.
- **FILLIN:** F9 updated fields rather than moving to the next fill-in (fixed in Phase B).

### Removed

`open-docx-editor` and the `prosemirror-*` packages, the engine's CSS fixes in `src/index.css`, and the DOM-based scroll and Safari-caret tests.

---

## Phase B: inserting form paragraphs

### What Insert does

- **Formatting, as in OACS** (checked against the reference office actions):
  - an `FP_xx_yy` bookmark around the form paragraph (`FP_07_15_AIA`); if the name is taken, `_2`, `_3`, …;
  - body paragraphs double-spaced (line 480) with a 0.5″ first-line indent, plus any sub-item indent from the data;
  - statute quotes indented 0.5″ on both sides and single-spaced;
  - centered lines double-spaced;
  - each bracket as a bold `FILLIN "<prompt>" \d "[ n ]"` field (straight quotes in a prompt become curly ones so they don't end the field code);
  - italic, underline and superscript runs kept.
- **Headings** (the panel's Insert heading): centered, bold italic, double-spaced, kept with the next line, in a `HEADING_<WORDS>_` bookmark (40 characters at most, as Word allows).
- **Where it goes:** on an empty line, there (you stay on the empty line for the next insert); in a line with text, after that paragraph.
- **Numbering:** on an empty numbered line, the form paragraph's first paragraph takes the number; its other paragraphs don't. On a plain line it's unnumbered. (Replaced in Phase D: inserted into a list, every body paragraph is numbered.)
- **Requirements** (prerequisites, until 2026-12-19; built again 2026-12-19): a General Office Action form paragraph under a section heading, or with requirements, gets **Insert with required paragraphs** (or **Insert heading and ¶ …**) beside **Insert ¶ … only**. The first opens a card (`RequirementsCard.tsx`) planned by `requirementsPlan.ts`: the section heading when the caret isn't under it, the required paragraphs (and theirs), then the one clicked; a requirement is met by a form paragraph anywhere in the document (found by its `FP_` bookmark; a "Claim Interpretation" heading counts as 7.30.03.h). Paragraphs that go elsewhere (`requiredElsewhere.ts`: 7.03.aia, and 7.30.03.h–7.30.06 for 7.34.23) aren't inserted; the Outline flags them, and any required neighbour missing from the document (`missingRequired.ts`), in red. The whole card is one insert: one `oa.group`, one Undo. **Insert ¶ … only** puts in the clicked item alone, as Insert did from 2026-12-15. The old dialog is in `docs/parked/fp-requirements/`.
- **Afterwards:** the first fill-in of what was inserted is selected, so you can type straight away. Typed text is plain, not bold like the `[ n ]` placeholder. With nothing to fill in, the caret goes to the end of the insert; Enter starts the next paragraph (numbered in a list). An insert on an empty line takes its place, so no empty (numbered) line is left behind (2026-12-15; before, the caret went to a new numbered line below, left hanging when nothing was typed there).
- **The line after the insert keeps its formatting.** WordCraft's paste gives it the formatting of the fragment's final empty paragraph (an empty numbered line lost its number; a following paragraph its spacing), so OAWriter notes it before the paste and puts it back.

### How it's wired

- **`src/editor/fpDocx.ts`** writes the form paragraph as OOXML and packs it into a copy of the OA template (so "Normal" and the numbering are the office action's).
- **`docEditor.insertDocx`** opens that .docx as a second WordCraft document, selects its paragraphs, runs `edit.copy`, switches back, pastes, and closes it. Fields and bookmarks survive, it takes about 0.15 s, and **Undo removes it** in one Cmd/Ctrl+Z (since Phase D; it's several WordCraft steps: the paste, then the first paragraph's formatting, which the paste takes from the line it lands on and is reapplied, then any numbering). WordCraft keeps this copy internally: **your system clipboard is not touched**.
- **Numbered lines** are detected with `list.get`, which also sees numbering that comes from a style (OANumbered). (Phase D: see there.)
- **F9 / Shift+F9:** `oa-host.js` catches them in the editor (instead of WordCraft's Update Field) and posts `oa:f9`; F9 in OAWriter's own UI does the same. `nextFillin` walks `fields.next` / `fields.previous`, skips non-FILLIN fields and wraps once, then tells `oa-host.js` a fill-in is selected. The next printable key unbolds the selection and inserts the key (keys typed meanwhile are queued in order); a click or any other key cancels this. Undo takes the typed text first, then the unbolding.
- **Panel:** `FpInserter` is async (`insert(item)`: one form paragraph or heading); the Insert button shows "Inserting…" while busy, and the panel counts finished inserts in `data-inserts` (used by tests).

### Known gaps

- Inserting briefly makes the fragment the active WordCraft document; the screen may flicker for a frame.
- Fill-in prompts aren't shown in OAWriter (the examiner note in the panel has them). In Word, the downloaded document's FILLIN fields still prompt as usual when updated.

---

## Testing

| Command | Covers |
|---|---|
| `npm run lint` | oxlint (the vendored WordCraft files are ignored) |
| `npm run test:run` | 76 Vitest tests: the numbering rules (`numbering.ts`); document-property helpers and template invariants; the form paragraph .docx writer (`fpDocx`: spacing and indents, FILLIN code and bold results, bookmarks and dedupe, escaping, headings, the fragment package); the form paragraph parser (real MPEP markup snippets); prompt helpers; `bookmarkName`; data invariants on the built JSON; a snapshot of unresolved tree IDs; the tree builder and search hook |
| `npm run test:e2e` | 29 Playwright tests against the production build, run on a local preview server, each in Chromium (Chrome, Edge) and WebKit (Safari). First time on a machine: `npx playwright install chromium webkit` |

The e2e tests drive WordCraft through `window.wordcraft` in the iframe (`e2e/helpers.ts`):

1. The template loads with **zero external requests**, and Times New Roman and Arial have metric-compatible stand-ins.
2. Typing autosaves and the document comes back after a reload.
3. Application No. and Art Unit fill the header (the saved `DOCPROPERTY` results) without changing the body.
4. A synthetic fixture (`e2e/fixtures/fixture.docx`) opens through the title bar and downloads with its numbering, fields (FILLIN, FORMTEXT, MACROBUTTON), bookmarks and content controls intact.
5. The form paragraph panel previews 7.15.aia with 4 bracket chips, with zero external requests.
6. The ruler is shown by default.
7. Enter at the end of a numbered item puts the caret after the new number, at the same height as on a line with text (WordCraft's reported caret position).
8. Copying a numbered paragraph and pasting it pastes once and keeps the numbering.
9. Inserting 7.15.aia saves the `FP_07_15_AIA` bookmark, 4 FILLIN fields with the note prompts and bold `[ n ]`, double spacing and the first-line indent; fill-in 1 is selected; only the office action stays open; zero external requests.
10. Typing replaces the selected fill-in with plain (not bold) text; F9 moves to fill-in 2 and Shift+F9 back (wrapping).
11. **Insert ¶ … only** puts in only the form paragraph clicked (7.21.aia: no 7.03.aia or 7.20.aia), and one Undo removes it. **Insert with required paragraphs** puts in the heading, 7.20.aia and 7.21.aia, the cursor on 7.21.aia's first fill-in, and one Undo removes all three (`e2e/insert-required.spec.ts`); the Outline flags a missing 7.03.aia or 7.20.aia (`e2e/outline.spec.ts`).
12. Inserting the same form paragraph twice gives `FP_07_03_AIA` and `FP_07_03_AIA_2`.
13. On an empty line numbered by its style (OANumbered), the inserted form paragraph keeps the numbering.
14. Typing "1. " starts an OA-layout list (the "1. " is removed); Enter on an empty item ends the list; "3. " after a plain paragraph continues at 3.
15. A typed "1. " after a gap starts again at 1, and "7. " starts at 7 (the saved document has the start override).
16. The Numbering button after a centered heading continues the list above (3), and numbering a selection that includes the heading leaves the heading unnumbered.
17. "1." then Tab, and later "2." then Tab, number the lines 1 and 2 in the same list.
18. A typed "2. " after a heading continues the list above it.
19. Tab on a new item gives level a., laid out by the list (no indent of its own).
20. A form paragraph with quotes (7.30.01) inserted on an empty numbered line: its body paragraphs continue the list, the quotes stay unnumbered, and the numbered paragraphs have no first-line indent of their own.
21. **Insert all** (7.15.aia, with its heading) after items 1–2: the heading is unnumbered, and the body paragraphs continue at 3, 4, 5….
22. A form paragraph inserted on a plain line is not numbered.
23. A document's own lists (the fixture) are left as they are.
24. Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z in the editor undo and redo there, and every press (also with nothing left to undo) has the browser's default action cancelled.
25. Cmd/Ctrl+Z on OAWriter's own buttons is cancelled; in a text field (the search box) the browser's own undo still works.
26. 7.30.05 inserted into a list: its (A)–(C) paragraphs stay unnumbered and the count continues after them; one Cmd/Ctrl+Z removes the whole insert, and Shift+Cmd/Ctrl+Z puts it back; so do the ribbon's Undo and Redo.
27. After typing in an inserted form paragraph, undo (key or ribbon) takes back the typing, then the whole insert at once.
28. With nothing to fill in (7.30.05) on an empty numbered line, the insert goes in front of it and that line is left below, numbered next, with the caret on it. Every insert leaves one empty line below it.
29. With nothing to fill in, inserted before a following paragraph: the caret goes to a new plain body line, and the following paragraph keeps its formatting.

Tests use synthetic values only (`17/123,456`, art unit `1234`). Real office actions live in `reference-docs/`, which is gitignored.

## Phase C: cleanup and deploy

- **Cleanup:**
  - Removed the Vite starter assets (`src/assets/vite.svg`, `public/icons.svg`), an empty `src/components/file-management/` folder, and the unused `@testing-library/user-event`.
  - Rewrote the README for the WordCraft app.
- **Deploy gate:** `.github/workflows/deploy.yml` now has a `test` job: lint, unit tests, and the browser tests in Chromium and WebKit (on Linux). The `deploy` job runs only if it passes, and only for pushes to `main`. A pull request into `main` runs the tests without publishing. Node 22. The CI runner has no GPU, so WordCraft draws in software; Chromium is about 3× slower there (WebKit less so). On CI, test timeouts and waits are tripled (`ci()` in `e2e/helpers.ts`) and a failing test retries once. First CI run: WebKit passed 13/13 and Chromium 10/13; the 3 Chromium failures were timeouts.
- **First load:** the editor's wasm is 71 MB (25 MB gzipped). `oa-host.js` shows download progress ("Loading editor… N%") and an error message if it fails. GitHub Pages serves it gzip-compressed (25 MB on the wire, checked after the first deploy), so no compression workaround is needed. Pages caches it for 10 minutes, then revalidates by ETag, so later visits don't download it again unless it changed.
- **Data review** ([data-review.md](data-review.md)), decided 2026-11-28:
  - retired tree entries stay greyed out;
  - the 551 fallback prompts are accepted as they are;
  - the MPEP's numbers are kept (12.211, 24.17), not the old anchors.
- **Phase B checked in Word by the user:** bookmarks and FILLIN prompts work.
- **Live site check (2026-11-28, WebKit and Chromium):**
  - zero requests outside the site, and no page errors;
  - cold load to a ready editor in 1–3 s on a fast connection;
  - inserting 7.15.aia with "Insert all" adds 7.03.aia, 7.06 and 7.15.aia;
  - typing fills fill-in 1, and F9 selects `[ 2 ]`;
  - the downloaded .docx has the three `FP_` bookmarks and the remaining FILLIN fields.

### Parked

- **First keystrokes lost after an insert on CI (2026-11-29, WebKit, passed on retry).** The test "with nothing to fill in, the caret goes below the form paragraph…" typed "Typed" right after inserting 7.30.05, and the editor got "ped". The test already waits for the editor's document to have focus, so WordCraft may still be busy finishing the insert when the first keys arrive. Not seen locally. Next step if it recurs: find what WordCraft is still doing at that point, and have the insert (or the test) wait for it, for example by checking that the caret is where the insert left it before typing.
- **Autosave stalled once on CI (2026-11-29, not reproduced).** In one CI run (Chromium, no GPU), the status said "Saved in browser" at the start of a numbering test, and the browser copy stayed at that version for the next 2½ minutes of edits. It didn't happen locally, even with the CPU slowed 8×. A possible cause: a save that never completes. Autosave is only scheduled when WordCraft goes from saved to unsaved, so a stuck save would stop later autosaves. Closing the tab still warns, because WordCraft still has unsaved changes. If it's seen in real use: add a watchdog that times out a stuck save and saves again while WordCraft reports unsaved changes. The numbering test now saves with Ctrl/Cmd+S instead of waiting for autosave.
- Section 508.
- Removing the paste workaround once WordCraft PR #4525 ships.

## Phase D: numbering

Asked for by the user after testing numbering on ordinary text in an ordinary .docx, plus form paragraphs in lists. Rules in `src/editor/numbering.ts` (pure, unit-tested); `docEditor.ts` applies them; `oa-host.js` says when to look.

### What it does

- **One OA layout.** New numbering uses the office action list: the number at the margin, the first line's text at the 0.5″ tab, wrapped lines back at the margin; `a.` and `i.` each 0.5″ further in. That's the template's "OC List Gallery" list (also in the real office actions: `left 0, firstLine 0, num tab 720`). A document without one gets an "OA Numbering" list in that layout (`list.define`).
- **Typing "N. " or "N." then Tab** (1–999) at the start of a line numbers it N, and the "N. " (or "N." and the tab) is removed:
  - if the last level-1 OA item above (looking past headings and plain paragraphs) shows N−1, the line joins that list, so "5. " after a list ending at 4 continues it;
  - otherwise it starts at N (`para.restartNumbering` for 1, `para.setNumberingValue` otherwise).
  - WordCraft's own numbering autocorrect (Word's hanging layout, always a new list) is turned off.
- **Enter on an empty numbered item ends the list**, as in Word (on a sub-level it moves up a level). WordCraft kept adding numbered lines.
- **The Numbering button continues the count:** a paragraph it numbers joins the list of the nearest OA item above, past headings, with the OA layout. Restart at 1 and Set Numbering Value still work.
- **Headings are never numbered and don't break the count.** Headings are centered lines, Heading 1–9 styles and form paragraph headings (`HEADING_` bookmarks). After "1, 2, *heading*", the next number is 3.
- **Levels:** paragraphs that join a list lose their own indents (which would override the list's and stop Tab from changing the indent) and the List Paragraph style. So Tab / Shift+Tab give `a.` / `i.` at the list's positions. This was the "1./a./i. don't indent" report.
- **Form paragraphs in a list.** Inserted on an empty numbered line, or after a numbered paragraph (looking past headings and empty lines), every body paragraph continues that list, without its 0.5″ first-line indent (the list's tab does that). Quotes, centered lines, headings and sub-items (indented, or starting with their own label such as "(A)", "(a)", "(1)" or "(iv)", as in 7.30.05) are not numbered. On a plain line nothing is numbered, as before. A line numbered by its style (OANumbered) is continued with that style.
- **Left alone:** lists that come with a document, bullets, and anything not touched by the above.

### How it's wired

- **`oa-host.js`** asks OAWriter to check in three cases:
  - after a Space or Tab that follows a typed "N." at the start of a line;
  - after an Enter on a line with nothing typed on it;
  - after each click (pointer down records which paragraphs are numbered; pointer up compares).

  Each fix-up's edits are sent to WordCraft together, so they show in one frame (no flash of the "1." being removed and the number appearing). Keys typed while OAWriter checks are **held and then replayed in order** (`text.insert`, `text.newParagraph`, `text.tab`, `text.backspace`), so fast typing lands in the right place. Each check is a handful of WordCraft commands, about one frame each (~20 ms in Safari).
- **The Numbering button vs Restart at 1:** both can give a paragraph a new list in the OA layout. The difference is whether the paragraph was numbered before the click: if not, it was the button, and the paragraph is moved to continue the list above.
- **Numbers aren't exposed by WordCraft.** OAWriter computes them from list membership, order, level and each list's start (`computeNumbers`). A start value set with Set Numbering Value isn't reported by `list.get`; OAWriter remembers the ones it sets itself. If a value set by hand makes the computed number wrong, a typed "N. " still shows N, because it then sets the value explicitly.
- **Undo:** each fix-up is a few undo steps; e.g. typed "5. " undoes as the numbering, then the deleted "5. ".
- **One undo for a form paragraph insert.** An insert takes several WordCraft steps (paste, first paragraph's formatting, numbering), and WordCraft can't merge steps (macros don't either). So OAWriter counts them, and `oa-host.js` makes the next Cmd/Ctrl+Z run `edit.undoTo { count }` while the undo history is exactly as the insert left it. Shift+Cmd/Ctrl+Z (or Ctrl+Y) then redoes all of them. After other edits, undo goes back through those one at a time as usual, and the insert is again undone in one go when it's reached. The ribbon's Undo and Redo buttons do the same: WordCraft undoes or redoes one step, and OAWriter, seeing that it was the insert's first, does the rest straight after.

### Known gaps

- Numbering that comes from a paragraph style (OANumbered, as in the test fixture) isn't seen by `docInspect`, so typed "N. " and the Numbering button don't continue such lists (form paragraph insertion does). Real office actions number paragraphs directly.
- A ribbon command clicked while held keys are being replayed (a fraction of a second after fast typing) can apply before them.

## Cmd+Z reopening a closed tab (fixed after Phase D)

- **Seen by the user:** pressing Cmd+Z repeatedly sometimes reopened a recently closed browser tab.
- **Cause:** WordCraft runs its undo on the key press but leaves the browser's default action on. Once the browser has nothing of its own to undo (in WordCraft's hidden input, or on a button or the page), Safari's Edit › Undo falls through to "Undo Close Tab".
- **Fix:**
  - `oa-host.js` cancels the default action of Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y (`preventDefault` only, so WordCraft still gets the key; its undo and redo were checked in both engines).
  - OAWriter's page does the same outside text fields. The search box and the Application No. / Art Unit fields keep the browser's own undo.
- **Not checked automatically:** the tab itself (the test browsers have no tab history); tests check that every press is cancelled.

