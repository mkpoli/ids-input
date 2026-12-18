// Typst in the page: the compiler and renderer from typst.ts, with the passage's font as the only
// font. The compiler's WebAssembly (28 MB) is larger than a file the site may serve, so it is read
// from jsDelivr at the version the package pins; the renderer's is served with the page.
import { createTypstCompiler, createTypstFontBuilder, createTypstRenderer, initOptions } from '@myriaddreamin/typst.ts'
import rendererWasm from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url'
import { version } from '@myriaddreamin/typst-ts-web-compiler/package.json'

export const COMPILER_WASM = `https://cdn.jsdelivr.net/npm/@myriaddreamin/typst-ts-web-compiler@${version}/pkg/typst_ts_web_compiler_bg.wasm`
const MAIN = '/main.typ'

/** @type {Promise<{ compiler: import('@myriaddreamin/typst.ts').TypstCompiler, renderer: import('@myriaddreamin/typst.ts').TypstRenderer }> | null} */
let loading = null
const load = () => loading ??= (async () => {
  const compiler = createTypstCompiler()
  const renderer = createTypstRenderer()
  await Promise.all([
    compiler.init({ beforeBuild: [initOptions.disableDefaultFontAssets()], getModule: () => COMPILER_WASM }),
    renderer.init({ beforeBuild: [], getModule: () => rendererWasm }),
  ])
  return { compiler, renderer }
})().catch(error => { loading = null; throw error })

/** Starts loading Typst before the first document. */
export const warmTypst = () => { load().catch(() => {}) }

let fontsOf = /** @type {Uint8Array | null} */ (null)

/** The compile running now: a compile swaps the compiler's fonts, so they run one at a time. */
let queue = /** @type {Promise<unknown>} */ (Promise.resolve())

/**
 * Compiles `source` set in `font`: an SVG of its pages, or a PDF, with its diagnostics.
 * @param {string} source @param {Uint8Array} font @param {'svg' | 'pdf'} format
 * @returns {Promise<{ svg?: string, pdf?: Uint8Array, errors: string[] }>}
 */
export function compileTypst(source, font, format) {
  const next = queue.then(() => compile(source, font, format))
  queue = next.catch(() => {})
  return next
}

/** @param {string} source @param {Uint8Array} font @param {'svg' | 'pdf'} format @returns {Promise<{ svg?: string, pdf?: Uint8Array, errors: string[] }>} */
async function compile(source, font, format) {
  const { compiler, renderer } = await load()
  if (fontsOf !== font) {
    const builder = createTypstFontBuilder()
    await builder.init({ beforeBuild: [initOptions.disableDefaultFontAssets()], getModule: () => COMPILER_WASM })
    await builder.addFontData(font)
    await builder.build(async resolver => compiler.setFonts(resolver))
    fontsOf = font
  }
  compiler.addSource(MAIN, source)
  const result = await compiler.compile({ mainFilePath: MAIN, format: /** @type {any} */ (format === 'pdf' ? 1 : 0), diagnostics: 'unix' })
  const errors = /** @type {string[]} */ (result.diagnostics ?? []).map(String)
  if (!result.result) return { errors: errors.length ? errors : ['Typst returned no document'] }
  if (format === 'pdf') return { pdf: result.result, errors }
  return { svg: await renderer.renderSvg({ format: 'vector', artifactContent: result.result }), errors }
}
