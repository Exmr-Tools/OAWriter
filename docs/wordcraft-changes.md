# WordCraft in OAWriter: everything that differs from vanilla

> **OAWriter_local (branch `wordcraft-fork`):** this copy runs a build of **our WordCraft copy** (`../wordcraft`, branch `oawriter`; its changes are in its `docs/oawriter.md`), made with `npm run wc:sync`. The workarounds below are removed here as WordCraft gains the real thing; each removal is marked *removed in OAWriter_local*.

OAWriter embeds the **web build of WordCraft 0.19.1** (MIT OR Apache-2.0, <https://github.com/storytold/wordcraft>). This file lists every way OAWriter's copy differs from, or changes the behavior of, the stock release, and why. **Keep it current:** any change to `public/wordcraft/`, `src/editor/docEditor.ts` or the way OAWriter drives WordCraft gets an entry here.

**Rule:** WordCraft's own files are never edited. Every change lives in files we own (`oa-host.html`, `oa-host.js`, `src/editor/*`), so an upgrade is a copy-in of a new release followed by a re-check of this list.

---

## 1. Files

| What | Vanilla | OAWriter | Why |
|---|---|---|---|
| `wordcraft-web_bg.wasm`, `wordcraft-web.js`, `snippets/`, `licenses/` | Release zip | **Built from our modified copy** of WordCraft 0.19.1 (`npm run wc:sync`; committed). `VERSION` names the copy's commit and the sha256 sums; `licenses/` is refreshed from the copy; local paths are remapped out of the build | The changes this ledger lists are in WordCraft itself |
| `index.html` | Boot page with an inline script | **Not shipped**. Replaced by `oa-host.html` + `oa-host.js` | Our Content-Security-Policy blocks inline scripts |
| `HOSTING.md`, `README.md`, `_headers`, `.htaccess`, favicon | Release zip | Not shipped | Not needed. Headers come from our own CSP |
| `fonts/` (Tinos, Arimo, `LICENSE-fonts.md`) | Not in WordCraft | **Added** | Metric-compatible stand-ins for Times New Roman and Arial, so lines and pages break as in Word. WordCraft's web build has no system fonts, and we must not download any (see §4) |
| `oa-host.html` | n/a | **Added** | Host page with its own strict CSP (§4), a full-window canvas `#wordcraft_canvas`, and a "Loading editor…" label |
| `oa-host.js` | n/a | **Added** | Start-up and keyboard changes (§2) |

## 2. Behavior changed in `oa-host.js` (inside the editor)

Each change runs before WordCraft sees the event, through capture-phase listeners on `window`.

1. **Stored preferences.** Before start-up, `localStorage['wordcraft.ui']` is merged with `{ startScreen: false, backstage: false, showDiscord: false }`, plus `editing.autocorrect.numbering: false` while Patent examiner numbering is on (§2.8).
   - **OAWriter_local:** Patent examiner numbering is an option of our WordCraft copy, saved with WordCraft's own preferences. The first time (no `examinerNumbering` saved yet), `oa-host.js` sets `editing.autocorrect.examinerNumbering: true` and `numbering: false`. It sets it off instead if the old title-bar switch had been turned off. It then removes the old `oa-examiner-numbering` and `oa-auto-numbered-lists` keys.
   - *Why:* the start screen covered the document and took the keyboard (typing went nowhere), and the community (Discord) button links outside. Numbering autocorrect ("1. " starts a list) always started a new list in Word's hanging layout; OAWriter does it instead (§2.8).
   - Passing options through `file.options` instead opened the Options screen, so it isn't used.
   - The user's other WordCraft preferences (File › Options) are kept.
2. **Cmd/Ctrl+V key press dropped** **OAWriter_local, step 5b:** *removed in OAWriter_local.* Our WordCraft copy has upstream's fix (PR #4525, adopted unmerged): one paste, and Cmd/Ctrl+C/X/V carry formatting (HTML) with other programs. The original text follows. (`stopImmediatePropagation`, no `preventDefault`).
   - *Why:* the web build pasted twice, once from the key press and once from the browser's `paste` event ([upstream #4523](https://github.com/storytold/wordcraft/issues/4523)). The paste event is the one that carries other programs' clipboard.
   - **Remove** once upstream PR #4525 ships.
3. **F9 / Shift+F9 taken over.** **OAWriter_local, step 5a:** *removed in OAWriter_local.* F9, Shift+F9 and the new **F10** (F9 plus a Fill-in dialog with the prompt and a box for the answer) are commands in our WordCraft copy (`oa.nextFillin`, `oa.previousFillin`, `oa.fillinPrompt`; its `docs/oawriter.md`). `oa-host.js` only cancels the browser's own F9/F10 actions (Edge: Immersive Reader, its menu button); WordCraft still gets the keys. The original text follows. Vanilla F9 is *Update Field*. In OAWriter, F9 and Shift+F9 post `{ type: 'oa:f9', back }` to OAWriter, which selects the next or previous FILLIN field.
   - *Why:* this is OACS's fill-in navigation.
   - Fields can still be updated from the ribbon (References › Update Field).
4. **Typing over a selected fill-in gives plain text.** **OAWriter_local, step 5a:** *removed in OAWriter_local.* Our WordCraft copy types plain text over a whole selected fill-in itself: no held keys, no `oaFillinSelected`, and no extra undo step. The original text follows. After OAWriter selects a FILLIN (on F9, or after an insert), it calls `window.oaFillinSelected()`.
   - The next printable key runs `format.set { bold: false }` on the selection, then `text.insert`s the key. Keys typed meanwhile are queued and inserted in order.
   - A click or any other key (arrows, Backspace, Escape…) cancels it.
   - *Why:* the `[ n ]` placeholder is bold (OACS style), and vanilla typing over a selection takes the formatting of the first selected character. The examiner's text should be plain.
   - *Cost:* undoing that typing takes one extra step (the unbolding).
5. **Fonts installed at start-up.** `font.add` runs for the 8 Tinos/Arimo files. `window.oaFontsReady` resolves when they're done, and OAWriter waits for it before opening a document.
6. **Waiting for `window.wordcraft`.** **OAWriter_local, step 5b:** our WordCraft copy fires `wordcraft:ready` on the window once `window.wordcraft` exists, and `oa-host.js` waits for that instead of polling. The original text follows. It wasn't defined right after `init()` resolved (seen in Chromium), so `oa-host.js` polls for it.
7. **Download progress.** `oa-host.js` fetches the wasm itself and passes `init()` a `Response` whose body counts bytes. `init()` accepts a promise of a `Response`, so streaming compilation still works. The "Loading editor…" label shows the percentage (or megabytes when the transfer is compressed) and is removed once `init()` finishes; if loading fails, it says so.
   - *Why:* the wasm is 71 MB, and a first visit on a slow connection looked stuck. Later visits use the browser cache.
8. **Numbering checks** (Phase D, rules in `src/editor/numbering.ts`). **OAWriter_local, step 2a:** typed "N. " / "N." + Tab and Enter on an empty item are *removed in OAWriter_local*. They're our WordCraft copy's **Patent examiner numbering** now (File › Options › Proofing › AutoCorrect Options › AutoFormat As You Type, under *Automatic numbered lists* and exclusive with it; its `docs/oawriter.md`). There's no `oa:typed`, nothing is held after typing, and the title-bar switch is gone. **Step 2b:** the click path is *removed in OAWriter_local* too. The Numbering button's OA list is WordCraft's own, so there's no `oa:pointerdown` / `oa:pointer`, nothing is held, and there's no `window.oaNumberingBusy`. Continue Numbering and Set Numbering Value are new WordCraft commands, in the ribbon and on the right-click menu. All of §2.8 is gone from OAWriter_local. The original text follows. `oa-host.js` posts `oa:typed` after a Space or Tab that follows a typed "N." at the start of a line, and after an Enter on a line with nothing typed on it. It posts `oa:pointerdown` / `oa:pointer` around each click. OAWriter fixes the paragraph's numbering and answers `oa:done`.
   - **Patent examiner numbering switch** (title bar; `localStorage['oa-examiner-numbering']`, `'off'` = off, else on). Everything in this item, and form paragraphs joining a list (§3), runs only while it's on. Off: `oa-host.js` sends no checks (no keys held) and WordCraft numbers as vanilla. `window.oaSetExaminerNumbering(on)` switches *Automatic numbered lists* (`tools.autocorrect { numbering }`): off when the switch goes on (the examiner's setting is noted in `oa-auto-numbered-lists`), back to that setting (default on) when it goes off. Switching on, lists made meanwhile count as the document's own (left alone).
     - *Why a title-bar checkbox:* the user wanted it next to *Automatic numbered lists*, but WordCraft draws its Options dialog itself and has no way to add a host option.
   - **Keys typed meanwhile are held** (`preventDefault` + `stopImmediatePropagation` on keydown) and replayed in order with `text.insert`, `text.newParagraph`, `text.lineBreak`, `text.tab` / `text.backTab` and `text.backspace`. Other keys (arrows…) pass through. `window.oaNumberingBusy()` says whether keys are held (used by tests). A 15 s safety net releases them if OAWriter never answers.
   - *Why:* WordCraft numbers a typed "1. " as a new list in Word's hanging layout, ignores "5. ", starts the Numbering button's lists at 1, and doesn't end a list on Enter on an empty item. Holding keys is needed because every WordCraft command works at the caret, so a fix-up moves it, and keys typed during one would otherwise land in the wrong place.
   - Synthetic key events don't work for replaying (WordCraft reads its hidden input), and animation frames don't always run for the iframe, so the request is sent after two frames or 100 ms, whichever comes first.
   - **No flash:** each fix-up reads what it needs first, then sends all its edits together without waiting between them (`batch` in docEditor.ts). WordCraft applies them in one frame (measured: 1 frame in WebKit instead of 4), so the steps in between, such as the "1." disappearing or the formatting being reset, never show. A line's own formatting is only reset (`para.reset`) when it has indents of its own to drop.
   - On a slow machine that can still be before WordCraft has applied the key. If the document still looks as before the key ("5." without its space; still on the empty item before the Enter), OAWriter looks again every 40 ms, up to 8 times.
9. **Undo / redo keys don't reach the browser.** **OAWriter_local, step 5b:** *removed from `oa-host.js` in OAWriter_local.* Our WordCraft copy cancels the browser's action for these keys itself; OAWriter's page still does it outside the editor. The original text follows. Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y get `preventDefault` (no `stopPropagation`: WordCraft still undoes and redoes). OAWriter's page does the same outside text fields.
   - *Why:* WordCraft leaves the browser's default action on. With nothing of its own to undo, Safari's Edit › Undo reopened a recently closed tab ("Undo Close Tab"), as seen by the user.
10. **One undo for a form paragraph insert:** *removed in OAWriter_local.* The insert is one `oa.group` in our WordCraft copy, so it's one undo step of WordCraft's own, labelled "Insert Form Paragraph". Key and ribbon Undo/Redo need nothing from OAWriter. (Before: `window.oaUndoGroup(steps)`, `edit.undoTo`, repeated `edit.redo`, and watching the ribbon's Undo and Redo buttons.)

## 3. How OAWriter drives WordCraft (`src/editor/docEditor.ts`)

These use WordCraft's public interfaces: `?host=parent` messages and `window.wordcraft.execute`. Vanilla WordCraft is unchanged, but what the user sees differs from using WordCraft directly.

| Area | Vanilla | OAWriter | Why |
|---|---|---|---|
| Loading | Standalone page | Same-origin iframe `wordcraft/oa-host.html?host=parent&author=<name>` | Embedding with the host messages (`wordcraft:ready` / `dirty` / `save` / `failed`, and our `wordcraft:open`) |
| Opening | Each open adds a document window | OAWriter posts `wordcraft:open` and then **closes every other document** (`file.closeDocument`) | One office action at a time |
| Saving | Downloads a file | `?host=parent` sends the bytes to OAWriter, which **stores them in the browser (IndexedDB)**. Autosave runs `file.save` 1 s after the first edit, and on tab hide. Ctrl+S does the same | Work survives a reload. Nothing leaves the machine |
| Save As / exports (PDF…) | Downloads | Arrive as `wordcraft:save` with `saveAs` or a non-.docx name; OAWriter turns them into **browser downloads** | Keeps vanilla's behavior for those |
| Open / New / Download | WordCraft's File menu | **Also** OAWriter title-bar buttons: Open .docx…, New from template, Download .docx (named from the application number) | Tied to OAWriter's storage and naming |
| Header fields | Edited by hand | Application No. and Art Unit are set as custom properties (`file.properties`), then `references.updateFields { all: true }` refreshes the header's `DOCPROPERTY` fields. The selection is restored afterwards | Header filled from the title bar, with no reopen (undo history survives) |
| Focus | n/a | `focus()` focuses the iframe, its window and `#wordcraft_canvas` | Focusing only the frame lost the first key press |
| Inserting form paragraphs | n/a | `insertDocx`: build the form paragraph as a small .docx from the OA template (`src/editor/fpDocx.ts`). Read what's needed (the caret's line, the list it continues, the formatting of the line it goes in front of), then send **one `oa.group`** ("Insert Form Paragraph"): the caret move (a new last line if needed), **`oa.insertDocx`**, the list joins for its body paragraphs (`para.reset` + `para.set`, see Numbering), and with no fill-ins the line below and the caret there | Our WordCraft copy's commands (its `docs/oawriter.md`): fields and bookmarks survive; whole paragraphs keep their own formatting and so does the line they go in front of; one undo step; one frame. **OAWriter_local only:** this replaces the hidden second document (`file.open`, `select.range`, `edit.copy`, `view.switchWindows`, `edit.paste`, `file.closeDocument`) and the two formatting restores (first paragraph, line after) |
| Fill-in navigation | F9 = Update Field | **OAWriter_local:** `nextFillin` is one `oa.nextFillin` / `oa.previousFillin` (with `{from, to}` for the first fill-in of an insert). The rest of this row is the main OAWriter. `nextFillin` loops `fields.next` / `fields.previous`, skips non-FILLIN fields, wraps once (`caret.docStart` / `docEnd`), then calls `oaFillinSelected()` (§2.4) | OACS's F9 |
| Reading the document | n/a | `docInspect()` for bookmark names and paragraph text | Prerequisite and heading checks |
| Numbering | Autocorrect "1. " and the Numbering button start new lists in Word's hanging layout; Enter on an empty item adds another | **OAWriter_local:** all of it is our WordCraft copy's Patent examiner numbering (its `docs/oawriter.md`). A form paragraph insert passes `continueList` (its body paragraphs, from `bodyRuns`) and `caretBelow` to `oa.insertDocx`, and WordCraft finds the list and joins them. The rest of this row is the main OAWriter. OAWriter (§2.8): typed "N. " joins or starts the OA list (`para.set { numbering }`, `para.restartNumbering`, `para.setNumberingValue`); the button's paragraphs join the list above; Enter on an empty item takes it back (`text.delete`) and drops the number; joining paragraphs lose their own indents and List Paragraph (`document.paragraph`, `para.reset`, then `para.set` of the rest). The OA list is found by layout (`list.get`) or made with `list.define` | Office action numbering layout, continuing counts, headings skipped (Phase D in docx-migration.md) |

## 4. Security / no-network

- **Main page CSP** (`vite.config.ts`) adds `frame-src 'self'` for the editor iframe.
- **`oa-host.html` CSP:**
  - `script-src 'self' 'wasm-unsafe-eval'` (`'wasm-unsafe-eval'` only lets the page compile its own WebAssembly);
  - `connect-src 'self'`; `font-src 'self' data:`.
  - Nothing outside the site can load.
- **What we checked about the web build:** it has no network features. Zotero is desktop-only, Dictate isn't implemented, and there's no updater.
- **Tests:** e2e tests assert zero external requests.
- **Lint:** the vendored JS is excluded (`.oxlintrc.json` `ignorePatterns`).

## 5. Vanilla features left as they are (deliberately)

- **Mini toolbar:** **OAWriter_local:** our WordCraft copy adds File › Options › General › "Show the mini toolbar when text is selected with the mouse", exclusive with the any-selection option. `oa-host.js` turns it on the first time (`miniToolbarMouse` in `wordcraft.ui`), so F9/F10 and keyboard selections get no bar. The rest of this item is the main OAWriter. Shown on every selection, including a fill-in selected with F9 (WordCraft shows it for keyboard and programmatic selections too, unlike Word). Accepted as is, with no workaround (decided 2026-11-27). Users can turn it off in File › Options ("Show the mini toolbar when text is selected"; stored as `miniToolbar` in `wordcraft.ui`).
- **Menu Paste only sees WordCraft's own clipboard.** **OAWriter_local, step 4b:** *fixed in OAWriter_local.* Our WordCraft copy's ribbon and right-click Paste read the browser's clipboard (`navigator.clipboard.read()`; the browser may ask the first time), and its Copy and Cut put HTML there too. A copy is Word's own HTML (paragraph formatting, Word list numbers, fill-ins as FILLIN fields, no font names), and Word's list paragraphs and fill-ins paste as OA list items and fill-ins (its `docs/oawriter.md`, "Copy and paste with Word for Windows"). The original text follows. The ribbon's Paste, the right-click menu's Paste and Paste Special paste only what was cut or copied inside the editor. With nothing there, they say "The clipboard is empty", even when another program copied text. The web build never reads the system clipboard on demand. Text from elsewhere arrives only through the browser's `paste` event, which **Cmd/Ctrl+V** (or the browser's Edit › Paste) fires. Left as is (decided 2026-11-30): a fix would have to read the clipboard on every right-click (Safari's paste bubble, Chrome's permission prompt), and the user chose not to report it upstream.
- **Ribbon, menus, Options and keyboard shortcuts.** **OAWriter_local:** our WordCraft copy adds an OC tab between File and Home, with an Actions group: **eSignature** (Alt+E: `/Name/` and `Art Unit …` on two unnumbered lines) and **eInitials** (Ctrl+Alt+E: `/J.Q.E/` and the same Art Unit line); the name is the examiner name OAWriter passes in, the art unit the title bar's and hides Mailings, Developer and Zotero in the default ribbon (Customize Ribbon can show them). The Help tab shows only its Help button (no Check for Updates, Community Discord or Commands). The rest of this item is the main OAWriter. All are vanilla except F9, the Cmd/Ctrl+V key press, the browser default of the undo keys and undoing an insert in one go (§2.9, §2.10), and the numbering fix-ups (§2.8).
- **Package rewriting on save.** WordCraft writes every part itself: header parts are renumbered, and unknown ignorable XML and Word's paragraph IDs are dropped. Fields, bookmarks, content controls, styles and numbering survive.

## 6. Upgrading WordCraft

**Kept in the repo (decided 2026-11-27).** The build lives in git so the exact tested bytes can't change or disappear upstream. The cost is about 25 MB of git history per version: the wasm is 71 MB (GitHub warns above 50 MB, rejects above 100 MB), about 25 MB compressed in git. If upgrades become frequent, switch to a pinned build-time download that checks the `VERSION` sums (or Git LFS). Make that switch before committing a new version.

1. Copy the new release's wasm, JS glue, `snippets/` and `licenses/` into `public/wordcraft/`. Delete the old hashed files. Update the import and the wasm path (in the `fetchWithProgress` call) in `oa-host.js`, then the sums in `VERSION`.
2. Re-check each item in §2:
   - **Paste:** if #4525 has shipped, delete the Cmd/Ctrl+V workaround.
   - **Prefs:** confirm the `wordcraft.ui` keys still exist.
   - **F9 and fill-in typing:** still work as described.
   - **Undo keys:** if WordCraft now cancels the browser default itself, §2.9 can go. If it can merge undo steps (a transaction or group command), §2.10 can use that instead.
   - **Numbering:** is `editing.autocorrect.numbering` still the pref? Does WordCraft now end lists on Enter, continue numbering, or report numbers / start overrides (then §2.8 could shrink)? Do synthetic key events work now (simpler replay)?
3. Re-check the commands §3 relies on: `file.open`, `view.switchWindows`, `file.closeDocument`, `select.range`, `edit.copy` / `edit.paste`, `para.set`, `para.reset`, `list.get`, `list.define`, `para.restartNumbering`, `para.setNumberingValue`, `document.paragraph`, `text.delete`, `edit.undoHistory`, `edit.undoTo`, `edit.undo` / `edit.redo`, `fields.next` / `previous` / `selected`, `file.properties`, `references.updateFields`, `docInspect`.
4. Check the release notes for new network features, then run `npm run test:e2e` (the zero-external-request tests) in Chromium and WebKit.
5. Update THIRD-PARTY-NOTICES.md and this file.
