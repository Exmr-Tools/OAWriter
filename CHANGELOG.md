# Changelog

What changed in each version of OAWriter, in a few lines each. Every change to how the WordCraft
editor itself behaves is recorded in `docs/wordcraft-changes.md`.

## How versions work

OAWriter's version is MAJOR.MINOR.PATCH ("semantic versioning"), set in `package.json` and shown in
the welcome dialog.

- **PATCH** (0.2.0 → 0.2.1): bug fixes only.
- **MINOR** (0.2.0 → 0.3.0): new features or changed behavior.
- **MAJOR** (0.x → 1.0.0): OAWriter is ready for other examiners to rely on. While it starts with 0,
  anything may still change.

**When to bump:** every merge to `main` deploys, so every pull request that changes the deployed
app (`src/`, `public/`, `index.html`, dependencies) bumps the version: PATCH for fixes, MINOR for
features or changed behavior. Pull requests that only change docs, tests or CI don't bump.

To release a version, in the pull request that ships it:

1. Change `"version"` in `package.json` and run `npm install` (it updates `package-lock.json`).
2. Add a section at the top of this file: the version, the date, and what changed.
3. After the pull request is merged, tag the merge on `main` and push the tag:
   `git tag v0.2.0 <merge commit>` then `git push origin v0.2.0`.

## 0.2.0 (2026-12-20)

Everything merged since the first version (pull requests #1–#9).

- **Outline and Claims tabs** in the side panel: section headings with the rejections, objections
  and allowable subject matter under each; every claim with what the action does with it; notices
  for mistakes (red), contradictions (amber) and to-dos (gray).
- **Welcome dialog** on the first visit, with a real download progress bar; the editor can't be used
  until it is ready, and a failed load is shown with its details. The side panel opens 500 px wide.
- **Fill-ins:** a click on one selects all of it, as F9 does.
- **Insert with required paragraphs:** a General Office Action form paragraph gets two buttons,
  "Insert with required paragraphs" (or "Insert heading and ¶ …" when only its section heading
  would go in) and "Insert ¶ … only". The first opens a card rising from the bottom of the panel: a
  mini page of what goes in, in document order (the section heading when the cursor isn't under
  it, the required paragraphs, the one clicked), with choices as toggles or a dropdown, optional
  ones as dashed Add rows, and paragraphs already in the document as faded lines. Choices start on
  what real actions use most. Paragraphs that belong elsewhere (07-03-aia) aren't inserted. One
  Undo removes the whole insert; the cursor goes to the clicked paragraph's first fill-in.
- **Outline: missing required paragraphs** (red, at the top): "07-03-aia (AIA status) is missing.
  07-21-aia needs it." and "07-21-aia needs 07-20-aia or 07-103 before it." A click goes to the
  paragraph that needs it; the notice clears once the paragraph is anywhere in the action.
- **Form paragraph inserts:** "Insert ¶ … only" (and Insert for paragraphs without the card) puts
  in only the item clicked; numbering continues after a form paragraph's own unnumbered items; each insert leaves one
  empty line below it, numbered when the insert is.
- **Fixed:** a "could not load fonts" error on every visit after the first.
- **Form paragraph data:** "prerequisites" are now *requirements*: what a note says must go before
  a form paragraph, after it ("must be followed by", "conclude with") or with it, how strongly
  (must / should / may), and whether the examiner picks one or several. A generated master list
  (`docs/fp-requirements.md`) adds the section headings and the requirements of requirements.
  Typical picks, counted from about 15,000 real office actions by their `FP_` bookmarks
  (`scripts/fp-usage/`), give each choice its default (`docs/fp-typical-picks.md`).

## 0.1.0 (2026-12-01)

The first version of OAWriter on the WordCraft editor (based on WordCraft 0.19.1): the office action
template, form paragraphs in the side panel with fill-ins, office action numbering, the application
number and art unit in the title bar, autosave in the browser, and Download .docx.
