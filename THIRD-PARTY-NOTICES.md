# Third-party notices

OAWriter bundles the following open-source software into the built site.

| Component | Version | License | Used for |
|---|---|---|---|
| [WordCraft](https://github.com/storytold/wordcraft) web build | 0.19.1, **modified** for OAWriter (in `public/wordcraft/`; the changes are listed in `docs/wordcraft-changes.md`, and `VERSION` names the build) | MIT OR Apache-2.0 | The .docx editor: ribbon, page layout, OOXML open/save |
| Fonts built into WordCraft: Inter, Source Sans 3, Source Serif 4, JetBrains Mono; egui's default fonts (Ubuntu Light, Hack, Noto Emoji, emoji-icon-font) | as released | SIL Open Font License 1.1 (`public/wordcraft/licenses/OFL-*.txt`); egui's fonts as listed in `public/wordcraft/licenses/ATTRIBUTION.md` and `NOTICE` | WordCraft's interface and fallback document fonts |
| Tinos, Arimo (from the @fontsource packages) | as bundled | SIL Open Font License 1.1 (`public/wordcraft/fonts/LICENSE-fonts.md`) | Metric-compatible stand-ins for Times New Roman and Arial |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.2 | MIT | Zip read/write for document properties |
| React, React DOM | 19.x | MIT | UI |
| Tailwind CSS | 4.x | MIT | UI styling |

WordCraft's own license texts are in `public/wordcraft/licenses/` and are published with the site.
The modifications to WordCraft are released under WordCraft's own license (MIT OR Apache-2.0).
All editor access goes through `src/editor/docEditor.ts`, so the editor can be replaced without
touching the rest of the app. `public/wordcraft/VERSION` records the release and file checksums.
