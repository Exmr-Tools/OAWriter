/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { readFileSync, statSync } from 'fs'

// No-network guarantee for the built site: the page may load only its own files. Office actions
// can hold confidential, unpublished application content, so nothing may be sent elsewhere.
// Build-only, because Vite's dev server needs an inline script for hot reload.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // React sets inline styles
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'", // the bundled template and form paragraph data
  "frame-src 'self'", // the document editor (public/wordcraft/oa-host.html, which has its own CSP)
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

const cspPlugin = (): Plugin => ({
  name: 'oawriter-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
})

// The version shown in the welcome dialog, from package.json (read here, so `npx vite build` has it too).
const APP_VERSION: string = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')).version

// The WordCraft release our copy is based on, from the "Based on:" line that scripts/sync-wordcraft.sh
// writes into public/wordcraft/VERSION. Empty if the line isn't there: the welcome dialog then leaves it out.
const WORDCRAFT_VERSION = (() => {
  try {
    const text = readFileSync(path.resolve(__dirname, 'public/wordcraft/VERSION'), 'utf8')
    return /^Based on: WordCraft (\S+)$/m.exec(text)?.[1] ?? ''
  } catch {
    return ''
  }
})()

// The editor's unpacked WebAssembly size, so its download shows a percentage even when the server
// compresses it (oa-host.js, ?wasmSize=). 0 if the file isn't there: megabytes are shown instead.
const WASM_SIZE = (() => {
  try {
    return statSync(path.resolve(__dirname, 'public/wordcraft/wordcraft-web_bg.wasm')).size
  } catch {
    return 0
  }
})()

export default defineConfig({
  base: '/OAWriter/',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __WORDCRAFT_VERSION__: JSON.stringify(WORDCRAFT_VERSION),
    __WASM_SIZE__: JSON.stringify(WASM_SIZE),
  },
  plugins: [react(), tailwindcss(), cspPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    target: ['es2020', 'safari17', 'edge120'],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
