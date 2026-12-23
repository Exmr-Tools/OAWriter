# Inserting a form paragraph from a sidebar gadget

For a developer wiring a form paragraph gadget (a list of form paragraphs and an **Insert** button) to
the examiner version of WordCraft: our WordCraft copy, `../wordcraft`, branch `oawriter`. It covers what WordCraft expects, and how bookmarks, fill-ins (selected by F9) and F10 prompts have to
be written so that the rest of the editor works with them.

OAWriter's own panel already does all of this. When in doubt, the reference implementation is:

| Piece | Where |
|---|---|
| The panel's Insert button | `src/components/form-paragraphs/FormParagraphPanel.tsx` (`inserter.insert(items)`) |
| What Insert runs | `src/components/editor/OAEditor.tsx` (the `inserter` object) |
| Building the .docx (paragraphs, bookmarks, fill-ins) | `src/editor/fpDocx.ts` (`fragmentBody`, `fragmentDocx`) |
| Calling WordCraft | `src/editor/docEditor.ts` (`insertDocx`, `nextFillin`) |
| The WordCraft command | `../wordcraft/crates/engine/src/cmd/oa.rs` (`oa.insertDocx`, `oa.group`) |
| Fill-ins, F9 and F10 | `../wordcraft/crates/engine/src/cmd/oa/fillin.rs`; the F10 dialog in `crates/ui-egui/src/dialogs/oa.rs` |
| Form paragraph data | `src/data/form-paragraphs.json`, typed in `src/types/formParagraph.ts` |

## 1. The short version

1. Build a small **.docx** whose body is the form paragraph, written the way OACS writes it. Use the
   office action template's package (`public/templates/oa-template.docx`) and replace its body (§2).
2. Wrap the form paragraph in an **`FP_…` bookmark** (and a heading in a `HEADING_…` one), unique
   in the document (§3).
3. Write each `[n]` as a **bold Word FILLIN field**: `FILLIN "prompt" \d "[ n ]"`. The prompt is what
   **F10** shows (§4, §5).
4. Put the caret on the right line, then run **`oa.insertDocx`** with the .docx as base64, inside
   **`oa.group`** so the insert is one undo step (§6).
5. Pass **`caretBelow`** (body paragraph props) only when the line below the insert is empty: it's
   numbered when the insert is, and the caret goes on it. Leave it out when text follows: **no empty
   line is added**, and the caret goes in front of that text. If there are fill-ins, select the first one
   with **`oa.nextFillin`** (§7).

From the web page, commands run through `window.wordcraft.execute(id, params)` in the editor's iframe.
`DocEditor.execute` wraps it. A gadget inside WordCraft itself (Rust) runs the same commands with
`session.run(id, &params)` (§9).

## 2. The format: a .docx, built on the office action template

WordCraft doesn't take form paragraph data, HTML or plain text for this. It takes **a .docx file's
bytes**. `oa.insertDocx` opens the .docx with WordCraft's own Word reader and inserts its body. Every
Word feature comes along: fields, bookmarks, run and paragraph formatting, lists and styles.

**Build it on the template's package.** Unzip `oa-template.docx`, replace what's between `<w:body>`
and the final `<w:sectPr>` with your paragraphs, and zip it again (`fragmentDocx` in `fpDocx.ts`, about
10 lines with `fflate`). The template supplies the office action's styles (Normal: Times New Roman
12), fonts and its OA numbering definitions, so the inserted text matches the document. Styles the
document already has stay the document's. Lists coming in are renumbered, so they can't collide.

Use the **blank** template, `oa-template.docx`. The new-document files (`oa-new-aia.docx`,
`oa-new-fti.docx`) already have content in their body.

**End the body with one empty paragraph**, `<w:p/>`, before `<w:sectPr>`. Every .docx Word writes ends
with one, and `oa.insertDocx` relies on it: with the caret at the start of a body line and an empty
last paragraph, the paragraphs go in **whole**, in front of that line, each keeping its own
formatting. The empty one isn't inserted. Without it, or with the caret mid-line, the insert behaves
like a paste: the first paragraph's text merges into the caret's line and takes its formatting.

### Paragraph formatting, by kind of block

A form paragraph is a list of blocks (`FormParagraph.blocks`), each `para`, `quote` or `center`, made
of text runs (italic, underline, superscript) and field runs (`{ field: n }`). OACS formats them like
this (`blockPPr` in `fpDocx.ts`):

| Block | `<w:pPr>` |
|---|---|
| `para` (body text) | `<w:spacing w:line="480" w:lineRule="auto"/><w:ind w:firstLine="720"/>`: double-spaced, 0.5″ first-line indent. With `indentPt`, also `w:left` in twips (pt × 20). |
| `quote` (statute) | `<w:spacing w:after="240" w:line="240" w:lineRule="auto"/><w:ind w:left="720" w:right="720"/>`: single-spaced, indented 0.5″ both sides, 12 pt after each paragraph (2026-12-15: double-spaced text leaves a line's gap below it and a single-spaced quote doesn't, so without it the next paragraph, a quote part like (a)(2) or the next form paragraph, sits right against the quote) |
| `center` | `<w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/>` |
| heading | `<w:keepNext/><w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/>`, with its one run bold italic (`<w:b/><w:bCs/><w:i/><w:iCs/>`) |

Don't number paragraphs in the .docx (no `<w:numPr>`). WordCraft joins them to the document's list
when they go into one (§7).

### Example: a heading, then 15.19.01

Output of `fragmentBody` for `[{kind:'heading', label:'Claim Rejections - 35 USC § 102'}, {kind:'fp',
paragraph: 15.19.01}]`, with `FP_15_19_01` already in the document (line breaks added):

```xml
<w:p>
  <w:pPr><w:keepNext/><w:spacing w:line="480" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>
  <w:bookmarkStart w:id="1" w:name="HEADING_CLAIM_REJECTIONS_35_USC_102_"/>
  <w:r><w:rPr><w:b/><w:bCs/><w:i/><w:iCs/></w:rPr><w:t xml:space="preserve">Claim Rejections - 35 USC § 102</w:t></w:r>
  <w:bookmarkEnd w:id="1"/>
</w:p>
<w:p>
  <w:pPr><w:spacing w:line="480" w:lineRule="auto"/><w:ind w:firstLine="720"/></w:pPr>
  <w:bookmarkStart w:id="2" w:name="FP_15_19_01_2"/>
  <w:r><w:t xml:space="preserve">The claim stands rejected under </w:t></w:r>
  <w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
  <w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:instrText xml:space="preserve"> FILLIN &quot;Insert appropriate basis for rejection, i.e., statutory provisions, etc.&quot; \d &quot;[ 1 ]&quot; </w:instrText></w:r>
  <w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>
  <w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">[ 1 ]</w:t></w:r>
  <w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
  <w:r><w:t xml:space="preserve">.</w:t></w:r>
  <w:bookmarkEnd w:id="2"/>
</w:p>
<w:p/>   <!-- the empty last paragraph (added by fragmentDocx) -->
```

Escape all text for XML (`&`, `<`, `>`, `"`) and keep `xml:space="preserve"` on every `<w:t>`.

## 3. Bookmarks

| What | Name | Example |
|---|---|---|
| Each form paragraph | `FP_` + chapter (2 digits) + the rest of the number, `.` → `_`, upper case (`bookmarkName` in `types/formParagraph.ts`) | 7.15.aia → `FP_07_15_AIA`; 15.19.01 → `FP_15_19_01` |
| Each heading | `HEADING_` + its words (A–Z, 0–9) upper case, joined by `_`, ending in `_` (`headingBookmarkName`) | "Claim Rejections - 35 USC § 102" → `HEADING_CLAIM_REJECTIONS_35_USC_102_` |

- **Span:** `bookmarkStart` at the start of the form paragraph's first block and `bookmarkEnd` at the
  end of its last one, so a multi-paragraph form paragraph sits inside one bookmark.
- **At most 40 characters** (Word's limit). Cut longer names.
- **Unique in the document.** If the name is taken, add `_2`, `_3`, … (shortening the name to keep 40
  characters). Inserting 15.19.01 twice gives `FP_15_19_01` and `FP_15_19_01_2`. Read the names in use
  first: `DocEditor.bodyInfo()` returns them (from WordCraft's `docInspect()`, every
  `bookmarkStart` object's `name`). Pass them to `fragmentBody(items, taken)`.
- **`w:id`:** any numbers unique within your .docx. OAWriter numbers from 1 per insert.
- **Don't** add `next_fp_insert_point`. That bookmark belongs to the template's own empty line, and a
  test checks that an insert never carries it.

**Why they matter:**
- They match what OACS writes, so the office action looks like an OACS one to tools that read the
  bookmarks.
- OAWriter's requirement checks (called prerequisite checks until 2026-12-19; parked 2026-12-15, `docs/parked/fp-requirements/`) found the
  form paragraphs already inserted by their `FP_` bookmarks: the base name, optionally `_AIA` /
  `_FTI`, optionally `_2`, `_3`…, so keep exactly that naming: "7.03" is satisfied by
  `FP_07_03_AIA_2`.
- WordCraft's Patent examiner numbering treats a paragraph with a `HEADING_` bookmark (or centered) as
  a heading: never numbered, and the count goes on past it.

## 4. Fill-ins

Each `[n]` is a **Word FILLIN field**, written as a complex field in five bold runs (`fieldRuns` in
`fpDocx.ts`):

```
begin  |  instrText: ␠FILLIN "‹prompt›" \d "[ n ]"␠  |  separate  |  result: [ n ]  |  end
```

- **Field code:** ` FILLIN "‹prompt›" \d "[ n ]" `, with the spaces at both ends, as Word writes it.
  `\d` is the default text, and the result shown in the document is the same `[ n ]`, with spaces
  inside the brackets (OACS's style).
- **Bold:** put `<w:b/><w:bCs/>` on all five runs. The placeholder is bold in OACS. Text the examiner
  types over it comes out plain (WordCraft does that, §5).
- **Inside the quotes:** a straight `"` would end the prompt. Make quoted pairs curly (`"x"` → `“x”`)
  and a lone `"` into `”`. Double every backslash. Then XML-escape the whole code (`fillinInstr` and
  `fieldText`).
- **One field per bracket occurrence**, each with the same `n`. If `[1]` appears twice, both are
  fields with the same prompt.
- **What F9 / F10 look for:** WordCraft treats any field whose code starts with `FILLIN` (any case,
  leading spaces fine) as a fill-in. Other fields (`DOCPROPERTY` in the header, …) are skipped.

The prompt for bracket `n` is `FormParagraph.fields[].prompt` where `fields[].n === n`. It comes from
the examiner note ("In bracket 1, insert …"). When a note has none, the data builder writes one from
the surrounding text (`fromNote: false`, e.g. `Fill in [1] (after "…Claim")`). If a bracket has no
entry at all, OAWriter uses `Fill in bracket n.`

## 5. F10 prompts

**Nothing extra is needed.** F10 reads the prompt from the field code you wrote. Our WordCraft copy
has three commands (`fillin.rs`):

| Key | Command | Does |
|---|---|---|
| F9 | `oa.nextFillin` | Select the next fill-in (wrapping around) |
| Shift+F9 | `oa.previousFillin` | Select the previous one |
| F10 | `oa.fillinPrompt` | As F9, then a **Fill-in** dialog shows the prompt with a box for the answer |

- WordCraft parses the code as `FILLIN "prompt" \d "default"`. The first argument (quoted, or one
  word) is the prompt, and `\d`'s argument is the default. Each command returns `{ selection, instr,
  prompt, default, paragraph }`; `oa.fillinPrompt` adds `askPrompt: true`, which opens the dialog.
- In the dialog, **OK or Enter** types the answer over the fill-in, as plain text, replacing the
  whole field. Cancel, Escape or an empty answer leaves the fill-in selected.
- **Typing straight over a selected fill-in** (after F9) also gives plain, not bold, text, in one
  undo step.

So the gadget's only job for F10 is a good prompt in the field code. Keep it a plain sentence: it's
shown as a label, with no formatting. A fill-in with an empty prompt shows "Type the fill-in's text."

## 6. Running the insert

### Where it goes

`oa.insertDocx` inserts at the selection. For whole paragraphs, the caret must be at **offset 0 of a
top-level body paragraph** (not a header, footer, footnote or table cell). OAWriter's rule
(`insertDocx` in `docEditor.ts`):

- A **fill-in is selected** (or anywhere in the selected text): insert **after the whole form paragraph**
  it's in (its `FP_` bookmark; `lastOfFp`), as with the caret at the end of its last paragraph.
- Otherwise insert **at the caret** (2026-12-22; `placeOf` and `planInsert`):
  - Text in front of it and after it: split the paragraph there (`text.newParagraph`), and insert in
    front of the second half.
  - None in front (the start of the line, or an empty line): insert in front of that line.
  - None after (the end of the line): insert in front of the next paragraph. If there's none, or it's a
    table, first add a new line; it stays, for the caret to go to.
- **Text is selected**: delete it first (`select.range`, `text.delete`), then the same. If it was the whole
  line, the insert takes that line's place (`replaceBlank`), unless nothing follows.
- The start and end aren't only offset 0 and the length: a form paragraph's or heading's bookmark is a
  hidden character in front of its first word and after its last (3 long in WordCraft's offsets).
  `startOffset` and `endOffset` tell when the text has to be read to be sure.
- The caret isn't in the body: refuse, with a message to put the cursor on a line of the document.

### The call

```js
await wordcraft.execute('oa.group', {
  label: 'Insert Form Paragraph',            // the undo step's name (Edit › Undo Insert Form Paragraph)
  commands: [
    // (only when adding a last line) { id: 'caret.set', params: { pos: { story: 'body', path: [i], off: len } } },
    //                                { id: 'text.newParagraph', params: {} },
    { id: 'caret.set', params: { pos: { story: 'body', path: [at], off: 0 } } },
    { id: 'oa.insertDocx', params: {
        data: base64,                          // the .docx's bytes, base64
        name: 'oawriter-insert-1.docx',        // optional; must end in .docx (it picks the reader)
        continueList: [1],                     // optional: inserted paragraphs (from 0) that join the list (§7)
        caretBelow: bodyParaProps,             // only when the line below is empty (§7)
    } },
  ],
})
```

- **`oa.group`** runs the commands as **one undo step**, all or nothing: if one fails, the document is
  as before. `edit.undo`, `edit.redo`, `edit.repeat` and nested groups are refused inside it. Its
  result is `{ results: [...] }`, one per command.
- **`oa.insertDocx` returns** the selection, `from` (where the insert starts), `paragraphs` (how many
  whole paragraphs went in; 0 for a paste-like insert) and `list` (whether it continued a list).
- **One insert can carry several items** (a heading and form paragraphs: OAWriter's "Insert with
  required paragraphs"). Build them into one .docx, in order, and insert it once: one group, one
  Undo. OAWriter then selects the first fill-in of the item the examiner chose (`focus`), not of the
  first item.
- Calls from the web page are asynchronous. Run inserts one at a time (OAWriter queues them, `serial`
  in `docEditor.ts`) so two clicks can't interleave.

## 7. Numbering and the caret afterwards

With **Patent examiner numbering** on (File › Options › Proofing › AutoCorrect Options › AutoFormat
As You Type; OAWriter turns it on), an insert into a numbered list continues it.

- **Which list:** Pushing down text of a numbered line (the caret was at its start or in it), that line's
  own list (`listOf`): the insert takes the number and the text gets the next (`listFor` in `docEditor.ts`).
  Otherwise WordCraft finds it itself. The caret's line if it's an empty numbered line, else the
  nearest paragraph above with text, looking past empty lines, headings and unnumbered indented
  paragraphs (quotes). When that paragraph is an unnumbered part of a form paragraph in a list (inside
  its `FP_` bookmark: 7.23.aia's own "1."–"4." items), OAWriter passes **`listOf`**: the index of that
  form paragraph's numbered paragraph (`listAnchor` in `docEditor.ts`).
- **`continueList`:** the indexes (from 0, in insert order) of the paragraphs that should be numbered.
  OAWriter passes its **body text** paragraphs (`kinds` from `fragmentBody`, `bodyRuns` in
  `numbering.ts`). Headings, quotes, centered lines and sub-items with their own label ("(A)", "1.",
  "a)", or an extra indent) aren't numbered. With the option off, or outside a list, it's ignored.
- **An insert adds no empty line** (2026-12-22). There's one below it only when it was inserted on an
  empty line, which it pushes down. The exception is the end of the document, or in front of a table:
  no line follows for the caret, so one is added and stays.
- **The caret goes to the start of the line below the insert**, whether that line is empty or has text.
  - Empty: pass `caretBelow` (OAWriter: a plain body paragraph's props, `blockParaProps('para')`).
    The line is numbered when the insert continues a list.
  - Text: leave `caretBelow` out (it would add a line between). The caret goes in front of the text.
  - Either way the next insert goes in right under the last one. After a statute quote, the quote's
    12 pt after keeps the next line from sitting right under it.
  - Earlier rules: from 12-16 to 12-22 every insert left one empty line; from 12-15 to 12-16
    `replaceBlank` made the insert take the empty line's place (now only for a whole line overwritten).
- **With fill-ins**, the caret goes to the first **empty** one instead. A fill-in the system fills
  itself should go in as plain text, not a FILLIN field, so it's passed over (OAWriter fills none
  yet). Put the caret at the start of the insert, then select the first fill-in **of this
  insert** (`DocEditor.nextFillin(false, { from, to })` does both):

  ```js
  await wordcraft.execute('caret.set', { pos: { story: 'body', path: [at], off: 0 } })
  await wordcraft.execute('oa.nextFillin', { from: at, to: at + paragraphCount })
  ```

  `from` and `to` are body paragraph indexes (`to` exclusive). They keep the search to the inserted
  paragraphs and stop it wrapping around to a fill-in elsewhere in the document. It throws "there are
  no fill-ins" if there are none. Then focus the editor, so typing replaces the fill-in.

## 8. Checklist

- [ ] .docx built from `oa-template.docx`'s package, body replaced, ending in `<w:p/>` before `<w:sectPr>`
- [ ] Paragraph formatting per kind (§2); no `<w:numPr>`
- [ ] `FP_…` bookmark around each form paragraph, `HEADING_…` around each heading; ≤ 40 characters;
      unique against `bodyInfo().bookmarks`; no `next_fp_insert_point`
- [ ] Each `[n]` a bold five-run FILLIN field, ` FILLIN "prompt" \d "[ n ]" `, prompt quote-safe and XML-escaped
- [ ] Caret at offset 0 of a body line (the caret's line, the second half of a line split there, the next paragraph, or a new last line)
- [ ] `caret.set` + `oa.insertDocx` inside one `oa.group` with a label
- [ ] `continueList` for body paragraphs; `caretBelow` only when the line below is empty; no empty line added otherwise
- [ ] With fill-ins: `oa.nextFillin { from, to }`, then focus the editor
- [ ] One insert at a time

## 9. If the Form Paragraph gadget is built inside WordCraft (Rust)

The same commands work from inside the editor. Run them on the session (`app.run(id, params)` in
`ui-egui`, or `session.run(id, &params)` in the engine), with the .docx as base64 in `data` as above.
The .docx builder exists only in TypeScript (`fpDocx.ts`). A Rust gadget would have to port
`fragmentBody` and `fragmentDocx`, or get the bytes from the host page. Either way, §2–§5 are the
contract: the bytes it inserts must look the same.
