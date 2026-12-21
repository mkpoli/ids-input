<script>
  // The open data release: what it holds, where the files are and what may be done with them. The
  // counts come from the manifest the build writes beside the files, so the page cannot claim more
  // than the dataset carries.
  import PageHeader from './ui/PageHeader.svelte'
  import { appMessages } from './lib/locales.js'
  import manifest from '../data/open-data/manifest.json'
  import strokes from '../data/open-strokes/manifest.json'
  import survey from '../data/open-survey/manifest.json'
  import seal from '../data/open-seal/manifest.json'

  const en = appMessages('en')
  /** @param {string} key */
  const t = key => en[key] ?? key

  /** @param {number} bytes */
  const size = bytes => bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`
  const rime = strokes.coverage.find(row => row.source === 'rime-stroke'), cns = strokes.coverage.find(row => row.source === 'cns11643'), kanjivg = strokes.coverage.find(row => row.source === 'kanjivg')
  /** @param {'ids' | 'equivalent'} key */
  const total = key => strokes.coverage.reduce((sum, row) => sum + row[key], 0)
</script>

<svelte:head>
  <title>Open data — IDS Workshop</title>
</svelte:head>

<div class="page">
  <PageHeader page="open-data" title="Open data" {t} home="/" links={[{ href: '/data/open-data/README.md', label: 'README' }]}>
    <span class="version">version {manifest.version}</span>
  </PageHeader>

  <main>
    <p class="lead">The IDS descriptions this project transcribed or read, and the kana and Hangul
      shapes the search reads as component spellings, each with the source behind it. The release is
      dedicated to the public domain under CC0 1.0.</p>

    <ul class="stats">
      <li><b>{manifest.counts.descriptions}</b><span>descriptions</span></li>
      <li><b>{manifest.counts.unencoded}</b><span>without a code point</span></li>
      <li><b>{manifest.counts.editorial}</b><span>editorial readings</span></li>
      <li><b>{manifest.counts.sources}</b><span>sources</span></li>
    </ul>

    <h2>Files</h2>
    <ul class="files">
      {#each manifest.files as file (file.name)}
        <li>
          <a href={`/data/open-data/${file.name}`}>{file.name}</a>
          <span class="meta">{size(file.bytes)}</span>
        </li>
      {/each}
    </ul>
    <p class="note">The JSON carries the sources and their notes; the TSV repeats the records as one
      row per description. <code>components.tsv</code> lists BabelStone's numbered components and the
      fragment that writes each out. <code>equivalences.tsv</code> lists the kana and Hangul shapes
      the search reads as component spellings, and <code>equivalences.json</code> is the same table
      with arrays.</p>
    <p class="note">For scripts and agents: <a href="/data/open-data/manifest.json">manifest.json</a>
      is the index; read the files rather than scraping this page. <a href="/llms.txt">llms.txt</a>.</p>

    <h2>Groups</h2>
    <div class="scroll">
      <table>
        <caption class="ui-visually-hidden">Descriptions by group</caption>
        <thead>
          <tr><th scope="col">Group</th><th scope="col">Key</th><th scope="col" class="num">Descriptions</th><th scope="col" class="num">No code point</th></tr>
        </thead>
        <tbody>
          {#each manifest.groups as group (group.key)}
            <tr>
              <td>{group.title}</td>
              <td><code>{group.key}</code></td>
              <td class="num">{group.count}</td>
              <td class="num">{group.unencoded}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <h2>Licence</h2>
    <p><a href={manifest.licence.url}>CC0 1.0 Universal</a>. This project's selection, arrangement,
      source notes and editorial readings are in the public domain. Some records transcribe material
      under other terms; the source records name those terms where the project records them. CHISE's
      Small Seal descriptions stay in the GPL corpus; non-GPL Small Seal tables sit in the Small
      Seal section below.</p>

    <h2>Cite</h2>
    <p class="cite">IDS Input. Open IDS descriptions, version {manifest.version}.
      <a href="https://ids.mkpo.li/open-data">https://ids.mkpo.li/open-data</a></p>

    <h2 id="strokes">Stroke orders</h2>
    <p class="lead">The stroke order of Han characters from CNS 全字庫, Rime's five-stroke dictionary
      and KanjiVG, with orders induced or borrowed for the characters a source lacks and marked so.</p>
    <ul class="stats">
      <li><b>{cns?.recorded.toLocaleString('en')}</b><span>CNS, recorded</span></li>
      <li><b>{rime?.recorded.toLocaleString('en')}</b><span>Rime, recorded</span></li>
      <li><b>{kanjivg?.recorded.toLocaleString('en')}</b><span>KanjiVG, recorded</span></li>
      <li><b>{total('ids').toLocaleString('en')}</b><span>induced from IDS</span></li>
      <li><b>{total('equivalent').toLocaleString('en')}</b><span>by equivalence</span></li>
      <li><b>{total('borrowed').toLocaleString('en')}</b><span>borrowed across sources</span></li>
    </ul>
    <ul class="files stroke-files">
      {#each [...strokes.files, { name: 'manifest.json', bytes: 0 }, ...strokes.texts.map(name => ({ name, bytes: 0 }))] as file (file.name)}
        <li>
          <a href={`/data/open-strokes/${file.name}`}>{file.name}</a>
          {#if file.bytes}<span class="meta">{size(file.bytes)}</span>{/if}
        </li>
      {/each}
    </ul>
    <p class="note">Each file keeps its source's terms:
      {#each strokes.sources as source, index (source.key)}{index ? '; ' : ''}<a href={source.url}>{source.key}</a> {source.licence.spdx ?? source.licence.name}{/each}.</p>

    <h2 id="small-seal">Small Seal</h2>
    <p class="lead">Seal-keyed Han↔Small Seal component associations and derived recursive Small Seal
      IDS for Unicode 18.0 Small Seal (U+3D000–U+3FC3F), built without GPL sources.</p>
    <ul class="stats">
      <li><b>{seal.counts.components.toLocaleString('en')}</b><span>seal components</span></li>
      <li><b>{seal.counts.templates.toLocaleString('en')}</b><span>Sealie templates</span></li>
      <li><b>{seal.counts.links.toLocaleString('en')}</b><span>Han↔Seal links</span></li>
      <li><b>{seal.counts.descriptions.toLocaleString('en')}</b><span>derived Seal IDS</span></li>
    </ul>
    <ul class="files stroke-files">
      {#each [...seal.files, { name: 'manifest.json', bytes: 0 }] as file (file.name)}
        <li>
          <a href={`/data/open-seal/${file.name}`}>{file.name}</a>
          {#if file.bytes}<span class="meta">{size(file.bytes)}</span>{/if}
        </li>
      {/each}
    </ul>
    <p class="note">Each source keeps its own terms:
      {#each seal.sources as source, index (source.key)}{index ? '; ' : ''}<a href={source.url}>{source.key}</a> {source.licence.spdx ?? source.licence.name}{/each}.</p>

    <h2 id="ids-databases">IDS database survey</h2>
    <p class="lead">Empirical cross-alignment of {survey.counts.corpora} public IDS and Han structural
      decomposition corpora ({survey.corpora.join(', ')}), with block coverage, Unicode 15.1 operator
      counts, 10×10 pairwise similarity matrices, and a UPGMA cluster tree. Interactive view on the
      <a href="./ids-databases.html">IDS databases appendix</a>.</p>
    <ul class="stats">
      <li><b>{survey.counts.corpora}</b><span>aligned corpora</span></li>
      <li><b>{survey.counts.sharedCore.toLocaleString('en')}</b><span>core shared ideographs</span></li>
      <li><b>{survey.counts.examples}</b><span>side-by-side examples</span></li>
    </ul>
    <ul class="files stroke-files">
      {#each [...survey.files, { name: 'manifest.json', bytes: 0 }] as file (file.name)}
        <li>
          <a href={`/data/open-survey/${file.name}`}>{file.name}</a>
          {#if file.bytes}<span class="meta">{size(file.bytes)}</span>{/if}
        </li>
      {/each}
    </ul>
    <p class="note">{survey.licence.note}</p>

    <h2>Rebuild</h2>
    <p>The files are built from this repository with <code>bun scripts/build_open_ids.mjs</code>;
      <code>--check</code> fails when a committed file differs.</p>
  </main>
</div>

<style>
  .page{display:flex;flex-direction:column;min-height:100dvh}
  .version{font-size:11.5px;color:var(--ui-color-ink-muted);border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-pill);padding:2px 8px;font-variant-numeric:tabular-nums}

  main{width:100%;max-width:1080px;margin:0 auto;padding:26px max(18px,env(safe-area-inset-right)) 64px max(18px,env(safe-area-inset-left))}
  .lead{margin:0;max-width:74ch;font-size:17px;line-height:1.55}
  .note{margin:10px 0 0;max-width:80ch;font-size:12.5px;line-height:1.6;color:var(--ui-color-ink-muted)}
  .note code,.cite code{font-size:.95em}

  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:20px 0 0;padding:0;list-style:none}
  .stats li{display:grid;gap:2px;padding:12px 14px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);background:var(--ui-color-surface);box-shadow:var(--ui-shadow-1)}
  .stats b{font-size:26px;font-weight:650;line-height:1.1;font-variant-numeric:tabular-nums}
  .stats span{font-size:12.5px;color:var(--ui-color-ink-muted)}

  h2{margin:34px 0 10px;padding-top:10px;border-top:1px solid var(--ui-color-border);font-size:18px}

  .files{display:grid;gap:8px;margin:0;padding:0;list-style:none}
  .files li{display:flex;align-items:baseline;gap:10px;padding:9px 12px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);background:var(--ui-color-surface)}
  .files a{color:var(--ui-color-accent);text-decoration:none;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
  .files a:hover{text-decoration:underline}
  .files .meta{margin-left:auto;font-size:12px;color:var(--ui-color-ink-muted);font-variant-numeric:tabular-nums}

  .scroll{overflow-x:auto;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);background:var(--ui-color-surface)}
  table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px;line-height:1.45}
  th,td{padding:7px 11px;text-align:left;border-bottom:1px solid var(--ui-color-border)}
  thead th{background:var(--ui-color-surface);font-size:12px;color:var(--ui-color-ink-muted);border-bottom:2px solid var(--ui-color-border-strong)}
  tbody tr:last-child td{border-bottom:none}
  tbody tr:hover td{background:var(--ui-color-surface-hover)}
  .num{text-align:right;font-variant-numeric:tabular-nums}
  code{font-size:.92em;color:var(--ui-color-ink-muted)}

  p{margin:0;max-width:78ch;line-height:1.55;font-size:14px}
  p a{color:var(--ui-color-accent)}
  .cite{font-family:var(--cjk-sans);font-size:13px;color:var(--ui-color-ink-muted)}
  .cite a{color:var(--ui-color-accent);text-decoration:none;overflow-wrap:anywhere}

  @media (max-width:640px){
    h1,.slash,.version{display:none}
    .lead{font-size:15.5px}
    .stats{grid-template-columns:1fr 1fr}
    .stats b{font-size:22px}
  }
  .files.stroke-files{margin-top:12px}
</style>
