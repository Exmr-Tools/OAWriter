# Inserting form paragraphs and headings: where they go and where the caret ends up

These rules apply to every form paragraph (FP) and every heading. They don't cover list numbering, or
inserting an FP together with its required paragraphs.

## Flowchart

```mermaid
flowchart TD
  S([Insert an FP or heading]) --> B{Caret in the body?}
  B -->|No| R[Refuse with a message]
  B -->|Yes| T{Is a fill-in selected?}
  T -->|Yes| Z[Insert directly after the entire FP that contains the fill-in]
  T -->|No| A[Insert directly at the caret, overwriting any selected text and pushing anything after it down]
  Z --> Q{Is the insert at the bottom of the document?}
  A --> Q
  Q -->|Yes| E[One empty line below the insert]
  Q -->|No| N[No empty line added]
  E --> F{Any empty fill-ins in the insert?}
  N --> F
  F -->|Yes| X([Select the first empty fill-in])
  F -->|No| P([Caret at the start of the next line, empty or not])
```

## Notes on the flowchart

- **Line** means a whole paragraph, not one row of wrapped text.
- **Body** means the main text of the document: not a header, a footer or a table.
- **Hidden characters don't count as text.** A bookmark can put a hidden character in front of a
  paragraph's first word or after its last. A caret beside it is still at the start or end of the line.
- **Directly at the caret** means:
  - On an empty line: the insert goes there, and the empty line is pushed down.
  - At the start of a line with text: the insert goes there, and the text is pushed down.
  - At the end of a line: the insert goes below that line.
  - In the middle of a line: the line is split. The text after the caret becomes its own paragraph
    below the insert, with the same formatting. In a numbered list it gets its own number.
- **With a fill-in selected, "the entire FP"** is everything inside its bookmark, up to the start of the
  next FP or heading if one comes first. For a fill-in that isn't in an FP, it's the paragraph it's in.
- **Only a selected fill-in does that.** With an ordinary caret in the middle of an FP, such as right
  after typing over a fill-in, the insert goes at the caret and splits that FP.
- **Selected text** is overwritten, and what comes after it is pushed down. If the selection was all of
  its line, no empty line is left in its place.
- **A selection with a fill-in anywhere in it counts as "a fill-in is selected".** Nothing is
  overwritten, and the insert goes after that FP (the last one, if the selection has fill-ins in several).
- **At the bottom of the document** means no line follows the insert. If the document already ends in an
  empty line, that line is the one empty line; a second isn't added.
- **Just before a table**, an empty line is also added below the insert, because there is no line for
  the caret to go to.
- **Pre-filled fill-ins are skipped.** If the system fills in some of an FP's fill-ins itself, the
  caret goes to the first one still empty. If none are empty, it goes to the start of the next line.
- **One Undo removes the whole insert**, and brings back any text it overwrote.

## Format assumptions

The flowchart relies on these.

### Both FPs and headings

- **They are whole paragraphs.** An insert is never merged into the line it lands on. At a caret in the
  middle of a line, that line is split around it.
- **Nothing blank at the start or end.** There is no empty line, line break or space before the first
  word or after the last.
- **They end with their own paragraph mark and nothing more.** That mark ends the last line. It does
  not create an empty line below.
- **An empty line below is never part of the FP or heading.** It was already in the document, or the
  insert step added it.
- **Each is wrapped in its own bookmark**, which starts before the first word and ends after the last.
  The line below is outside it.
- **They carry no list numbers of their own.** The insert step adds those.

### Form paragraphs

- An FP has one or more paragraphs, with no empty lines between them.
- An FP can have any number of fill-ins, or none.
- Body text is double-spaced with a 0.5″ first-line indent.
- Statute quotes are single-spaced, indented 0.5″ on both sides, with 12 pt of space after. That gap is
  paragraph spacing, not an empty line.
- Some paragraphs start with their own typed label, such as "1." or "(A)". The label is ordinary text,
  not a list number.

### Headings

- A heading is always a single paragraph: centered, bold italic, double-spaced, and kept on the same
  page as the next line.
- It has no fill-ins, so the caret always goes to the start of the next line.
- It is never numbered.
