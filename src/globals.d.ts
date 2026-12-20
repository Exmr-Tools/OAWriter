/** package.json's version, set at build time (`define` in vite.config.ts). */
declare const __APP_VERSION__: string
/** The WordCraft release the editor engine is based on (our copy has changes), or "". */
declare const __WORDCRAFT_VERSION__: string
/** The editor's unpacked WebAssembly size in bytes, at build time (0 if unknown; vite.config.ts). */
declare const __WASM_SIZE__: number
