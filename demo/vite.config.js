import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { loadRetryScript } from './lib/load-retry.js'
import { entryProblem, parseEntries, withEntry, withoutEntry } from '../src/core/stroke-entry.js'

// The recognizer's WebAssembly runtime is read from the package at serve and build time, so no
// 12 MB binary lives in the repository.
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const ORT = ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']
const ORT_DIR = fileURLToPath(new URL('../node_modules/onnxruntime-web/dist/', import.meta.url))
const ORT_ALIAS = fileURLToPath(new URL('../node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url))

// The fallback webfont's shards load on demand (src/svelte/fallback-font.js): the build takes its
// `@font-face` rules out of the stylesheet and writes a list of the published shards the app reads,
// so the page asks for only the ranges it shows. The dev server serves the files as they are.
const CSS_FACE = /@font-face\{[^}]*IDS Fallback[^}]*\}/g

/** Every built page recovers from an entry module that fails to load (`lib/load-retry.js`). The
 *  script follows the charset, which a browser looks for in the first 1,024 bytes. */
function loadRetry() {
  return {
    name: 'load-retry',
    apply: 'build',
    /** @param {string} html @param {{ path: string }} page */
    transformIndexHtml(html, { path }) {
      const charset = '<meta charset="utf-8">'
      if (!html.includes(charset)) throw new Error(`${path} names no charset`)
      return html.replace(charset, () => `${charset}\n  <script>${loadRetryScript()}</script>`)
    },
  }
}

function lazyFallbackFont() {
  return {
    name: 'lazy-fallback-font',
    enforce: 'pre',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const asset of Object.values(bundle)) {
        if (!asset.fileName.endsWith('.css')) continue
        const text = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source)
        if (!text.match(CSS_FACE)) continue
        asset.source = text.replace(CSS_FACE, '')
        // The published shards' names, which the app reads to build each face's URL.
        const files = {}
        for (const name of Object.keys(bundle)) {
          const match = /^(?:assets\/)?([0-9a-f]{3})-[^/]+\.woff2$/.exec(name)
          if (match) files[match[1]] = name
        }
        this.emitFile({ type: 'asset', fileName: 'unicode.json', source: JSON.stringify({ files }) })
      }
    },
  }
}

// The outlines the drawing engine draws without an export, served from the demo's own bundle: each
// file as an asset of its own name under `assets/`, and a module naming every one by the path the
// engine reads it at.
const ENGINE_DATA = fileURLToPath(new URL('../node_modules/@han-compose/composer/data/', import.meta.url))
const ENGINE_OUTLINES = [
  ...readdirSync(join(ENGINE_DATA, 'sources'))
    .sort()
    .flatMap(name => ['outlines.json.gz', 'templates.json.gz']
      .filter(file => existsSync(join(ENGINE_DATA, 'sources', name, file)))
      .map(file => `sources/${name}/${file}`)),
  // The Sans cuts of the numbered components, which the palette lays over its own outlines.
  'numbered-sans-outlines.json.gz',
  // Custom component cuts and positional host libraries across Sans and Serif.
  'custom-forms.json.gz',
  ...readdirSync(join(ENGINE_DATA, 'unicode/outlines')).map(file => `unicode/outlines/${file}`),
]
const ENGINE_MODULE = '\0ids-engine-outlines'
function engineOutlines() {
  let done = false, base = '/', isBuild = false
  /** @type {Record<string, string>} */
  let mapped = {}
  return {
    name: 'engine-outlines',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`
      isBuild = config.command === 'build'
    },
    resolveId: id => id === 'ids-engine-outlines' ? ENGINE_MODULE : null,
    // The files are read from the package, which stands outside this checkout's root.
    configureServer(server) { server.middlewares.use((request, response, next) => {
      const path = decodeURIComponent((request.url ?? '').split('?')[0])
      if (!path.startsWith(`${base}assets/`)) return next()
      const name = path.slice(`${base}assets/`.length)
      if (!ENGINE_OUTLINES.includes(name)) return next()
      response.setHeader('content-type', 'application/octet-stream')
      response.end(readFileSync(join(ENGINE_DATA, name)))
    }) },
    load(id) {
      if (id !== ENGINE_MODULE) return null
      // Emitted once with content-hashed filenames on build, since `/assets/*` is served
      // `immutable` for a year by Cloudflare and unhashed files stay stale in returning browsers.
      if (!done) {
        done = true
        mapped = {}
        for (const path of ENGINE_OUTLINES) {
          if (isBuild) {
            const source = readFileSync(join(ENGINE_DATA, path))
            const hash = createHash('sha256').update(source).digest('hex').slice(0, 8)
            const outPath = path.replace(/(\.json\.gz)$/, `.${hash}$1`)
            this.emitFile({ type: 'asset', fileName: `assets/${outPath}`, source })
            mapped[path] = `${base}assets/${outPath}`
          } else {
            mapped[path] = `${base}assets/${path}`
          }
        }
      }
      return `export default ${JSON.stringify(mapped)}`
    },
  }
}

const HAN2IDS_FILES = new Set(['itos.json', 'encoder-int8.onnx', 'decoder-int8.onnx'])
function han2idsModels() {
  const candidates = [
    process.env.HAN2IDS_MODELS_DIR,
    fileURLToPath(new URL('../../han2ids/demo/static/models/', import.meta.url)),
    fileURLToPath(new URL('../../han2ids/build/onnx/', import.meta.url)),
    fileURLToPath(new URL('../../../han2ids/demo/static/models/', import.meta.url)),
    fileURLToPath(new URL('../../../han2ids/build/onnx/', import.meta.url)),
  ].filter(Boolean)

  /** @param {import('vite').Connect.Server} middlewares */
  const attach = middlewares => {
    middlewares.use('/ocr/models', async (request, response, next) => {
      const name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, ''))
      if (!HAN2IDS_FILES.has(name)) return next()
      for (const dir of candidates) {
        const file = join(/** @type {string} */ (dir), name)
        if (existsSync(file) && statSync(file).isFile()) {
          const data = readFileSync(file)
          response.setHeader('Content-Type', name.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream')
          response.setHeader('Content-Length', String(data.byteLength))
          response.end(data)
          return
        }
      }
      try {
        const upstream = await fetch(`https://ids.mkpo.li/ocr/models/${name}`)
        if (!upstream.ok) {
          response.statusCode = upstream.status
          response.end()
          return
        }
        const data = Buffer.from(await upstream.arrayBuffer())
        response.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream')
        response.setHeader('Content-Length', String(data.byteLength))
        response.end(data)
      } catch {
        response.statusCode = 502
        response.end()
      }
    })
  }

  return {
    name: 'han2ids-models',
    configureServer(server) { attach(server.middlewares) },
    configurePreviewServer(server) { attach(server.middlewares) },
  }
}

function ortAssets() {
  return {
    name: 'ort-assets',
    configureServer(server) {
      server.middlewares.use('/ort', (request, response, next) => {
        const name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, ''))
        if (!ORT.includes(name)) return next()
        response.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
        response.end(readFileSync(join(ORT_DIR, name)))
      })
    },
    writeBundle() {
      const out = join(import.meta.dirname, '..', 'dist', 'ort')
      mkdirSync(out, { recursive: true })
      for (const name of ORT) copyFileSync(join(ORT_DIR, name), join(out, name))
    },
  }
}

// The open data release keeps its files where the build script writes them, under
// data/open-data/, and serves them at /data/open-data/: the page links to stable paths, and the
// build puts the same directory beside the app.
const OPEN_DATA = fileURLToPath(new URL('../data/open-data/', import.meta.url))
const OPEN_DATA_TYPES = { '.json': 'application/json; charset=utf-8', '.tsv': 'text/tab-separated-values; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.gz': 'application/gzip', '.txt': 'text/plain; charset=utf-8' }
// The stroke-order release sits beside it under data/open-strokes/, served at /data/open-strokes/.
const OPEN_STROKES = fileURLToPath(new URL('../data/open-strokes/', import.meta.url))
// The non-GPL Small Seal release sits under data/open-seal/, served at /data/open-seal/ alongside
// its compressed tables in data/.
const OPEN_SEAL = fileURLToPath(new URL('../data/open-seal/', import.meta.url))
// The 10-corpus IDS database survey JSON sits in demo/lib/ and its manifest in data/open-survey/,
// served at /data/open-survey/.
const OPEN_SURVEY = fileURLToPath(new URL('../data/open-survey/', import.meta.url))
const DEMO_LIB = fileURLToPath(new URL('./lib/', import.meta.url))
const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url))

// The stroke-order entry page (`strokes.html`) is served while developing only, and saves into
// `data/stroke-orders-entered.tsv`: the file is the store, and the data build reads it. No build
// publishes the page.
const ENTERED = fileURLToPath(new URL('../data/stroke-orders-entered.tsv', import.meta.url))
function strokeEntries() {
  return {
    name: 'stroke-entries',
    configureServer(server) {
      server.middlewares.use('/api/stroke-entries', (request, response) => {
        const answer = (status, body) => { response.statusCode = status; response.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8'); response.end(body) }
        if (request.method === 'GET') return answer(200, readFileSync(ENTERED, 'utf8'))
        if (request.method !== 'POST' && request.method !== 'DELETE') return answer(405, '')
        // Only this server's own page writes the file: a write names its origin, as a browser's does,
        // and a page elsewhere is refused by it. A JSON body cannot be sent across origins without a
        // preflight this server does not answer.
        const origin = request.headers.origin
        if (!origin || new URL(origin).host !== request.headers.host || !/^application\/json\b/.test(request.headers['content-type'] ?? '')) return answer(403, '')
        let body = ''
        request.on('data', chunk => { body += chunk })
        request.on('end', () => {
          try {
            const entry = JSON.parse(body), text = readFileSync(ENTERED, 'utf8')
            if (request.method === 'POST' && entryProblem(entry)) return answer(400, entryProblem(entry))
            const next = request.method === 'POST' ? withEntry(text, entry) : withoutEntry(text, String(entry.char), String(entry.source))
            // The build refuses what this would not read back.
            parseEntries(next)
            writeFileSync(ENTERED, next)
            answer(200, next)
          } catch (error) { answer(400, String(error)) }
        })
      })
    },
  }
}

function openData() {
  return {
    name: 'open-data',
    configureServer(server) {
      server.middlewares.use('/data/open-data', (request, response, next) => {
        let name
        try { name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, '')) } catch { return next() }
        const file = join(OPEN_DATA, name)
        if (!name || name.startsWith('.') || name.includes('/') || !existsSync(file) || !statSync(file).isFile()) return next()
        response.setHeader('Content-Type', OPEN_DATA_TYPES[extname(file)] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
      server.middlewares.use('/data/open-strokes', (request, response, next) => {
        let name
        try { name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, '')) } catch { return next() }
        const file = join(OPEN_STROKES, name)
        if (!name || name.startsWith('.') || name.includes('/') || !existsSync(file) || !statSync(file).isFile()) return next()
        response.setHeader('Content-Type', OPEN_DATA_TYPES[extname(file)] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
      server.middlewares.use('/data/open-seal', (request, response, next) => {
        let name
        try { name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, '')) } catch { return next() }
        if (!name || name.startsWith('.') || name.includes('/')) return next()
        const sealManifest = JSON.parse(readFileSync(join(OPEN_SEAL, 'manifest.json'), 'utf8'))
        const allowed = new Set(['manifest.json', ...sealManifest.files.map(file => file.name)])
        if (!allowed.has(name)) return next()
        const inSeal = join(OPEN_SEAL, name)
        const file = existsSync(inSeal) ? inSeal : join(DATA_DIR, name)
        if (!existsSync(file) || !statSync(file).isFile()) return next()
        response.setHeader('Content-Type', OPEN_DATA_TYPES[extname(file)] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
      server.middlewares.use('/data/open-survey', (request, response, next) => {
        let name
        try { name = decodeURIComponent((request.url ?? '').split('?')[0].replace(/^\//, '')) } catch { return next() }
        if (!name || name.startsWith('.') || name.includes('/')) return next()
        const surveyManifest = JSON.parse(readFileSync(join(OPEN_SURVEY, 'manifest.json'), 'utf8'))
        const allowed = new Set(['manifest.json', ...surveyManifest.files.map(file => file.name)])
        if (!allowed.has(name)) return next()
        const inSurvey = join(OPEN_SURVEY, name)
        const file = existsSync(inSurvey) ? inSurvey : join(DEMO_LIB, name)
        if (!existsSync(file) || !statSync(file).isFile()) return next()
        response.setHeader('Content-Type', OPEN_DATA_TYPES[extname(file)] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
    },
    writeBundle() {
      const out = join(import.meta.dirname, '..', 'dist', 'data', 'open-data')
      mkdirSync(out, { recursive: true })
      for (const name of ['descriptions.json', 'descriptions.tsv', 'components.tsv', 'manifest.json', 'README.md']) {
        if (existsSync(join(OPEN_DATA, name))) copyFileSync(join(OPEN_DATA, name), join(out, name))
      }
      const strokes = join(import.meta.dirname, '..', 'dist', 'data', 'open-strokes')
      mkdirSync(strokes, { recursive: true })
      const listed = JSON.parse(readFileSync(join(OPEN_STROKES, 'manifest.json'), 'utf8'))
      for (const name of ['manifest.json', ...listed.texts, ...listed.files.map(file => file.name)]) copyFileSync(join(OPEN_STROKES, name), join(strokes, name))
      const seal = join(import.meta.dirname, '..', 'dist', 'data', 'open-seal')
      mkdirSync(seal, { recursive: true })
      const sealManifest = JSON.parse(readFileSync(join(OPEN_SEAL, 'manifest.json'), 'utf8'))
      for (const name of ['manifest.json', ...sealManifest.files.map(file => file.name)]) {
        const src = existsSync(join(OPEN_SEAL, name)) ? join(OPEN_SEAL, name) : join(DATA_DIR, name)
        copyFileSync(src, join(seal, name))
      }
      const survey = join(import.meta.dirname, '..', 'dist', 'data', 'open-survey')
      mkdirSync(survey, { recursive: true })
      const surveyManifest = JSON.parse(readFileSync(join(OPEN_SURVEY, 'manifest.json'), 'utf8'))
      for (const name of ['manifest.json', ...surveyManifest.files.map(file => file.name)]) {
        const src = existsSync(join(OPEN_SURVEY, name)) ? join(OPEN_SURVEY, name) : join(DEMO_LIB, name)
        copyFileSync(src, join(survey, name))
      }
    },
  }
}

// A static site served at the root of https://ids.mkpo.li/ behind the worker in `worker/`, which
// answers any path with the app so a sequence can live in the path.
export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  // What the page says it is when someone reports a problem: the package's version and the commit
  // the deploy built, `dev` for a build the CI did not make.
  define: {
    __APP_VERSION__: JSON.stringify(VERSION),
    __BUILD_COMMIT__: JSON.stringify(process.env.GITHUB_SHA || process.env.VITE_BUILD_COMMIT || 'dev'),
  },
  plugins: [loadRetry(), lazyFallbackFont(), svelte(), ortAssets(), han2idsModels(), engineOutlines(), openData(), strokeEntries()],
  resolve: { alias: { 'onnxruntime-web/wasm': ORT_ALIAS } },
  // The drawing engine starts its Worker from `new URL('./worker.js', import.meta.url)`, which Vite
  // resolves from source; pre-bundled, that URL points nowhere. Its polygon clipper is CommonJS, which
  // a browser cannot import until Vite has bundled it.
  optimizeDeps: { exclude: ['@han-compose/composer'], include: ['@han-compose/composer > clipper-lib'] },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022',
    // A fallback shard is fetched when a character needs it; inlined, the small ones would ride in
    // the first scripts as base64, which hardly compresses.
    assetsInlineLimit: file => file.endsWith('.woff2') ? false : undefined,
    rollupOptions: { input: { index: `${import.meta.dirname}/index.html`, compare: `${import.meta.dirname}/compare.html`, 'font-compare': `${import.meta.dirname}/font-compare.html`, 'font-inventory': `${import.meta.dirname}/font-inventory.html`, 'font-mixer': `${import.meta.dirname}/font-mixer.html`, typeset: `${import.meta.dirname}/typeset.html`, engines: `${import.meta.dirname}/engines.html`, 'ids-databases': `${import.meta.dirname}/ids-databases.html`, sources: `${import.meta.dirname}/sources.html`, embed: `${import.meta.dirname}/embed.html`, editor: `${import.meta.dirname}/editor.html`, design: `${import.meta.dirname}/design.html`, 'open-data': `${import.meta.dirname}/open-data.html`, unencoded: `${import.meta.dirname}/unencoded.html`, ucv: `${import.meta.dirname}/ucv.html`, normalization: `${import.meta.dirname}/normalization.html`, baishi: `${import.meta.dirname}/baishi.html`, 'baishi-cheatsheet': `${import.meta.dirname}/baishi-cheatsheet.html`, 'baishi-railroad': `${import.meta.dirname}/baishi-railroad.html`, 'component-atlas': `${import.meta.dirname}/component-atlas.html`, components: `${import.meta.dirname}/components.html`, history: `${import.meta.dirname}/history.html` } } },
  // The drawing engine's files, outside this checkout's root: a dependency that is a directory is
  // read where it stands, and its Worker is a `file:` module the page asks for by that path.
  server: { fs: { strict: false, allow: ['..', join(import.meta.dirname, '..', 'node_modules', '@han-compose', 'composer')] } },
})
