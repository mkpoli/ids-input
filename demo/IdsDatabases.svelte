<script>
  // Appendix surveying IDS and Han structural decomposition databases: taxonomy, status,
  // block-level coverage, Unicode 15.1 operator adoption, pairwise clustering across 97,679
  // shared UCS ideographs, yi-bai lv0/lv1/lv2 levels, disagreement explorer, and literature.
  import PageHeader from './ui/PageHeader.svelte'
  import { appMessages } from './lib/locales.js'
  import survey from './lib/ids-databases.json'

  const en = appMessages('en')
  /** @param {string} key */
  const t = key => en[key] ?? key

  /** @typedef {{ name: string, family: string, status: string, statusCls: string, ucs: number, ucsLabel?: string, range: string, unencoded: string, license: string }} RegistryRow */
  /** @type {RegistryRow[]} */
  const REGISTRY = [
    { name: 'CHISE-UCS', family: 'Ontology', status: 'Active', statusCls: 'active', ucs: 102893, range: 'Basic–Ext-J + Compat', unencoded: '&CDP-;, &GT-;, &AJ1-; (4,043)', license: 'GPL-2.0' },
    { name: 'CHISE Non-UCS', family: 'Ontology', status: 'Maintained', statusCls: 'maintained', ucs: 0, ucsLabel: '147,088 (non-UCS)', range: 'Daikanwa, HZK, CNS, CBETA, SW', unencoded: 'Native entity IDs', license: 'GPL-2.0' },
    { name: 'BabelStone IDS.TXT', family: 'IRG Flat', status: 'Active', statusCls: 'active', ucs: 97680, ucsLabel: '97,680 (103,825 bundled)', range: 'Basic–Ext-I + 12 Compat', unencoded: '{1}–{120} (2,352 chars)', license: 'Public Domain' },
    { name: 'yi-bai/ids (lv0/1/2)', family: 'Multi-Level', status: 'Active', statusCls: 'active', ucs: 102033, range: 'Basic–Ext-J + Rad/Stroke', unencoded: 'Bai #(...) / {...} (569 in lv1)', license: 'MIT' },
    { name: 'cjkvi/cjkvi-ids', family: 'IRG Flat', status: 'Maintained', statusCls: 'maintained', ucs: 88908, range: 'Basic–Ext-F + Compat', unencoded: '&CDP-xxxx; entities', license: 'Mixed (GPL-derived)' },
    { name: 'hfhchan/ids', family: 'IRG Flat', status: 'Maintained', statusCls: 'maintained', ucs: 47904, range: 'Basic–Ext-I (curated)', unencoded: 'Unicode-only / atomic', license: 'MIT' },
    { name: 'Unicode Unihan kIDS', family: 'IRG Flat', status: 'Proposed', statusCls: 'proposed', ucs: 0, ucsLabel: 'Unpopulated', range: 'Planned: All Unihan', unencoded: 'Encoded IDCs + components', license: 'Unicode License' },
    { name: 'han-compose', family: 'Multi-Level', status: 'Active', statusCls: 'active', ucs: 101947, range: 'BabelStone + yi-bai Ext-J', unencoded: '{n} + 7 drawn overrides', license: 'MIT' },
    { name: 'ids-input', family: 'Ontology', status: 'Active', statusCls: 'active', ucs: 102893, ucsLabel: 'Merged (~103k)', range: 'CHISE + Babel + yi-bai', unencoded: '2,058 X-IDs + 634 glyph-ids', license: 'MIT / GPL corpus' },
    { name: 'Academia Sinica CDP', family: 'Ontology', status: 'Maintained', statusCls: 'maintained', ucs: 70000, ucsLabel: '~70k+ (incl. ancient)', range: 'Oracle bone to modern', unencoded: 'CDP PUA inventory', license: 'Academic' },
    { name: 'amake/cjk-decomp', family: 'Non-IDC', status: 'Frozen', statusCls: 'frozen', ucs: 74571, range: 'Basic–Ext-D + Compat', unencoded: '~10k 5-digit IDs', license: 'MIT / Custom' },
    { name: 'MakeMeAHanzi', family: 'Non-IDC', status: 'Frozen', statusCls: 'frozen', ucs: 9574, range: 'Common ZH (BMP)', unencoded: '？ placeholder', license: 'Arphic / LGPL' },
    { name: 'KanjiVG', family: 'Non-IDC', status: 'Maintained', statusCls: 'maintained', ucs: 6446, ucsLabel: '6,446 Han (6,703 total)', range: 'JIS Kanji + Kana', unencoded: 'SVG <g> element tags', license: 'CC BY-SA 3.0' },
    { name: 'GlyphWiki / Wenlin CDL', family: 'Non-IDC', status: 'Active', statusCls: 'active', ucs: 100000, ucsLabel: '100k+ glyphs', range: 'UCS + historical variants', unencoded: 'KAGE / XML CDL strokes', license: 'Open / Proprietary' },
  ]

  const IDC_META = [
    { ch: '⿰', cp: 'U+2FF0', name: 'Left to right', v151: false },
    { ch: '⿱', cp: 'U+2FF1', name: 'Above to below', v151: false },
    { ch: '⿲', cp: 'U+2FF2', name: 'Left to middle and right', v151: false },
    { ch: '⿳', cp: 'U+2FF3', name: 'Above to middle and below', v151: false },
    { ch: '⿴', cp: 'U+2FF4', name: 'Full surround', v151: false },
    { ch: '⿵', cp: 'U+2FF5', name: 'Surround from above', v151: false },
    { ch: '⿶', cp: 'U+2FF6', name: 'Surround from below', v151: false },
    { ch: '⿷', cp: 'U+2FF7', name: 'Surround from left', v151: false },
    { ch: '⿸', cp: 'U+2FF8', name: 'Surround from upper left', v151: false },
    { ch: '⿹', cp: 'U+2FF9', name: 'Surround from upper right', v151: false },
    { ch: '⿺', cp: 'U+2FFA', name: 'Surround from lower left', v151: false },
    { ch: '⿻', cp: 'U+2FFB', name: 'Overlaid', v151: false },
    { ch: '⿼', cp: 'U+2FFC', name: 'Surround from right (15.1)', v151: true },
    { ch: '⿽', cp: 'U+2FFD', name: 'Surround from lower right (15.1)', v151: true },
    { ch: '⿾', cp: 'U+2FFE', name: 'Horizontal reflection (15.1)', v151: true },
    { ch: '⿿', cp: 'U+2FFF', name: 'Rotation (15.1)', v151: true },
    { ch: '㇯', cp: 'U+31EF', name: 'Subtraction (15.1)', v151: true },
    { ch: '〾', cp: 'U+303E', name: 'Ideographic variation indicator', v151: true },
  ]

  const YIBAI_LEVELS = [
    { file: 'ids_lv0.txt', policy: 'Stroke-level strict: distinguishes minor stroke shapes via inline suffixes (., w, t, d, J, s) and splits stroke-variant forms', multi: '42.4%', vsLv1: '11.9% exact (95.8% leaf Jaccard)', use: 'Glyph-exact and font-variant analysis' },
    { file: 'ids_lv1.txt', policy: 'Stroke-merged: collapses minor stroke differences (丶 vs 乀, hook shapes, 亠. vs 亠J) while keeping regional components distinct', multi: '12.9%', vsLv1: '100%', use: 'Default level used by zi.tools' },
    { file: 'ids_lv2.txt', policy: 'UCV-merged: further merges components deemed unifiable under IRG Unifiable Component Variations (UCV)', multi: '12.6%', vsLv1: '97.7% exact (98.2% leaf Jaccard)', use: 'Cross-region lookup and Unicode-unified matching' },
  ]

  const YIBAI_EXAMPLES = [
    { ch: '七', lv0: '⿻乚.一.(.); ⿻乚w一.(T); ⿻乚t一.(t)', lv1: '⿻乚一(.,T)', lv2: '⿻乚一(.,T)', diff: 'lv0→lv1 drops stroke-shape suffixes (., w, t)' },
    { ch: '丘', lv0: '⿱⿸𠂆s丅一.(.); ⿱⿸𠂆s丅一t(t)', lv1: '⿱斤一', lv2: '⿱斤一', diff: 'lv0→lv1 collapses stroke-level ⿸𠂆s丅 into 斤' },
    { ch: '亮', lv0: '⿳亠.口.冗.(.); ⿳亠.口.⿱冖儿.(H); ⿳亠J口.⿱冖儿.(J)', lv1: '⿳亠口冗(.); ⿳亠口⿱冖儿(H,J)', lv2: '⿳亠口冗(.,H,J)', diff: 'lv0→lv1 merges 亠./亠J; lv1→lv2 merges ⿱冖儿 into 冗 via UCV' },
    { ch: '且', lv0: '⿴𠀃.二.(.); ⿴𠀃t二.(t)', lv1: '⿱⺝一 (alt: ⿴𠀃二)', lv2: '⿱⺝一 (alt: ⿴𠀃二)', diff: 'lv1 introduces a decomposition absent from lv0' },
  ]

  /** @type {Record<'exact' | 'top_op' | 'leaf_jaccard', string>} */
  const METRIC_DESC = {
    exact: 'Percentage of 97,679 shared characters where at least one IDS string matches verbatim. yibai-lv0 drops to ~10% because of inline stroke-level markers (\'.\', \'s\').',
    top_op: 'Percentage of shared characters where primary decompositions agree on the root IDC operator (e.g., ⿰ vs ⿱). High agreement (95.2–99.9%) confirms shared structural consensus.',
    leaf_jaccard: 'Mean Jaccard similarity of non-operator leaf components (stripping ASCII and entity/brace placeholders) on primary sequences.',
  }

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  /** @type {keyof RegistryRow} */
  let sortKey = $state('ucs')
  /** @type {'ascending' | 'descending'} */
  let sortDir = $state('descending')
  let sortStatus = $state('')

  /** @param {keyof RegistryRow} key */
  function toggleSort(key) {
    if (sortKey === key) sortDir = sortDir === 'ascending' ? 'descending' : 'ascending'
    else { sortKey = key; sortDir = key === 'ucs' ? 'descending' : 'ascending' }
    sortStatus = `Sorted by ${key}, ${sortDir}, ${REGISTRY.length} rows`
  }

  const sortedRegistry = $derived.by(() => {
    const factor = sortDir === 'ascending' ? 1 : -1
    return [...REGISTRY].sort((a, b) => {
      if (sortKey === 'ucs') return factor * (a.ucs - b.ucs)
      return factor * collator.compare(String(a[sortKey] ?? ''), String(b[sortKey] ?? ''))
    })
  })

  let idcDb = $state('BabelStone')
  let regionSrc = $state(/** @type {'babel' | 'yibai'} */ ('babel'))
  let metric = $state(/** @type {'exact' | 'top_op' | 'leaf_jaccard'} */ ('leaf_jaccard'))
  let depthDb = $state('BabelStone')
  let exQuery = $state('')
  let exCat = $state('')
  let exMode = $state(/** @type {'core5' | 'all10'} */ ('core5'))

  const BLOCK_DBS = ['CHISE-UCS', 'BabelStone', 'cjkvi-ids', 'hfhchan/ids', 'yibai-lv1', 'cjk-decomp', 'MakeMeAHanzi', 'KanjiVG']
  const blockEntries = Object.entries(survey.coverage_blocks)
  const blockTotals = Object.fromEntries(
    BLOCK_DBS.map(db => [db, blockEntries.reduce((s, [, r]) => s + (/** @type {Record<string, number>} */ (r)[db] || 0), 0)])
  )

  /** @typedef {{ id: string, members: number[], height: number, left?: UpgmaNode, right?: UpgmaNode }} UpgmaNode */
  /** Compute SVG coordinates for the UPGMA dendrogram from survey.upgma_tree. */
  const dendro = (() => {
    /** @type {{ label: string, y: number }[]} */
    const leaves = []
    /** @type {{ d: string, x: number, y: number, h: number, color: string }[]} */
    const branches = []
    const x0 = 132, xSpan = 340, maxH = 0.25, y0 = 26, yStep = 28
    /** @param {UpgmaNode} node @returns {{ x: number, y: number }} */
    function layout(node) {
      if (!node.left || !node.right) {
        const y = y0 + leaves.length * yStep
        leaves.push({ label: node.id, y })
        return { x: x0, y }
      }
      const l = layout(node.left)
      const r = layout(node.right)
      const x = x0 + (node.height / maxH) * xSpan
      const y = (l.y + r.y) / 2
      const color = node.height < 0.08 ? 'var(--c-teal)' : node.height < 0.13 ? 'var(--ui-color-accent)' : node.height < 0.17 ? 'var(--c-indigo)' : 'var(--c-ochre)'
      branches.push({ d: `M${l.x.toFixed(1)},${l.y.toFixed(1)} H${x.toFixed(1)} V${r.y.toFixed(1)} H${r.x.toFixed(1)}`, x, y, h: node.height, color })
      return { x, y }
    }
    layout(/** @type {UpgmaNode} */ (survey.upgma_tree))
    return { leaves, branches, height: y0 + leaves.length * yStep + 26, x0, xSpan, maxH }
  })()

  const nonUcsEntries = Object.entries(survey.chise_nonucs)
  const nonUcsMax = Math.max(...nonUcsEntries.map(([, v]) => v), 1)

  const customEntries = [
    ['ids-input X-components', survey.ids_input_custom.x_components],
    ['ids-input glyph-ids', survey.ids_input_custom.glyph_ids],
    ['han-compose Ext-J', 4267],
    ['han-compose drawn overrides', survey.han_compose_drawn.length],
  ]
  const customMax = Math.max(...customEntries.map(([, v]) => Number(v)), 1)

  const entityEntries = Object.entries(survey.chise_entity_ns).map(([k, v]) => /** @type {[string, number]} */ ([`&${k}-…;`, v]))
  const entityMax = Math.max(...entityEntries.map(([, v]) => v), 1)

  const regionEntries = $derived.by(() => {
    const src = regionSrc === 'babel' ? survey.babel_regions : survey.yibai_lv1_regions
    return Object.entries(src).filter(([k]) => !['[', ']', '0', '2', '3'].includes(k)).slice(0, 12)
  })
  const regionMax = $derived(Math.max(...regionEntries.map(([, v]) => v), 1))

  const idcCountsForDb = $derived(/** @type {Record<string, number>} */ (/** @type {Record<string, Record<string, number>>} */ (survey.idc_counts)[idcDb] ?? {}))
  const activeMatrix = $derived(survey.matrices[metric])

  const depthEntries = $derived.by(() => {
    const d = /** @type {Record<string, number>} */ (/** @type {Record<string, Record<string, number>>} */ (survey.depth_dist)[depthDb] ?? {})
    return ['0', '1', '2', '3', '4', '5', '6+'].map(k => /** @type {[string, number]} */ ([`Depth ${k}${k === '0' ? ' (atomic)' : ''}`, d[k] || 0]))
  })
  const depthMax = $derived(Math.max(...depthEntries.map(([, v]) => v), 1))

  const multiEntries = survey.db_names.map(db => {
    const md = /** @type {Record<string, number>} */ (/** @type {Record<string, Record<string, number>>} */ (survey.multi_dist)[db] ?? {})
    const total = /** @type {Record<string, number>} */ (survey.totals)[db] || survey.shared_count
    const multi = (md['2'] || 0) + (md['3'] || 0) + (md['4+'] || 0)
    return { db, multi, pctNum: (100 * multi / total), pct: (100 * multi / total).toFixed(1) }
  })

  const disagreeEntries = Object.entries(survey.disagree_chise_babel).filter(([k]) => k !== 'Exact match')
  const disagreeTotal = disagreeEntries.reduce((s, [, v]) => s + v, 0)
  const disagreeMax = Math.max(...disagreeEntries.map(([, v]) => v), 1)

  const categories = [...new Set(survey.examples.map(e => e.category))]
  const filteredExamples = $derived.by(() => {
    const q = exQuery.trim().toLowerCase()
    return survey.examples.filter(e => {
      if (exCat && e.category !== exCat) return false
      if (!q) return true
      return (e.char + ' ' + e.cp + ' ' + e.category + ' ' + e.chise.join(' ') + ' ' + e.babelstone.join(' ') + ' ' + e.yibai_lv1.join(' ')).toLowerCase().includes(q)
    })
  })

  /** @param {string[] | undefined} arr */
  const cleanSeqs = arr => (arr ?? []).filter(s => !s.startsWith('*'))
</script>

<svelte:head>
  <title>IDS databases — IDS Workshop</title>
</svelte:head>

<div class="page">
  <PageHeader page="ids-databases" title="IDS databases" {t} links={[{ href: './open-data.html#ids-databases', label: t('app.openData') }, { href: './sources.html', label: t('sources.title') }, { href: './unencoded.html', label: t('appendix.title') }]} />

  <div class="layout">
    <nav class="toc" aria-label="Survey sections">
      <p class="toc-heading">Contents</p>
      <ol>
        <li><a href="#taxonomy">1. Variant Taxonomy</a></li>
        <li><a href="#registry">2. Full DB Status Matrix</a></li>
        <li><a href="#coverage">3. Unicode &amp; Non-UCS Coverage</a></li>
        <li><a href="#operators">4. Operators &amp; Unencoded Forms</a></li>
        <li><a href="#clustering">5. Clustering &amp; Agreement</a></li>
        <li><a href="#yibai-levels">6. yi-bai/ids Levels (lv0–lv2)</a></li>
        <li><a href="#disagreements">7. Disagreement Explorer</a></li>
        <li><a href="#profiles">8. Deep-Dive Profiles</a></li>
        <li><a href="#literature">9. Literature &amp; Standards</a></li>
      </ol>
    </nav>

    <main>
      <header class="hero">
        <p class="kicker">Appendix · CJK Structural Lexicography</p>
        <h1>Ideographic Description Sequence (IDS) Databases: Variants, Status, and Empirical Clustering</h1>
        <p class="lead">
          A quantitative and bibliographic survey of major IDS and Han structural-decomposition corpora—spanning CHISE, Unicode/IRG, BabelStone, <code>cjkvi-ids</code>, <code>yi-bai/ids</code> (zi.tools), <code>hfhchan/ids</code>, Academia Sinica CDP, <code>cjk-decomp</code>, vector-stroke corpora, and custom composition/input layers.
        </p>
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-val">10 / 14</div><div class="kpi-lbl">Empirically aligned / total surveyed corpora</div></div>
          <div class="kpi"><div class="kpi-val">{survey.shared_count.toLocaleString()}</div><div class="kpi-lbl">Core shared UCS ideographs across full-range DBs</div></div>
          <div class="kpi"><div class="kpi-val">90.1–99.9%</div><div class="kpi-lbl">Top-level IDC agreement across IDS &amp; vector DBs</div></div>
          <div class="kpi"><div class="kpi-val">72.2–98.3%</div><div class="kpi-lbl">Pairwise leaf-component Jaccard across 10 corpora</div></div>
        </div>
      </header>

      <section class="chapter" id="taxonomy">
        <h2>1. Taxonomy of IDS &amp; Structural Decomposition Variants</h2>
        <p class="intro">
          Ideographic Description Sequences (ISO/IEC 10646 &amp; Unicode §18.2) define a prefix-notation grammar, leaving component granularity, regional glyph choice, and unencoded-part naming unspecified. Implementations split into four structural families.
        </p>
        <div class="tax-grid">
          <article class="tax-card flat">
            <h3>IRG / Unicode Flat IDS</h3>
            <p>Flat TSV files aligned to Unicode CJK Unified Ideograph blocks, carrying regional source tags (G/H/T/J/K/P/V) and compact unencoded placeholders.</p>
            <div class="pills"><span>BabelStone IDS.TXT</span><span>cjkvi-ids</span><span>hfhchan/ids</span><span>Unihan kIDS (prop.)</span></div>
          </article>
          <article class="tax-card ontology">
            <h3>Ontological &amp; Entity-Graph IDS</h3>
            <p>Character-identity frameworks anchored in historical dictionaries and non-UCS standards, using named entity references to preserve glyph provenance.</p>
            <div class="pills"><span>CHISE-IDS</span><span>Academia Sinica CDP</span><span>ids-input X-IDs</span></div>
          </article>
          <article class="tax-card multilevel">
            <h3>Multi-Level &amp; Extended-Syntax IDS</h3>
            <p>Parallel corpora parameterized by normalization strictness (stroke-level vs. UCV-merged) and extended operators for sub-stroke geometry.</p>
            <div class="pills"><span>yi-bai/ids (lv0/lv1/lv2)</span><span>zi.tools</span><span>han-compose drawn</span></div>
          </article>
          <article class="tax-card nonidc">
            <h3>Non-IDC Structural &amp; Vector Corpora</h3>
            <p>Hierarchical breakdowns using BNF tags, SVG component trees, or parametric stroke languages rather than Unicode U+2FF0–2FFF prefix strings.</p>
            <div class="pills"><span>cjk-decomp</span><span>MakeMeAHanzi</span><span>KanjiVG</span><span>GlyphWiki / KAGE</span><span>Wenlin CDL</span></div>
          </article>
        </div>
      </section>

      <section class="chapter" id="registry">
        <h2>2. Status &amp; Specification Matrix</h2>
        <p class="intro">Click any column header to sort. Exact digits are measured from local snapshots; external-only corpora report published upstream totals.</p>
        <div role="status" class="ui-visually-hidden">{sortStatus}</div>
        <div tabindex="0" role="region" aria-labelledby="reg-cap" class="table-wrap">
          <table>
            <caption id="reg-cap">Surveyed IDS and Han structural decomposition databases</caption>
            <thead>
              <tr>
                {#each /** @type {const} */ ([['name', 'Database', false], ['family', 'Family', false], ['status', 'Status', false], ['ucs', 'UCS Entries', true], ['range', 'Unicode Range', false], ['unencoded', 'Unencoded Policy', false], ['license', 'License', false]]) as [key, label, isNum] (key)}
                  <th scope="col" class:num={isNum} aria-sort={sortKey === key ? sortDir : undefined}>
                    <button type="button" aria-description="Sortable" onclick={() => toggleSort(key)}>
                      {label} <span class="sort-icon" aria-hidden="true"></span>
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each sortedRegistry as r (r.name)}
                <tr>
                  <th scope="row">{r.name}</th>
                  <td>{r.family}</td>
                  <td><span class="badge {r.statusCls}">{r.status}</span></td>
                  <td class="num">{r.ucsLabel ?? r.ucs.toLocaleString()}</td>
                  <td>{r.range}</td>
                  <td><code>{r.unencoded}</code></td>
                  <td>{r.license}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <section class="chapter" id="coverage">
        <h2>3. Unicode Block &amp; Non-UCS Coverage</h2>
        <p class="intro">
          All three primary UCS databases cover 100% of Basic, Ext-A, Ext-B, and Ext-F–I. Divergence appears at Ext-J (Unicode 17.0) and in Compatibility/Non-UCS corpora, where CHISE maintains 147,088 historical dictionary entries.
        </p>
        <div class="panel">
          <h3 class="no-mt">UCS Coverage by Block (8 Distinct Corpora)</h3>
          <div tabindex="0" role="region" aria-labelledby="blk-cap" class="table-wrap compact">
            <table>
              <caption id="blk-cap">Measured code-point counts per Unicode block (rebuilt via <code>bun run build:ids-databases</code>)</caption>
              <thead>
                <tr>
                  <th scope="col">Block</th>
                  {#each BLOCK_DBS as db (db)}<th scope="col" class="num">{db}</th>{/each}
                </tr>
              </thead>
              <tbody>
                {#each blockEntries as [b, row] (b)}
                  <tr>
                    <th scope="row">{b}</th>
                    {#each BLOCK_DBS as db (db)}
                      <td class="num">{(/** @type {Record<string, number>} */ (row)[db] || 0).toLocaleString()}</td>
                    {/each}
                  </tr>
                {/each}
                <tr>
                  <th scope="row">Total</th>
                  {#each BLOCK_DBS as db (db)}
                    <td class="num"><strong>{(blockTotals[db] || 0).toLocaleString()}</strong></td>
                  {/each}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="grid-2">
          <div class="panel">
            <h3 class="no-mt">CHISE Non-UCS Historical Corpora (147,088 entries)</h3>
            <p class="subnote">Entries across 33 non-UCS files in <code>chise-ids</code>, mapping character identifiers from pre-Unicode and philological dictionaries.</p>
            <div class="bars">
              {#each nonUcsEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label" title={label}>{label}</span>
                  <div class="bar-track"><div class="bar-fill indigo" style:width={`${Math.max(1.2, (val / nonUcsMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{val.toLocaleString()}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3 class="no-mt">Local Custom Layers</h3>
            <p class="subnote">Extensions maintained in <code>ids-input</code> and <code>han-compose</code> beyond upstream tables.</p>
            <div class="bars">
              {#each customEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label" title={String(label)}>{label}</span>
                  <div class="bar-track"><div class="bar-fill teal" style:width={`${Math.max(1.2, (Number(val) / customMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{Number(val).toLocaleString()}</span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </section>

      <section class="chapter" id="operators">
        <h2>4. IDC Operators, Unicode 15.1 Adoption &amp; Unencoded Components</h2>
        <p class="intro">
          Unicode 3.0 introduced 12 IDCs (<code>U+2FF0–U+2FFB</code>). Unicode 15.1 (2023) added five operators—surround from right (<span class="ids-inline">⿼</span>), surround from lower right (<span class="ids-inline">⿽</span>), horizontal reflection (<span class="ids-inline">⿾</span>), rotation (<span class="ids-inline">⿿</span>), and subtraction (<span class="ids-inline">㇯</span>)—to support the proposed Unihan <code>kIDS</code> property.
        </p>

        <div class="controls">
          <div class="seg" role="group" aria-label="Database for operator counts">
            {#each survey.db_names as db (db)}
              <button type="button" aria-pressed={idcDb === db} onclick={() => { idcDb = db }}>{db}</button>
            {/each}
          </div>
        </div>

        <div class="idc-grid">
          {#each IDC_META as m (m.ch)}
            <div class="idc-card" class:v151={m.v151}>
              <div class="idc-top"><span class="idc-glyph" lang="ja">{m.ch}</span><span class="idc-cp">{m.cp}</span></div>
              <div class="idc-name">{m.name}</div>
              <div class="idc-count">{(idcCountsForDb[m.ch] || 0).toLocaleString()} chars</div>
            </div>
          {/each}
        </div>

        <div class="grid-2">
          <div class="panel">
            <h3>CHISE Entity Namespaces (4,043 UCS chars)</h3>
            <p class="subnote">Frequency of <code>&amp;NS-id;</code> references across CHISE-UCS files, led by Academia Sinica CDP and GlyphWiki/GT identifiers.</p>
            <div class="bars">
              {#each entityEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label">{label}</span>
                  <div class="bar-track"><div class="bar-fill indigo" style:width={`${Math.max(1.2, (val / entityMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{val.toLocaleString()}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3>Regional Source Tag Distributions</h3>
            <p class="subnote">BabelStone tags sequences by IRG column (<code>G,T,P,K,H,J,V,S,U,M,X</code>); <code>yi-bai/ids</code> tags primary/variant forms (<code>.</code> = default, <code>J,T,H,Q,P,V,K</code>).</p>
            <div class="controls compact">
              <div class="seg" role="group" aria-label="Regional tag source">
                <button type="button" aria-pressed={regionSrc === 'babel'} onclick={() => { regionSrc = 'babel' }}>BabelStone</button>
                <button type="button" aria-pressed={regionSrc === 'yibai'} onclick={() => { regionSrc = 'yibai' }}>yi-bai lv1</button>
              </div>
            </div>
            <div class="bars">
              {#each regionEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label">{label}</span>
                  <div class="bar-track"><div class="bar-fill" class:teal={regionSrc === 'yibai'} style:width={`${Math.max(1.2, (val / regionMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{val.toLocaleString()}</span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </section>

      <section class="chapter" id="clustering">
        <h2>5. Empirical Clustering &amp; Pairwise Agreement (10 Corpora)</h2>
        <p class="intro">Measured over each pair's shared UCS overlap (hover any cell to inspect exact overlap size <code>n</code>). Switch metrics to separate surface notation differences from structural tree agreement.</p>

        <div class="panel">
          <div class="controls between">
            <h3 class="no-mt">10×10 Pairwise Similarity Matrix</h3>
            <div class="seg" role="group" aria-label="Similarity metric">
              <button type="button" aria-pressed={metric === 'leaf_jaccard'} onclick={() => { metric = 'leaf_jaccard' }}>Leaf Jaccard</button>
              <button type="button" aria-pressed={metric === 'top_op'} onclick={() => { metric = 'top_op' }}>Top-Level IDC</button>
              <button type="button" aria-pressed={metric === 'exact'} onclick={() => { metric = 'exact' }}>Any-IDS Exact</button>
            </div>
          </div>
          <div tabindex="0" role="region" aria-label="Pairwise similarity heatmap" class="table-wrap compact" style="border:0">
            <table class="heatmap">
              <thead>
                <tr><th></th>{#each survey.db_names as n (n)}<th scope="col" title={n}>{n}</th>{/each}</tr>
              </thead>
              <tbody>
                {#each activeMatrix as row, i (survey.db_names[i])}
                  <tr>
                    <th scope="row">{survey.db_names[i]}</th>
                    {#each row as v, j (j)}
                      <td
                        class:high={v > 65}
                        title={`${survey.db_names[i]} × ${survey.db_names[j]}: ${v.toFixed(1)}% (n = ${survey.matrices.overlap[i][j].toLocaleString()})`}
                        style:background={`color-mix(in oklab, var(--c-teal) ${Math.round(Math.max(0.07, Math.min(0.85, (v / 100) * 0.78)) * 100)}%, var(--ui-color-surface-sunken))`}
                      >{v.toFixed(1)}%</td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="subnote mt-sm">{METRIC_DESC[metric]}</p>
        </div>

        <div class="panel">
          <h3 class="no-mt">UPGMA Cluster Dendrogram (10 Corpora, Leaf-Jaccard Distance)</h3>
          <p class="subnote">Average-linkage clustering on <code>1 − Leaf Jaccard</code> groups the three <code>yi-bai</code> levels first (0.018–0.050), then joins <code>cjkvi-ids</code> (0.103) and <code>BabelStone</code> (0.114); <code>CHISE-UCS</code> and <code>hfhchan/ids</code> form a sister clade (0.128), followed by <code>MakeMeAHanzi</code> (0.157), <code>KanjiVG</code> (0.223), and <code>cjk-decomp</code> as the structural outgroup (0.242).</p>
          <div class="svg-wrap">
            <svg viewBox={`0 0 540 ${dendro.height}`} width="540" height={dendro.height} role="img" aria-label="UPGMA hierarchical clustering dendrogram of ten IDS databases">
              <g stroke="currentColor" stroke-opacity="0.18" stroke-width="1">
                {#each [0, 0.05, 0.10, 0.15, 0.20, 0.25] as tick (tick)}
                  {@const tx = dendro.x0 + (tick / dendro.maxH) * dendro.xSpan}
                  <line x1={tx} y1="12" x2={tx} y2={dendro.height - 28} />
                {/each}
              </g>
              <g font-size="10.5" fill="currentColor" opacity="0.65" text-anchor="middle" font-family="ui-monospace, monospace">
                {#each [0, 0.05, 0.10, 0.15, 0.20, 0.25] as tick (tick)}
                  {@const tx = dendro.x0 + (tick / dendro.maxH) * dendro.xSpan}
                  <text x={tx} y={dendro.height - 14}>{tick.toFixed(2)}</text>
                {/each}
                <text x={dendro.x0 + dendro.xSpan / 2} y={dendro.height - 1}>Leaf-Jaccard Distance (1 − J)</text>
              </g>
              <g font-size="12" fill="currentColor" font-weight="600" text-anchor="end">
                {#each dendro.leaves as lf (lf.label)}
                  <text x={dendro.x0 - 10} y={lf.y + 4}>{lf.label}</text>
                {/each}
              </g>
              <g fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                {#each dendro.branches as br, bi (bi)}
                  <path d={br.d} stroke={br.color} />
                {/each}
              </g>
              <g font-size="10" font-family="ui-monospace, monospace" fill="currentColor">
                {#each dendro.branches as br, bi (bi)}
                  <text x={br.x + 5} y={br.y - 3}>{br.h.toFixed(3)}</text>
                {/each}
              </g>
            </svg>
          </div>
        </div>

        <div class="grid-2">
          <div class="panel">
            <h3 class="no-mt">Primary Tree Depth Distribution</h3>
            <div class="controls compact">
              <div class="seg" role="group" aria-label="Database for depth distribution">
                {#each survey.db_names as db (db)}
                  <button type="button" aria-pressed={depthDb === db} onclick={() => { depthDb = db }}>{db}</button>
                {/each}
              </div>
            </div>
            <div class="bars">
              {#each depthEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label">{label}</span>
                  <div class="bar-track"><div class="bar-fill ochre" style:width={`${Math.max(1.2, (val / depthMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{val.toLocaleString()}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3 class="no-mt">Polymorphism: Sequences per Character</h3>
            <p class="subnote">Share of each corpus carrying 2 or more alternative or regional decompositions.</p>
            <div class="bars">
              {#each multiEntries as m (m.db)}
                <div class="bar-row">
                  <span class="bar-label">{m.db}</span>
                  <div class="bar-track"><div class="bar-fill teal" style:width={`${Math.max(m.pctNum > 0 ? 1.2 : 0, (m.pctNum / 45) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{m.pct}%</span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </section>

      <section class="chapter" id="yibai-levels">
        <h2>6. <code>yi-bai/ids</code> Normalization Levels (<code>lv0</code>, <code>lv1</code>, <code>lv2</code>)</h2>
        <p class="intro">
          <code>yi-bai/ids</code> distributes three parallel files covering the same 102,033 characters at increasing levels of unification. Alignment across all entries shows they are parallel hand-maintained annotations rather than deterministic rewrites of one base—rule-based projection caps at <strong>94.2%</strong> (<code>lv0 → lv1</code>) and <strong>98.6%</strong> (<code>lv1 → lv2</code>).
        </p>

        <div tabindex="0" role="region" aria-labelledby="lv-cap" class="table-wrap">
          <table>
            <caption id="lv-cap">Comparison of yi-bai/ids normalization levels</caption>
            <thead>
              <tr><th scope="col">File</th><th scope="col">Policy</th><th scope="col" class="num">Multi-IDS</th><th scope="col">Agreement vs lv1</th><th scope="col">Primary Use</th></tr>
            </thead>
            <tbody>
              {#each YIBAI_LEVELS as lv (lv.file)}
                <tr>
                  <th scope="row"><code>{lv.file}</code></th>
                  <td>{lv.policy}</td>
                  <td class="num">{lv.multi}</td>
                  <td>{lv.vsLv1}</td>
                  <td>{lv.use}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div tabindex="0" role="region" aria-labelledby="lv-ex-cap" class="table-wrap">
          <table>
            <caption id="lv-ex-cap">Concrete character examples across lv0, lv1, and lv2</caption>
            <thead>
              <tr><th scope="col">Char</th><th scope="col">lv0 (stroke-strict)</th><th scope="col">lv1 (stroke-merged)</th><th scope="col">lv2 (UCV-merged)</th><th scope="col">What changed</th></tr>
            </thead>
            <tbody>
              {#each YIBAI_EXAMPLES as ex (ex.ch)}
                <tr>
                  <th scope="row"><span class="char-cell" lang="ja">{ex.ch}</span></th>
                  <td><span class="ids-seq" lang="ja">{ex.lv0}</span></td>
                  <td><span class="ids-seq" lang="ja">{ex.lv1}</span></td>
                  <td><span class="ids-seq" lang="ja">{ex.lv2}</span></td>
                  <td>{ex.diff}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <section class="chapter" id="disagreements">
        <h2>7. Disagreement Anatomy &amp; Side-by-Side Explorer</h2>
        <p class="intro">
          Between CHISE-UCS and BabelStone, 78,590 characters (80.5%) share at least one identical IDS string. The remaining {disagreeTotal.toLocaleString()} disagreements break down into six structural causes.
        </p>

        <div class="panel">
          <h3 class="no-mt">CHISE-UCS vs. BabelStone Disagreement Breakdown ({disagreeTotal.toLocaleString()} non-exact chars)</h3>
          <div class="bars">
            {#each disagreeEntries as [label, val] (label)}
              <div class="bar-row wide-lbl">
                <span class="bar-label" title={label}>{label}</span>
                <div class="bar-track"><div class="bar-fill" style:width={`${Math.max(1.2, (val / disagreeMax) * 100).toFixed(1)}%`}></div></div>
                <span class="bar-val">{val.toLocaleString()} ({(100 * val / disagreeTotal).toFixed(1)}%)</span>
              </div>
            {/each}
          </div>
        </div>

        <div class="controls">
          <input type="search" class="filter-input" bind:value={exQuery} placeholder="Filter by character, U+code, or IDS…" aria-label="Filter example characters" />
          <select class="filter-select" bind:value={exCat} aria-label="Filter by divergence category">
            <option value="">All divergence categories</option>
            {#each categories as c (c)}<option value={c}>{c}</option>{/each}
          </select>
          <div class="seg" role="group" aria-label="Explorer columns">
            <button type="button" aria-pressed={exMode === 'core5'} onclick={() => { exMode = 'core5' }}>Core 5</button>
            <button type="button" aria-pressed={exMode === 'all10'} onclick={() => { exMode = 'all10' }}>All 10 corpora</button>
          </div>
        </div>

        <div tabindex="0" role="region" aria-labelledby="ex-cap" class="table-wrap">
          <table>
            <caption id="ex-cap">Side-by-side decomposition comparison ({filteredExamples.length} shown)</caption>
            <thead>
              <tr>
                <th scope="col">Char</th>
                <th scope="col">Divergence</th>
                <th scope="col">CHISE-UCS</th>
                <th scope="col">BabelStone</th>
                {#if exMode === 'all10'}
                  <th scope="col">cjkvi-ids</th>
                  <th scope="col">hfhchan/ids</th>
                {/if}
                <th scope="col">yi-bai lv0</th>
                <th scope="col">yi-bai lv1</th>
                <th scope="col">yi-bai lv2</th>
                {#if exMode === 'all10'}
                  <th scope="col">cjk-decomp</th>
                  <th scope="col">MakeMeAHanzi</th>
                  <th scope="col">KanjiVG</th>
                {/if}
              </tr>
            </thead>
            <tbody>
              {#each filteredExamples as e (e.cp)}
                {@const cols = exMode === 'all10'
                  ? [e.chise, e.babelstone, e.cjkvi, e.hfhchan, e.yibai_lv0, e.yibai_lv1, e.yibai_lv2, e.cjk_decomp, e.makemeahanzi, e.kanjivg]
                  : [e.chise, e.babelstone, e.yibai_lv0, e.yibai_lv1, e.yibai_lv2]}
                <tr>
                  <th scope="row"><span class="char-cell" lang="ja">{e.char}</span><span class="cp-sub">{e.cp} · {e.block}</span></th>
                  <td>{e.category}</td>
                  {#each cols as list, idx (idx)}
                    {@const seqs = cleanSeqs(list)}
                    <td>
                      {#if seqs.length === 0}—{:else}
                        {#each seqs.slice(0, 3) as s, si (si)}<span class="ids-seq" lang="ja">{s}</span>{' '}{/each}
                        {#if seqs.length > 3}<span class="cp-sub">+{seqs.length - 3} more</span>{/if}
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div class="panel">
          <h3 class="no-mt">Geometry-Faithful Overrides in <code>han-compose</code> (<code>han-ids-drawn.tsv</code>)</h3>
          <p class="subnote">Cases where real typefaces lay out strokes differently from the standard IDS component reuse.</p>
          <div tabindex="0" role="region" aria-labelledby="drawn-cap" class="table-wrap compact">
            <table class="narrow">
              <caption id="drawn-cap">Hand-edited drawn-geometry overrides</caption>
              <thead><tr><th scope="col">Char</th><th scope="col">Drawn IDS</th><th scope="col">Replaced Source IDS</th><th scope="col">Geometric Rationale</th></tr></thead>
              <tbody>
                {#each survey.han_compose_drawn as d (d.char)}
                  <tr>
                    <th scope="row"><span class="char-cell" lang="ja">{d.char}</span></th>
                    <td><span class="ids-seq" lang="ja">{d.drawn}</span></td>
                    <td><span class="ids-seq" lang="ja">{d.source}</span></td>
                    <td>{d.note}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="chapter" id="profiles">
        <h2>8. Database Profiles &amp; Known Caveats</h2>
        <div class="accordion">
          <details open>
            <summary>CHISE-IDS (Tomohiko Morioka, Kyoto Univ. / NIJL) <span class="acc-meta">GPL-2.0 · 102,893 UCS + 147k non-UCS</span></summary>
            <div class="acc-body">
              <p>CHISE models characters as ontology objects with feature attributes rather than code points alone. Its IDS tables are the historical ancestor of <code>cjkvi-ids</code> and much of the IRG's early structural tooling.</p>
              <p><strong>Key caveat:</strong> Entity references (<code>&amp;CDP-…;</code>, <code>&amp;GT-…;</code>, <code>&amp;AJ1-…;</code>) preserve historical glyph fidelity but require an entity resolver for pure-Unicode pipelines. Its GPL-2.0 license also triggered copyright objections (L2/21-161) during Unihan <code>kIDS</code> evaluation.</p>
            </div>
          </details>
          <details>
            <summary>BabelStone IDS.TXT (Andrew West) <span class="acc-meta">Public Domain · 97,680 UCS (U16.0)</span></summary>
            <div class="acc-body">
              <p>A single flat UTF-8 file tracking CJK Unified Ideographs with IRG regional source tags (<code>GHTJKPV…</code>) and 120 numbered unencoded component slots (<code>&#123;1&#125;</code>–<code>&#123;120&#125;</code>). Actively adopts Unicode 15.1 IDCs (<span class="ids-inline">⿼⿽⿾⿿㇯</span>).</p>
              <p><strong>Key caveat:</strong> Serves as the reference candidate for Unihan <code>kIDS</code>, though snapshots trail Unicode 17.0 Ext-J until the next upstream release.</p>
            </div>
          </details>
          <details>
            <summary>yi-bai/ids &amp; zi.tools (Yi Bai / 白易) <span class="acc-meta">MIT · 102,033 UCS (Basic–Ext-J)</span></summary>
            <div class="acc-body">
              <p>Maintains three parallel normalization levels (<code>lv0</code>, <code>lv1</code>, <code>lv2</code>) and Bai extended syntax (<code>#(...)</code>, <code>&#123;...&#125;</code>) for sub-stroke geometry. See <a href="./baishi.html">Bai-style IDS</a> for the formal grammar.</p>
            </div>
          </details>
          <details>
            <summary>cjkvi/cjkvi-ids &amp; hfhchan/ids <span class="acc-meta">Mixed GPL / MIT · Community Flat Tables</span></summary>
            <div class="acc-body">
              <p><code>cjkvi-ids</code> (Taichi Kawabata et al.) adapts CHISE into IRG-style flat tables with regional brackets and CDP entities. <code>hfhchan/ids</code> (Henry Chan, MIT) leaves independent productive components undecomposed, making it useful as an atomicity oracle.</p>
            </div>
          </details>
          <details>
            <summary>Unicode kIDS &amp; IRG Working Sets <span class="acc-meta">Proposed UAX #38 Property</span></summary>
            <div class="acc-body">
              <p>Proposed in L2/21-118R (IRG N2492) by Ken Lunde and John H. Jenkins. Five prerequisite IDCs shipped in Unicode 15.1 (L2/22-191), while licensing lineage concerns (L2/21-161) delayed Unihan integration; as of Unicode 17.0, <code>kIDS</code> has not shipped as a populated UCD field.</p>
            </div>
          </details>
          <details>
            <summary>Non-IDC Corpora: CDP, cjk-decomp, MakeMeAHanzi, KanjiVG, GlyphWiki, CDL <span class="acc-meta">Graph / BNF / Vector / Stroke</span></summary>
            <div class="acc-body">
              <p><strong>Academia Sinica CDP</strong> pioneered component-based missing-character resolution across paleographic and modern texts. <strong><code>amake/cjk-decomp</code></strong> (~75k) uses BNF layout codes and ~10k numbered intermediates. <strong>MakeMeAHanzi</strong> (~9.5k) pairs stroke polygons with single-line IDS; <strong>KanjiVG</strong> (~6.7k) encodes stroke order and component hierarchy in SVG <code>&lt;g&gt;</code> tags; <strong>GlyphWiki</strong> uses parametric KAGE strokes; <strong>Wenlin CDL</strong> defines an XML stroke-placement language.</p>
            </div>
          </details>
        </div>
      </section>

      <section class="chapter" id="literature">
        <h2>9. Literature Review &amp; Cited Standards</h2>

        <h3>A. Unicode / ISO Standards &amp; UTC/IRG Proposals</h3>
        <ul class="bib">
          <li><strong>The Unicode Consortium.</strong> <em>The Unicode Standard §18.2: Ideographic Description Characters</em> &amp; <em>UAX #38: Unicode Han Database (Unihan)</em>. <a href="https://www.unicode.org/reports/tr38/" target="_blank" rel="noreferrer">unicode.org/reports/tr38</a></li>
          <li><strong>Lunde, K., &amp; Jenkins, J. H. (2021).</strong> <em>Preliminary proposal to add a new provisional kIDS property (Unihan)</em>. UTC L2/21-118R (IRG N2492). <a href="https://www.unicode.org/L2/L2021/21118r-kids-proposal.pdf" target="_blank" rel="noreferrer">L2/21-118R</a></li>
          <li><strong>Suzuki, T. (2021).</strong> <em>Concerns on the copyright of the IDS data referred by L2/21-118R</em>. UTC L2/21-161.</li>
          <li><strong>West, A. (2022)</strong> L2/22-136; <strong>Lunde, K., Jenkins, J. H., &amp; West, A. (2022)</strong> <em>Proposal to encode five new Ideographic Description Characters</em> (L2/22-191 / IRG N2572); <strong>SAT Committee (2022)</strong> L2/22-227.</li>
        </ul>

        <h3>B. Character Ontologies, Missing-Character Resolution &amp; Digital Philology</h3>
        <ul class="bib">
          <li><strong>Hsieh, C.-C. (謝清俊), Juang, D.-M. (莊德明), et al. (1995–2005).</strong> <em>漢字構形資料庫的建置與應用</em> (2005); Juang et al. (2005), "Resolving the Unencoded Character Problem for Chinese Digital Libraries," <em>ACM/IEEE JCDL 2005</em>.</li>
          <li><strong>Bishop, T., &amp; Cook, R. (2003).</strong> <em>A Specification of CDL (CJKV Character Description Language)</em>. Wenlin Institute / UTC L2/03-387.</li>
          <li><strong>Kamichi, K. (上地宏一). (2007).</strong> <em>漢字グリフ管理Wikiシステム（GlyphWiki）の構築</em>. IPSJ Symposium.</li>
          <li><strong>Morioka, T. (守岡知彦). (2008).</strong> "CHISE: Character Processing based on Character Ontology." <em>LKR 2008</em>, LNAI 4938, Springer.</li>
        </ul>

        <h3>C. Zero-Shot Character Recognition, Alignment &amp; Direct Image-to-IDS</h3>
        <ul class="bib">
          <li><strong>Zhang, J., Du, J., &amp; Dai, L. (2020).</strong> "Radical analysis network for learning hierarchies of Chinese characters." <em>Pattern Recognition</em>, 103, 107305 (ICME 2018 / arXiv:1711.01889).</li>
          <li><strong>Cao, Z., Lu, J., Cui, S., &amp; Zhang, C. (2020).</strong> "Zero-Shot Handwritten Chinese Character Recognition with Hierarchical Decomposition Embedding." <em>Pattern Recognition</em>, 107, 107488.</li>
          <li><strong>Yu, H., Wang, X., Li, B., &amp; Xue, X. (2023).</strong> "Chinese Text Recognition with A Pre-Trained CLIP-Like Model Through Image-IDS Aligning." <em>IEEE/CVF ICCV 2023</em>, pp. 11909–11918 (CCR-CLIP).</li>
          <li><strong>Direct Image-to-IDS (2025–2026):</strong> Lin, Wang, &amp; Hung (<em>IVCNZ 2025</em>, semi-automated IDS annotation); DTRNet (<em>ACM MM 2026</em>, handwritten text recognition with legal-IDS fake-character detection); IDSpect (<em>arXiv:2609.37569</em>, IDS-alignment rendering reward).</li>
        </ul>
      </section>
    </main>
  </div>
</div>

<style>
  .page {
    --c-teal: #1e6b6b;
    --c-indigo: #3b4d8f;
    --c-ochre: #9a6b16;
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }
  :global([data-theme="dark"]) .page {
    --c-teal: #5bc0be;
    --c-indigo: #8ca0e8;
    --c-ochre: #e0b254;
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .page {
      --c-teal: #5bc0be;
      --c-indigo: #8ca0e8;
      --c-ochre: #e0b254;
    }
  }

  .layout {
    width: 100%;
    max-width: 1360px;
    margin: 0 auto;
    padding: 24px max(18px, env(safe-area-inset-right)) 64px max(18px, env(safe-area-inset-left));
    display: grid;
    grid-template-columns: 210px minmax(0, 1fr);
    gap: 28px;
    align-items: start;
  }

  .toc {
    position: sticky;
    top: 64px;
    font-size: 13px;
    border-right: 1px solid var(--ui-color-border);
    padding-right: 14px;
  }
  .toc-heading {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ui-color-ink-muted);
  }
  .toc ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .toc a { display: block; padding: 4px 8px; border-radius: var(--ui-radius-sm); color: var(--ui-color-ink-muted); text-decoration: none; }
  .toc a:hover { background: var(--ui-color-surface-hover); color: var(--ui-color-ink); }

  @media (max-width: 960px) {
    .layout { grid-template-columns: minmax(0, 1fr); gap: 18px; }
    .toc { position: static; border-right: 0; border-bottom: 1px solid var(--ui-color-border); padding: 0 0 12px; }
    .toc ol { display: flex; flex-wrap: wrap; gap: 4px; }
  }

  .hero { padding-bottom: 22px; border-bottom: 1px solid var(--ui-color-border); margin-bottom: 28px; }
  .kicker { margin: 0 0 6px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ui-color-accent); }
  .hero h1 { margin: 0 0 10px; font-size: clamp(24px, 3vw, 34px); line-height: 1.2; color: var(--ui-color-ink); }
  .lead { margin: 0 0 18px; max-width: 76ch; font-size: 15px; line-height: 1.6; color: var(--ui-color-ink-muted); }

  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
  .kpi { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-lg); padding: 12px 14px; }
  .kpi-val { font-size: 22px; font-weight: 700; color: var(--ui-color-ink); line-height: 1.2; }
  .kpi-lbl { font-size: 12px; color: var(--ui-color-ink-muted); margin-top: 3px; }

  .chapter { margin-bottom: 40px; scroll-margin-top: 68px; }
  .chapter h2 { margin: 0 0 8px; font-size: 20px; padding-bottom: 6px; border-bottom: 2px solid var(--ui-color-border); color: var(--ui-color-ink); }
  .chapter h3 { margin: 18px 0 8px; font-size: 15px; color: var(--ui-color-ink); }
  .no-mt { margin-top: 0 !important; }
  .mt { margin-top: 18px; }
  .mt-sm { margin-top: 8px; }
  .intro { margin: 0 0 14px; max-width: 78ch; font-size: 14px; line-height: 1.6; color: var(--ui-color-ink-muted); }
  .subnote { margin: 0 0 10px; font-size: 12.5px; line-height: 1.55; color: var(--ui-color-ink-muted); }

  code { font-family: var(--ui-font-mono); font-size: 0.88em; }
  .ids-inline { font-family: var(--ids-font), var(--ui-font-mono); }
  .ids-seq {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 4px;
    border: 1px solid var(--ui-color-border);
    background: var(--ui-color-surface-sunken);
    font-family: var(--ids-font), var(--ui-font-mono);
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .tax-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
  .tax-card { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-top: 3px solid var(--ui-color-accent); border-radius: var(--ui-radius-lg); padding: 12px 14px; }
  .tax-card.ontology { border-top-color: var(--c-indigo); }
  .tax-card.multilevel { border-top-color: var(--c-teal); }
  .tax-card.nonidc { border-top-color: var(--c-ochre); }
  .tax-card h3 { margin: 0 0 6px; font-size: 14.5px; }
  .tax-card p { margin: 0 0 8px; font-size: 13px; line-height: 1.5; color: var(--ui-color-ink-muted); }
  .pills { display: flex; flex-wrap: wrap; gap: 4px; }
  .pills span { font-size: 11.5px; padding: 2px 7px; border-radius: 999px; background: var(--ui-color-surface-sunken); border: 1px solid var(--ui-color-border); }

  .panel { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-lg); padding: 14px 16px; margin-bottom: 14px; }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }

  .table-wrap { overflow-x: auto; max-inline-size: 100%; border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-lg); background: var(--ui-color-surface); margin-bottom: 14px; }
  .table-wrap.compact { margin-bottom: 0; }
  table { width: 100%; min-inline-size: 640px; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 1.45; }
  table.narrow { min-inline-size: 460px; }
  caption { text-align: left; padding: 9px 12px; font-weight: 600; font-size: 13px; background: var(--ui-color-surface-sunken); border-bottom: 1px solid var(--ui-color-border); }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--ui-color-surface-sunken); border-bottom: 1px solid var(--ui-color-border); text-align: left; font-weight: 600; padding: 8px 10px; white-space: nowrap; }
  thead th.num, tbody td.num { text-align: right; font-variant-numeric: tabular-nums; }
  thead th:has(> button) { padding: 0; }
  thead th > button { appearance: none; background: transparent; color: inherit; border: 0; font: inherit; font-weight: 600; width: 100%; min-block-size: 34px; padding: 8px 10px; display: inline-flex; align-items: center; justify-content: space-between; gap: 6px; cursor: pointer; }
  thead th.num > button { justify-content: flex-end; }
  thead th > button:hover { background: var(--ui-color-surface-hover); }
  .sort-icon { font-size: 10px; opacity: 0.45; }
  th[aria-sort] .sort-icon { opacity: 1; color: var(--ui-color-accent); }
  th[aria-sort="ascending"] .sort-icon::after { content: '▲'; }
  th[aria-sort="descending"] .sort-icon::after { content: '▼'; }
  th:not([aria-sort]) .sort-icon::after { content: '⇅'; }
  tbody th { position: sticky; left: 0; z-index: 1; background: var(--ui-color-surface); text-align: left; font-weight: 600; padding: 8px 10px; border-bottom: 1px solid var(--ui-color-border); white-space: nowrap; }
  tbody td { padding: 8px 10px; border-bottom: 1px solid var(--ui-color-border); vertical-align: top; }
  tbody tr:last-child th, tbody tr:last-child td { border-bottom: 0; }
  tbody tr:hover th, tbody tr:hover td { background: var(--ui-color-surface-hover); }

  .badge { display: inline-block; font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
  .badge.active { background: color-mix(in oklab, var(--c-teal) 18%, transparent); color: var(--c-teal); }
  .badge.maintained { background: color-mix(in oklab, var(--c-indigo) 18%, transparent); color: var(--c-indigo); }
  .badge.proposed { background: color-mix(in oklab, var(--c-ochre) 20%, transparent); color: var(--c-ochre); }
  .badge.frozen { background: var(--ui-color-surface-sunken); color: var(--ui-color-ink-muted); }

  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
  .controls.compact { margin-bottom: 8px; }
  .controls.between { justify-content: space-between; }
  .seg { display: inline-flex; flex-wrap: wrap; background: var(--ui-color-surface-sunken); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-md); padding: 2px; gap: 2px; }
  .seg button { appearance: none; border: 0; background: transparent; color: var(--ui-color-ink-muted); font: inherit; font-size: 12px; padding: 5px 9px; border-radius: var(--ui-radius-sm); cursor: pointer; }
  .seg button[aria-pressed="true"] { background: var(--ui-color-surface); color: var(--ui-color-ink); font-weight: 600; box-shadow: var(--ui-shadow-1); }
  .filter-input, .filter-select { font: inherit; font-size: 13px; padding: 6px 10px; border: 1px solid var(--ui-color-control-border); border-radius: var(--ui-radius-md); background: var(--ui-color-surface); color: var(--ui-color-ink); }

  .bars { display: grid; gap: 6px; }
  .bar-row { display: grid; grid-template-columns: 150px minmax(0, 1fr) 74px; align-items: center; gap: 10px; font-size: 12.5px; }
  .bar-row.wide-lbl { grid-template-columns: 220px minmax(0, 1fr) 115px; }
  .bar-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
  .bar-track { height: 16px; background: var(--ui-color-surface-sunken); border-radius: 4px; overflow: hidden; }
  .bar-fill { height: 100%; background: var(--ui-color-accent); border-radius: 4px; }
  .bar-fill.teal { background: var(--c-teal); }
  .bar-fill.indigo { background: var(--c-indigo); }
  .bar-fill.ochre { background: var(--c-ochre); }
  .bar-val { text-align: right; font-variant-numeric: tabular-nums; color: var(--ui-color-ink-muted); font-size: 12px; }

  .idc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(145px, 1fr)); gap: 8px; margin-bottom: 16px; }
  .idc-card { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-md); padding: 9px 10px; display: grid; gap: 3px; }
  .idc-card.v151 { border-color: color-mix(in oklab, var(--ui-color-accent) 45%, var(--ui-color-border)); background: color-mix(in oklab, var(--ui-color-accent-soft) 50%, var(--ui-color-surface)); }
  .idc-top { display: flex; align-items: baseline; justify-content: space-between; }
  .idc-glyph { font-family: var(--ids-font), var(--ui-font-mono); font-size: 22px; line-height: 1.1; }
  .idc-cp { font-family: var(--ui-font-mono); font-size: 11px; color: var(--ui-color-ink-muted); }
  .idc-name { font-size: 11.5px; color: var(--ui-color-ink-muted); }
  .idc-count { font-size: 12.5px; font-weight: 700; font-variant-numeric: tabular-nums; }

  .heatmap { width: 100%; min-inline-size: 640px; border-collapse: separate; border-spacing: 3px; table-layout: fixed; }
  .heatmap th { background: transparent; border: 0; font-size: 11px; padding: 5px 2px; text-align: center; position: static; overflow: hidden; text-overflow: ellipsis; }
  .heatmap tbody th { text-align: right; padding-right: 6px; width: 96px; }
  .heatmap td { border: 0; border-radius: 5px; text-align: center; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 11.5px; padding: 7px 2px; }
  .heatmap td.high { color: #ffffff; }
  :global([data-theme="dark"]) .heatmap td.high { color: #0e1216; }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .heatmap td.high { color: #0e1216; }
  }

  .svg-wrap { overflow-x: auto; }
  .svg-wrap svg { display: block; max-width: 100%; height: auto; }

  .char-cell { font-family: var(--ids-font); font-size: 20px; line-height: 1.1; }
  .cp-sub { display: block; font-family: var(--ui-font-mono); font-size: 10.5px; color: var(--ui-color-ink-muted); }

  .accordion { display: grid; gap: 8px; }
  .accordion details { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-lg); overflow: hidden; }
  .accordion summary { list-style: none; display: flex; align-items: center; gap: 8px; padding: 11px 14px; font-weight: 600; font-size: 13.5px; cursor: pointer; }
  .accordion summary::-webkit-details-marker { display: none; }
  .accordion summary::before { content: '▸'; color: var(--ui-color-accent); display: inline-block; transition: rotate 0.2s ease; }
  .accordion details[open] > summary::before { rotate: 90deg; }
  .acc-meta { margin-left: auto; font-size: 11.5px; font-weight: 500; color: var(--ui-color-ink-muted); }
  .acc-body { padding: 0 14px 12px 30px; font-size: 13.5px; line-height: 1.6; color: var(--ui-color-ink-muted); }
  .acc-body p { margin: 0 0 8px; }
  .acc-body p:last-child { margin-bottom: 0; }
  .acc-body a, .bib a { color: var(--ui-color-accent); }

  .bib { list-style: none; margin: 0 0 16px; padding: 0; display: grid; gap: 8px; }
  .bib li { background: var(--ui-color-surface); border: 1px solid var(--ui-color-border); border-radius: var(--ui-radius-md); padding: 10px 12px; font-size: 13px; line-height: 1.55; color: var(--ui-color-ink-muted); }
  .bib strong { color: var(--ui-color-ink); }
</style>
