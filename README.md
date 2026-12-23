# OA Writer

OAWriter is a browser-based editor for drafting USPTO office actions. It is built on [WordCraft](https://github.com/storytold/wordcraft), a .docx editor that opens and saves Word documents directly and behaves like Word. OAWriter adds a TypeScript (React) layer around the editor including a top menu bar and sidebars.

- **Form Paragraph Inserter Sidebar.** Browse and insert form paragraphs. Each form paragraph has a Preview and an Examiner's Note taken from the MPEP. An experimental feature facilitates inserting multiple required form paragraphs at once.
- **Outline and Claims Sidebars (experimental).** The Outline sidebar keeps track of Office Action sections, required form paragraphs, and claim disposition. The Claims sidebar also keeps track of each claim's disposition. The sidebars perform simple validations regarding missing form paragraphs and claim listing errors.

Live at <https://exmr-tools.github.io/OAWriter/>.

## Features

- **No network.** Office actions can hold confidential, unpublished application content. OAWriter **makes no requests to any other server**:
  - There is a Content-Security-Policy to enforce this. It is checked with every merge via end-to-end tests.
  - Documents stay in the browser. Documents autosave to the browser's storage. **Download .docx** saves a copy to your computer.
- **Welcome screen.** On the first visit, a welcome dialog covers the editor while WordCraft downloads (about 20 MB compressed) and starts.
- **Menu Bar.** The menubar is a workaround for not being connected to USPTO databases. Information captured here will ideally come from each OC Set's data.
  - AIA/Pre-AIA selector (used to auto-select template and Form Paragraph type).
  - New from template / Open / Download options.
  - Application No. and Art Unit (used to fill in Header)
  - Autosave in the browser.
  - Space for a "READ ONLY" mode badge
- **Form paragraphs Sidebar.**
  - 839 form paragraphs taken from current online MPEP. Browse them by chapter, category, alphabetical index or subject, or search.
  - Each one has a preview with its examiner note and fill-in prompts.
  - User may click to insert.
- **Outline and Claims Sidebars (experimental).**
  - The Outline sidebar lists section headings with any claims that are rejected, objection to, and/or  indicated allowable. The Claims Sidebar lists similar information, arranged by claim.
  - Clear mistakes are marked in red, contradictions in amber and to-dos in gray.  Mistakes and contradictions are mostly claim listing errors, where the claims an action lists don't match the claims it treats (e.g. a rejection statement that lists claims 1-3 when the discussion actually rejects claims 1-4). They're not a judgement of whether a rejection or objection is correct.
  - The `oa.outline` command communicates headings and numbers to the Outline Sidebar.
- **Header fields.** Application No. and Art Unit in the title bar fill the header's `DOCPROPERTY` fields.

OAWriter runs its own build of WordCraft 0.19.1, made from a copy of WordCraft's source kept in a separate, private repository (`npm run wc:sync` builds it into `public/wordcraft/`). Because OAWriter has the source, each change below can be adjusted or undone, and new ones added. OAWriter's code (named `oa`) is purposefully kept separate from Wordcraft, and WordCraft's files are modified a lightly as possible with one-line hooks, so updates from upstream WordCraft should merge cleanly. The full list, with the reasons for each change, is in that repository's `docs/oawriter.md`. [docs/wordcraft-changes.md](docs/wordcraft-changes.md) covers how OAWriter drives the editor.

- **Form paragraph insertion.**
  - Insertion matches OACS/OC:
    - an `FP_xx_yy` bookmark around the paragraph;
    - Formatting to be set to match current Office Actions
    - each bracket as a bold `FILLIN` field with the note's prompt.
    - After an insert, the first fill-in is selected. If there is no fill-in, the caret goes to the line below.
- **Insert with required paragraphs (experimental).**
    - When applicable, a form paragraph has two buttons: An "Insert FP Only" button and an "Insert with Required FPs" button. The "required" button opens a workflow to insert what its examiner note requires (its *requirements*) (and its section heading).
-  **Undo/redo.**
    -  Inserting a form paragraph (or multiple form paragraphs) doesn't happen piece by piece. OAWriter first builds it as a small, separate .docx from the blank office action template (`src/editor/fpDocx.ts`), with its bookmark, formatting and `FILLIN` fields already in place. It then sends WordCraft a single grouped command (`oa.group`) that pastes the paragraph(s) at the caret, joins them to any list they land in, and puts the caret on the line below (`insertDocx` in `src/editor/docEditor.ts`). WordCraft records the group as one step, so one Undo removes the whole insert and one Redo puts it back.
-  **WordCraft commands.**
    -  Two commands for OAWriter: `oa.insertDocx` inserts a .docx at the caret, and `oa.group` runs several commands as one undo step.
- **OC tab.**
    - A new **OC** Ribbon tab, has been added to the editor. It is populated with **eSignature** (Alt+E) and **eInitials** (Ctrl+Alt+E).
- **Numbering, office action style.**
  - Typing "1. " (or "1." and Tab) starts a list; "5. " continues a list that ended at 4.
  - The number sits at the margin, the first line's text at the 0.5″ tab, and wrapped lines go back to the margin. `a.` and `i.` step in 0.5″ each.
  - The Numbering button continues the count, and headings are skipped without breaking it.
  - Enter on an empty item ends the list.
  - A form paragraph inserted into a list continues it; its quotes aren't numbered.
  - All of this is turned on via **Patent examiner numbering**, an option in File › Options › Proofing › AutoCorrect Options › AutoFormat As You Type. It's on by default and sits under *Automatic numbered lists*. The *Automatic numbered lists* and *Patent examiner numbering* options are exclusive: turning one on turns the other off.
  - The Numbering menu and the right-click menu add Continue Numbering and Set Numbering Value…, with a Set Numbering Value dialog as in Word.
- **Fill-ins.**
  - Wordcraft has been modified to have parity to Word's Fill-in behavior.
    - **F9** moves to the next fill-in (in stock WordCraft, F9 is Update Field). **F10** does the same as F9 and shows the fill-in's prompt in a small dialog: type the answer and press Enter, or Escape to type in the document instead.
    - A click on a fill-in selects all of it.
    - Typing replaces the selected fill-in with plain text.
- **Copy and paste with Word.**
  - Copy puts Word-style HTML on the clipboard, so Word for Windows keeps the formatting, list numbers and fill-ins.
  - Pasting from Word turns its lists into office action list items and its `FILLIN` fields back into fill-ins.
  - Ctrl+Shift+V pastes plain text, which is Word's behavior.
  - The ribbon's and right-click menu's Paste read the system clipboard, not only WordCraft's own.
- **Ribbon.**
  - Ribbon tabs Mailings, Developer and Zotero are hidden by default. Customize Ribbon can show them again.
  - The Help tab shows only the Help button. Check for Updates, Community Discord and Commands are hidden.
- **Mini toolbar.** A new option shows it only for selections made with the mouse, so it doesn't cover a fill-in selected with F9.
- **Browser fixes.** Undo keys no longer also run the browser's Undo (in Safari, that reopened a closed tab), and the page signals when the editor is ready.
- **Build.** Fonts are embedded once instead of twice (1.7 MB smaller), and some dependencies took security updates.
- **Default options.** OAWriter also sets some of WordCraft's options when the editor starts (`public/wordcraft/oa-host.js`):
  - **Every start:** no start screen (it covered the document and took the keyboard) and no Discord button.
  - **First start only** (users can change these in File › Options): Patent examiner numbering on, Automatic numbered lists off, and the mini toolbar for mouse selections only.
- **Word-style editing.** The editor is [WordCraft](https://github.com/storytold/wordcraft). It has been modified as lightly as possible to enable features unique to Patent Examiner Office Action writing. It has a ribbon, page layout, rulers, styles, numbering, fields and bookmarks, and Word's shortcuts.
  - **Fonts:** Tinos and Arimo are installed as stand-ins for Times New Roman and Arial, and ideally would be replaced by system fonts when operating on Windows machines.

## Getting started

```bash
npm install
npm run dev
```

Open <http://localhost:5173/OAWriter/>.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Development server (no Content-Security-Policy, which would block hot reload) |
| `npm run build` | Type-check and production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | oxlint (the built WordCraft files are ignored) |
| `npm test` / `npm run test:run` | Vitest unit tests, in watch mode or once |
| `npm run test:e2e` | Playwright tests against the production build, in Chromium and WebKit. The first time on a machine, run `npx playwright install chromium webkit` |
| `npm run build:fp` | Rebuild `src/data/form-paragraphs.json` from the cached MPEP page. Add `-- --fetch` to download the current page first |
| `npm run make-template` | Rebuild `public/templates/oa-template.docx` from a real office action (`reference-docs/word.docx` by default, not in git), stripping all case data; then the two new-office-action files |
| `npm run wc:sync` | Build the modified WordCraft from a checkout next to this repo (`../wordcraft`, or `WORDCRAFT_DIR`) into `public/wordcraft/`, with its licences and `VERSION`. Add `-- --dev` for a quicker, larger build. Commit the result: the site is deployed from the repository |
| `npm run dev:local` | Development server on port 5174 |
| `npm run make-new-documents` | Rebuild `public/templates/oa-new-aia.docx` and `oa-new-fti.docx` (headings, 7.03 numbered 1, an empty numbered line 2) from the blank template. Run it when the form paragraph formatting or 7.03 changes |

## Project structure

```
public/
  wordcraft/            The modified WordCraft web build (npm run wc:sync), its licences, our host page oa-host.html/js, fonts
  templates/            The office action template (blank: every insert is built on it) and the new office actions
src/
  components/
    editor/             OAEditor: title bar, editor host, form paragraph panel
    form-paragraphs/    Panel, trees (chapters, categories, alphabetical, subject), search
  editor/
    docEditor.ts        The only code that talks to WordCraft (open, save, insert, fill-ins)
    fpDocx.ts           Writes form paragraphs as OOXML for insertion
    numbering.ts        Office action numbering rules (layout, typed numbers, continuing lists)
    docProps.ts         Document properties (Application No., Art Unit)
  data/                 form-paragraphs.json, built from the MPEP
  hooks/                Autosave
scripts/                Form paragraph and template builders
e2e/                    Playwright tests and a synthetic fixture document
docs/                   Design notes
```

## Documentation

- [CHANGELOG.md](CHANGELOG.md): what changed in each merge to `main`, with pointers into the docs and code.
- [docs/docx-migration.md](docs/docx-migration.md): how the app moved to direct .docx editing, phase by phase, and how each part works.
- [docs/wordcraft-changes.md](docs/wordcraft-changes.md): everything OAWriter changes or works around in WordCraft, and why.
- [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md): bundled open-source software and licenses.

Tests and fixtures use synthetic values only (application `17/123,456`, art unit `1234`).

## Deployment

`.github/workflows/deploy.yml` lints and runs the unit and browser tests on every pull request into `main` and every push to `main`. On a push to `main` that passes, it builds and publishes `dist/` to GitHub Pages.
