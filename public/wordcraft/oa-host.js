// Boots the vendored WordCraft build inside OAWriter's iframe (replaces WordCraft's own index.html,
// whose inline boot script our Content-Security-Policy would block). OAWriter talks to it through the
// ?host=parent messages and window.wordcraft (see src/editor/docEditor.ts).
// Every difference from vanilla WordCraft is recorded, with the reason, in docs/wordcraft-changes.md.
import init from './wordcraft-web.js' // built from our WordCraft copy: npm run wc:sync

// Patent examiner numbering is a WordCraft option in our copy (Options › Proofing › AutoCorrect Options ›
// AutoFormat As You Type, exclusive with "Automatic numbered lists"; crates/engine/src/cmd/oa/numbering.rs
// in ../wordcraft). WordCraft keeps its preferences in this origin's localStorage. Before it starts: no
// start screen (it would cover the document and take the keyboard), no community (Discord) button, and,
// the first time, Patent examiner numbering on (off if the old title-bar switch was turned off) and the
// mini toolbar only for mouse selections.
const OLD_SWITCH = 'oa-examiner-numbering' // the title-bar switch's setting, before the option existed
try {
  const prefs = JSON.parse(localStorage.getItem('wordcraft.ui') || '{}')
  const editing = prefs.editing || {}
  let autocorrect = editing.autocorrect || {}
  if (!('examinerNumbering' in autocorrect)) {
    const on = localStorage.getItem(OLD_SWITCH) !== 'off'
    autocorrect = { ...autocorrect, examinerNumbering: on, ...(on ? { numbering: false } : {}) }
  }
  localStorage.removeItem(OLD_SWITCH)
  localStorage.removeItem('oa-auto-numbered-lists')
  localStorage.setItem(
    'wordcraft.ui',
    JSON.stringify({
      ...prefs,
      showDiscord: false,
      startScreen: false,
      backstage: false,
      editing: { ...editing, autocorrect },
      // The mini toolbar only over mouse selections, the first time (File › Options › General).
      ...(!('miniToolbarMouse' in prefs) ? { miniToolbarMouse: true } : {}),
    }),
  )
} catch {
  // storage blocked: WordCraft starts with its defaults
}

// F9 / Shift+F9 / F10 are fill-in keys in our WordCraft copy (crates/engine/src/cmd/oa/fillin.rs in
// ../wordcraft): next / previous fill-in, and F10 also shows its prompt. WordCraft still sees the keys;
// only the browser's own actions are cancelled (Edge: F9 Immersive Reader, F10 its menu button).
window.addEventListener(
  'keydown',
  (e) => {
    if ((e.key === 'F9' || e.key === 'F10') && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault()
  },
  true,
)

// The Outline panel follows the document and the caret. WordCraft only reports unsaved changes
// appearing or going away, so tell OAWriter after each key, click, paste or drop (once things settle):
// it reads the outline again (oa:activity, handled in src/editor/docEditor.ts).
if (window.parent !== window) {
  let timer = 0
  const changed = () => {
    clearTimeout(timer)
    timer = setTimeout(() => window.parent.postMessage({ type: 'oa:activity' }, location.origin), 150)
  }
  for (const type of ['keyup', 'pointerup', 'paste', 'cut', 'drop']) window.addEventListener(type, changed, true)
}

// Tells OAWriter this page started: its imports loaded (docEditor.ts reports a failure if the page
// finishes loading without it).
window.oaHost = true

/** A message to OAWriter (only when the page runs in OAWriter's iframe). */
const toOAWriter = (msg) => {
  if (window.parent !== window) window.parent.postMessage(msg, location.origin)
}

// The editor is a 60 MB WebAssembly file (cached by the browser after the first visit): show progress
// while it downloads, so a slow first load doesn't look stuck, and send it to OAWriter (oa:progress) for
// the welcome dialog. With compression on the wire (GitHub Pages gzips it) Content-Length is the
// compressed size while the stream counts unpacked bytes, so OAWriter passes the unpacked size it was
// built with (?wasmSize=); without either, megabytes are shown instead of a percentage.
const label = document.getElementById('wordcraft_loading')
const builtSize = Number(new URLSearchParams(location.search).get('wasmSize')) || 0
async function fetchWithProgress(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url.replace('./', '')}: HTTP ${res.status}`)
  if (!res.body) return res
  const total = builtSize || (res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0)
  let loaded = 0
  let shown = ''
  const progress = new TransformStream({
    transform(chunk, controller) {
      loaded += chunk.byteLength
      const text = total
        ? `${Math.min(100, Math.floor((loaded * 100) / total))}%`
        : `${Math.round(loaded / 1048576)} MB`
      // Once per percent (or megabyte), not for every chunk.
      if (text !== shown) {
        shown = text
        if (label) label.textContent = `Loading editor… ${text}`
        toOAWriter({ type: 'oa:progress', loaded, total })
      }
      controller.enqueue(chunk)
    },
    flush() {
      toOAWriter({ type: 'oa:progress', loaded, total: total || loaded })
    },
  })
  return new Response(res.body.pipeThrough(progress), { headers: { 'Content-Type': 'application/wasm' } })
}

try {
  await init({ module_or_path: fetchWithProgress('./wordcraft-web_bg.wasm') })
} catch (e) {
  if (label) label.textContent = 'The editor could not load. Reload the page to try again.'
  toOAWriter({ type: 'oa:failed', error: e instanceof Error ? e.message : String(e) })
  throw e
}
label?.remove()

// Metric-compatible stand-ins for Times New Roman and Arial, so lines and pages break as in Word.
const FONTS = ['tinos', 'arimo'].flatMap((f) =>
  ['400-normal', '400-italic', '700-normal', '700-italic'].map((s) => `${f}-latin-${s}.woff2`),
)

async function loadFonts() {
  // Our WordCraft copy announces window.wordcraft (init() resolves before the app exists).
  if (!window.wordcraft?.execute) await new Promise((r) => window.addEventListener('wordcraft:ready', r, { once: true }))
  for (const name of FONTS) {
    const bytes = new Uint8Array(await (await fetch(`./fonts/${name}`)).arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    try {
      await window.wordcraft.execute('font.add', { data: btoa(s), name })
    } catch (e) {
      // WordCraft keeps added fonts in this origin's IndexedDB and restores them when it starts, so
      // after the first visit they're already there: not an error, go on to the next one.
      if (!String(e instanceof Error ? e.message : e).startsWith('already available')) throw e
    }
  }
}

/** Resolves once the fonts are installed; OAWriter waits for it before opening a document. */
window.oaFontsReady = loadFonts().catch((e) => console.error('OAWriter: could not load fonts', e))
