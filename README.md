# OA Writer

A browser-based editor for drafting USPTO patent office actions. It edits the Word document (.docx) directly and works like Word. A panel of MPEP form paragraphs inserts them in the house style, with fill-ins you step through with F9.

Live at <https://exmr-tools.github.io/OAWriter/>.

## No network

Office actions can hold confidential, unpublished application content. OAWriter **makes no requests to any other server**:

- The site loads only its own files. A Content-Security-Policy on both pages enforces this, and the end-to-end tests check it.
- Documents stay in the browser. The open document autosaves to the browser's storage, and **Download .docx** saves a copy to your computer.

## Features

- **Word-style editing.** The editor is [WordCraft](https://github.com/storytold/wordcraft), in a modified build made for OAWriter (web build, in `public/wordcraft/`; its changes are listed in [docs/wordcraft-changes.md](docs/wordcraft-changes.md)). It has a ribbon, page layout, rulers, styles, numbering, fields and bookmarks, and Word's shortcuts. Times New Roman and Arial are replaced with metric-compatible fonts, so lines and pages break as in Word.
- **Documents.**
  - New from the office action template. A new office action starts with DETAILED ACTION, Notice of Pre-AIA or AIA Status and form paragraph 7.03.aia or 7.03.fti (the title bar's AIA / Pre-AIA choice), numbered 1, with the caret on line 2.
  - Open any .docx.
  - Download .docx, named from the application number.
  - Autosave in the browser.
- **Header fields.** Application No. and Art Unit in the title bar fill the header's `DOCPROPERTY` fields.
- **Form paragraphs.**
  - 839 current MPEP form paragraphs. Browse them by chapter, category, alphabetical index or subject, or search.
  - Each one has a preview with its examiner note and fill-in prompts.
  - Insertion matches OACS:
    - an `FP_xx_yy` bookmark around the paragraph;
    - double spacing with a 0.5″ first-line indent;
    - statute quotes indented and single-spaced;
    - each bracket as a bold `FILLIN` field with the note's prompt.
  - **Insert with required paragraphs.** A General Office Action form paragraph has two buttons: one inserts it with what its examiner note requires (its *requirements*) and its section heading, the other inserts it alone. The first opens a card showing what goes in, in order. Choices (07-20-aia or 07-103) are toggles, optional paragraphs are Add rows, and paragraphs already in the action aren't inserted again. One Undo removes the whole insert.
- **Outline and Claims tabs.** The Outline lists the section headings with the rejections, objections and allowable subject matter under each. The Claims tab lists every claim with what the action does with it. Notices flag mistakes (red), contradictions (amber) and to-dos (gray), including required form paragraphs that are missing ("07-21-aia needs 07-20-aia or 07-103 before it.").
- **Fill-ins.**
  - After an insert, the first fill-in is selected. With nothing to fill in, the caret goes to the line below, numbered when the insert was.
  - **F9** / **Shift+F9** move to the next / previous fill-in. **F10** does the same as F9 and shows the fill-in's prompt in a small dialog: type the answer and press Enter, or Escape to type in the document instead.
  - Typing replaces the selected fill-in with plain text.
- **Numbering, office action style.**
  - Typing "1. " (or "1." and Tab) starts a list; "5. " continues a list that ended at 4.
  - The number sits at the margin, the first line's text at the 0.5″ tab, and wrapped lines go back to the margin. `a.` and `i.` step in 0.5″ each.
  - The Numbering button continues the count, and headings are skipped without breaking it.
  - Enter on an empty item ends the list.
  - A form paragraph inserted into a list continues it; its quotes aren't numbered.
  - All of this is **Patent examiner numbering**, an option in File › Options › Proofing › AutoCorrect Options › AutoFormat As You Type. It's on by default and sits under *Automatic numbered lists*. The two are exclusive: turning one on turns the other off.
- **AIA / pre-AIA (FTI)** toggle for the form paragraph variants.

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
