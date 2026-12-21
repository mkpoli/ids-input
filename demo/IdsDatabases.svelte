<script>
  // Appendix surveying IDS and Han structural decomposition databases: taxonomy, status,
  // block-level coverage, Unicode 15.1 operator adoption, pairwise clustering across 97,679
  // shared UCS ideographs, yi-bai lv0/lv1/lv2 levels, disagreement explorer, and literature.
  import PageHeader from './ui/PageHeader.svelte'
  import { translator } from '../src/svelte/index.js'
  import { LOCALES, appMessages } from './lib/locales.js'
  import { load, save } from './lib/storage.js'
  import { inline } from './lib/rich-text.js'
  import { groupColorVar, groupRowSequences } from './lib/ids-diff-groups.js'
  import survey from './lib/ids-databases.json'

  const params = new URLSearchParams(location.search)
  const wanted = String(params.get('lang') ?? load('locale', null) ?? navigator.language ?? '')
  const traditional = /^zh-(?:Hant|TW|HK|MO)\b/i
  let locale = $state(LOCALES.find(([code]) => code === wanted)?.[0]
    ?? (traditional.test(wanted) ? 'zh-Hant' : undefined)
    ?? LOCALES.find(([code]) => wanted.startsWith(code.split('-')[0]))?.[0] ?? 'en')
  $effect(() => save('locale', locale))
  $effect(() => { document.documentElement.lang = locale })
  const messages = $derived(LOCALES.find(([code]) => code === locale)?.[2])
  const t = $derived(translator({ ...appMessages('en'), ...messages, ...appMessages(locale) }, locale))
  const fmt = $derived(new Intl.NumberFormat(locale))
  const collator = $derived(new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }))

  /** Render escaped inline Markdown with IDC glyphs wrapped in `--ids-font`. @param {string} text */
  const rich = text => inline(text).replace(/[\u2FF0-\u2FFF\u303E\u31EF]+/g, '<span class="ids-inline">$&</span>')

  /** @typedef {{ name: string, family: string, status: string, statusCls: string, ucs: number, ucsLabel?: string, range: string, unencoded: string, license: string }} RegistryRow */
  const REGISTRY = $derived(/** @type {RegistryRow[]} */ ([
    { name: 'CHISE-UCS', family: t('idsDb.family.ontology'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 102893, range: 'Basic–Ext-J + Compat', unencoded: '&CDP-;, &GT-;, &AJ1-; (4,043)', license: 'GPL-2.0' },
    { name: 'CHISE Non-UCS', family: t('idsDb.family.ontology'), status: t('idsDb.status.maintained'), statusCls: 'maintained', ucs: 0, ucsLabel: t('idsDb.reg.nonUcsCount'), range: 'Daikanwa, HZK, CNS, CBETA, SW', unencoded: 'Native entity IDs', license: 'GPL-2.0' },
    { name: 'BabelStone IDS.TXT', family: t('idsDb.family.flat'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 97680, ucsLabel: t('idsDb.reg.babelCount'), range: 'Basic–Ext-I + 12 Compat', unencoded: '{1}–{120} (2,352 chars)', license: t('idsDb.reg.license.publicDomain') },
    { name: 'yi-bai/ids (lv0/1/2)', family: t('idsDb.family.multilevel'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 102033, range: 'Basic–Ext-J + Rad/Stroke', unencoded: 'Bai #(...) / {...} (569 in lv1)', license: 'MIT' },
    { name: 'cjkvi/cjkvi-ids', family: t('idsDb.family.flat'), status: t('idsDb.status.maintained'), statusCls: 'maintained', ucs: 88908, range: 'Basic–Ext-F + Compat', unencoded: '&CDP-xxxx; entities', license: t('idsDb.reg.license.mixedGpl') },
    { name: 'hfhchan/ids', family: t('idsDb.family.flat'), status: t('idsDb.status.maintained'), statusCls: 'maintained', ucs: 47904, range: 'Basic–Ext-I (curated)', unencoded: 'Unicode-only / atomic', license: 'MIT' },
    { name: 'Unicode Unihan kIDS', family: t('idsDb.family.flat'), status: t('idsDb.status.proposed'), statusCls: 'proposed', ucs: 0, ucsLabel: t('idsDb.reg.unpopulated'), range: t('idsDb.reg.range.planned'), unencoded: 'Encoded IDCs + components', license: t('idsDb.reg.license.unicode') },
    { name: 'han-compose', family: t('idsDb.family.multilevel'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 101947, range: 'BabelStone + yi-bai Ext-J', unencoded: '{n} + 7 drawn overrides', license: 'MIT' },
    { name: 'ids-input', family: t('idsDb.family.ontology'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 102893, ucsLabel: t('idsDb.reg.mergedCount'), range: 'CHISE + Babel + yi-bai', unencoded: '2,058 X-IDs + 634 glyph-ids', license: t('idsDb.reg.license.mitGpl') },
    { name: 'Academia Sinica CDP', family: t('idsDb.family.ontology'), status: t('idsDb.status.maintained'), statusCls: 'maintained', ucs: 70000, ucsLabel: t('idsDb.reg.cdpCount'), range: t('idsDb.reg.range.oracle'), unencoded: 'CDP PUA inventory', license: t('idsDb.reg.license.academic') },
    { name: 'amake/cjk-decomp', family: t('idsDb.family.nonidc'), status: t('idsDb.status.frozen'), statusCls: 'frozen', ucs: 74571, range: 'Basic–Ext-D + Compat', unencoded: '~10k 5-digit IDs', license: t('idsDb.reg.license.mitCustom') },
    { name: 'MakeMeAHanzi', family: t('idsDb.family.nonidc'), status: t('idsDb.status.frozen'), statusCls: 'frozen', ucs: 9574, range: t('idsDb.reg.range.commonZh'), unencoded: '？ placeholder', license: 'Arphic / LGPL' },
    { name: 'KanjiVG', family: t('idsDb.family.nonidc'), status: t('idsDb.status.maintained'), statusCls: 'maintained', ucs: 6446, ucsLabel: t('idsDb.reg.kanjivgCount'), range: t('idsDb.reg.range.jis'), unencoded: 'SVG <g> element tags', license: 'CC BY-SA 3.0' },
    { name: 'GlyphWiki / Wenlin CDL', family: t('idsDb.family.nonidc'), status: t('idsDb.status.active'), statusCls: 'active', ucs: 100000, ucsLabel: t('idsDb.reg.glyphwikiCount'), range: t('idsDb.reg.range.ucsHist'), unencoded: 'KAGE / XML CDL strokes', license: t('idsDb.reg.license.openProp') },
  ]))

  const REGISTRY_COLS = $derived(/** @type {const} */ ([
    ['name', t('idsDb.col.database'), false],
    ['family', t('idsDb.col.family'), false],
    ['status', t('idsDb.col.status'), false],
    ['ucs', t('idsDb.col.ucs'), true],
    ['range', t('idsDb.col.range'), false],
    ['unencoded', t('idsDb.col.unencoded'), false],
    ['license', t('idsDb.col.license'), false],
  ]))

  const IDC_META = $derived([
    { ch: '⿰', cp: 'U+2FF0', name: t('ids.op.leftRight'), v151: false, tag151: false },
    { ch: '⿱', cp: 'U+2FF1', name: t('ids.op.aboveBelow'), v151: false, tag151: false },
    { ch: '⿲', cp: 'U+2FF2', name: t('ids.op.leftMiddleRight'), v151: false, tag151: false },
    { ch: '⿳', cp: 'U+2FF3', name: t('ids.op.aboveMiddleBelow'), v151: false, tag151: false },
    { ch: '⿴', cp: 'U+2FF4', name: t('ids.op.surround'), v151: false, tag151: false },
    { ch: '⿵', cp: 'U+2FF5', name: t('ids.op.fromAbove'), v151: false, tag151: false },
    { ch: '⿶', cp: 'U+2FF6', name: t('ids.op.fromBelow'), v151: false, tag151: false },
    { ch: '⿷', cp: 'U+2FF7', name: t('ids.op.fromLeft'), v151: false, tag151: false },
    { ch: '⿸', cp: 'U+2FF8', name: t('ids.op.fromUpperLeft'), v151: false, tag151: false },
    { ch: '⿹', cp: 'U+2FF9', name: t('ids.op.fromUpperRight'), v151: false, tag151: false },
    { ch: '⿺', cp: 'U+2FFA', name: t('ids.op.fromLowerLeft'), v151: false, tag151: false },
    { ch: '⿻', cp: 'U+2FFB', name: t('ids.op.overlaid'), v151: false, tag151: false },
    { ch: '⿼', cp: 'U+2FFC', name: t('ids.op.fromRight'), v151: true, tag151: true },
    { ch: '⿽', cp: 'U+2FFD', name: t('ids.op.fromLowerRight'), v151: true, tag151: true },
    { ch: '⿾', cp: 'U+2FFE', name: t('ids.op.mirrored'), v151: true, tag151: true },
    { ch: '⿿', cp: 'U+2FFF', name: t('ids.op.rotated'), v151: true, tag151: true },
    { ch: '㇯', cp: 'U+31EF', name: t('ids.op.subtracted'), v151: true, tag151: true },
    { ch: '〾', cp: 'U+303E', name: t('ids.op.variant'), v151: true, tag151: false },
  ])

  const YIBAI_LEVELS = $derived([
    { file: 'ids_lv0.txt', policy: t('idsDb.s6.lv0.policy'), multi: '42.4%', vsLv1: t('idsDb.s6.lv0.vsLv1'), use: t('idsDb.s6.lv0.use') },
    { file: 'ids_lv1.txt', policy: t('idsDb.s6.lv1.policy'), multi: '12.9%', vsLv1: '100%', use: t('idsDb.s6.lv1.use') },
    { file: 'ids_lv2.txt', policy: t('idsDb.s6.lv2.policy'), multi: '12.6%', vsLv1: t('idsDb.s6.lv2.vsLv1'), use: t('idsDb.s6.lv2.use') },
  ])

  const YIBAI_EXAMPLES = $derived([
    { ch: '七', lv0: '⿻乚.一.(.); ⿻乚w一.(T); ⿻乚t一.(t)', lv1: '⿻乚一(.,T)', lv2: '⿻乚一(.,T)', diff: t('idsDb.s6.ex.qi') },
    { ch: '丘', lv0: '⿱⿸𠂆s丅一.(.); ⿱⿸𠂆s丅一t(t)', lv1: '⿱斤一', lv2: '⿱斤一', diff: t('idsDb.s6.ex.qiu') },
    { ch: '亮', lv0: '⿳亠.口.冗.(.); ⿳亠.口.⿱冖儿.(H); ⿳亠J口.⿱冖儿.(J)', lv1: '⿳亠口冗(.); ⿳亠口⿱冖儿(H,J)', lv2: '⿳亠口冗(.,H,J)', diff: t('idsDb.s6.ex.liang') },
    { ch: '且', lv0: '⿴𠀃.二.(.); ⿴𠀃t二.(t)', lv1: '⿱⺝一 (alt: ⿴𠀃二)', lv2: '⿱⺝一 (alt: ⿴𠀃二)', diff: t('idsDb.s6.ex.qie') },
  ])

  const METRIC_DESC = $derived(/** @type {Record<'exact' | 'top_op' | 'leaf_jaccard', string>} */ ({
    exact: t('idsDb.s5.metricDesc.exact'),
    top_op: t('idsDb.s5.metricDesc.topOp'),
    leaf_jaccard: t('idsDb.s5.metricDesc.leafJaccard'),
  }))

  const NONUCS_LABELS = $derived(/** @type {Record<string, string>} */ ({
    'Daikanwa (Morohashi)': t('idsDb.nonucs.daikanwa'),
    'HZK (Hanyu Da Zidian)': t('idsDb.nonucs.hzk'),
    'Shuowen Jiguge': t('idsDb.nonucs.shuowen'),
    'CDP (Academia Sinica)': t('idsDb.nonucs.cdp'),
  }))

  const DISAGREE_LABELS = $derived(/** @type {Record<string, string>} */ ({
    'Same top-level IDC, different leaves/depth': t('idsDb.disagree.sameTop'),
    'Unencoded / entity notation': t('idsDb.disagree.unencoded'),
    'Atomic vs decomposed': t('idsDb.disagree.atomic'),
    'Ternary vs nested binary': t('idsDb.disagree.ternary'),
    'Unicode 15.1 IDC adoption': t('idsDb.disagree.v151'),
    'Different top-level IDC': t('idsDb.disagree.diffTop'),
  }))

  const CATEGORY_LABELS = $derived(/** @type {Record<string, string>} */ ({
    'Atomic vs stroke': t('idsDb.cat.atomicStroke'),
    'Stroke-level vs regional': t('idsDb.cat.strokeRegional'),
    'Stroke-level vs component': t('idsDb.cat.strokeComponent'),
    'Productive component atomicity': t('idsDb.cat.productiveAtomic'),
    'Multi-decomposition / associativity': t('idsDb.cat.multiAssoc'),
    'Regional variant (G vs J)': t('idsDb.cat.regionalGJ'),
    'Regional split & depth': t('idsDb.cat.regionalDepth'),
    'Drawn geometry vs IDS': t('idsDb.cat.drawnVsIds'),
    'Complex overlap / drawn override': t('idsDb.cat.complexOverlap'),
    'Component variant (𡗗 vs 一夫)': t('idsDb.cat.compVariant'),
    'Unencoded component / entity': t('idsDb.cat.unencodedEntity'),
    'Overlay / stroke crossing': t('idsDb.cat.overlayCrossing'),
    'Complex nested symmetry': t('idsDb.cat.nestedSymmetry'),
    'High-depth ideograph': t('idsDb.cat.highDepth'),
    'Unencoded / entity-heavy': t('idsDb.cat.entityHeavy'),
    'Complex regional / radical': t('idsDb.cat.complexRegional'),
    'Unicode 15.1 surround': t('idsDb.cat.v151Surround'),
    'Unicode 15.1 reflection ⿾': t('idsDb.cat.v151Reflect'),
    'Unicode 15.1 rotation ⿿': t('idsDb.cat.v151Rotate'),
    'Unicode 15.1 subtraction ㇯': t('idsDb.cat.v151Subtract'),
    'Subtraction vs enclosure': t('idsDb.cat.subtractEnclosure'),
    'Drawn geometry override': t('idsDb.cat.drawnOverride'),
    'Stroke-by-stroke vs atomic': t('idsDb.cat.strokeByStroke'),
  }))

  const DRAWN_NOTES = $derived(/** @type {Record<string, string>} */ ({
    '㞙': t('idsDb.drawn.u3799'),
    '㐧': t('idsDb.drawn.singleShape'),
    '実': t('idsDb.drawn.u5b9f'),
    '承': t('idsDb.drawn.u627f'),
    '丐': t('idsDb.drawn.singleShape'),
    '窓': t('idsDb.drawn.u7a93'),
    '腐': t('idsDb.drawn.u8150'),
  }))

  /** @param {string} category */
  const categoryLabel = category => CATEGORY_LABELS[category] ?? category

  /** @type {keyof RegistryRow} */
  let sortKey = $state('ucs')
  /** @type {'ascending' | 'descending'} */
  let sortDir = $state('descending')
  let sortStatus = $state('')

  /** @param {keyof RegistryRow} key @param {string} label */
  function toggleSort(key, label) {
    if (sortKey === key) sortDir = sortDir === 'ascending' ? 'descending' : 'ascending'
    else { sortKey = key; sortDir = key === 'ucs' ? 'descending' : 'ascending' }
    sortStatus = t('idsDb.s2.sorted', {
      column: label,
      direction: sortDir === 'ascending' ? t('idsDb.s2.asc') : t('idsDb.s2.desc'),
      count: REGISTRY.length,
    })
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

  const customEntries = $derived(/** @type {[string, number][]} */ ([
    [t('idsDb.s3.custom.x'), survey.ids_input_custom.x_components],
    [t('idsDb.s3.custom.glyph'), survey.ids_input_custom.glyph_ids],
    [t('idsDb.s3.custom.extJ'), 4267],
    [t('idsDb.s3.custom.drawn'), survey.han_compose_drawn.length],
  ]))
  const customMax = $derived(Math.max(...customEntries.map(([, v]) => Number(v)), 1))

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
    return ['0', '1', '2', '3', '4', '5', '6+'].map(k => /** @type {[string, number]} */ ([k === '0' ? t('idsDb.s5.depthAtomic') : t('idsDb.s5.depthLevel', { level: k }), d[k] || 0]))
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
      return (e.char + ' ' + e.cp + ' ' + e.category + ' ' + categoryLabel(e.category) + ' ' + e.chise.join(' ') + ' ' + e.babelstone.join(' ') + ' ' + e.yibai_lv1.join(' ')).toLowerCase().includes(q)
    })
  })

  /** @param {string[] | undefined} arr */
  const cleanSeqs = arr => (arr ?? []).filter(s => !s.startsWith('*'))
</script>

<svelte:head>
  <title>{t('app.idsDatabases')} — {t('app.title')}</title>
</svelte:head>

<div class="page">
  <PageHeader page="ids-databases" title={t('app.idsDatabases')} {t} bind:locale links={[{ href: './open-data.html#ids-databases', label: t('app.openData') }, { href: `./sources.html?lang=${locale}`, label: t('sources.title') }, { href: `./unencoded.html?lang=${locale}`, label: t('appendix.title') }]} />

  <div class="layout">
    <nav class="toc" aria-label={t('idsDb.toc.label')}>
      <p class="toc-heading">{t('idsDb.toc.heading')}</p>
      <ol>
        <li><a href="#taxonomy">{t('idsDb.toc.taxonomy')}</a></li>
        <li><a href="#registry">{t('idsDb.toc.registry')}</a></li>
        <li><a href="#coverage">{t('idsDb.toc.coverage')}</a></li>
        <li><a href="#operators">{t('idsDb.toc.operators')}</a></li>
        <li><a href="#clustering">{t('idsDb.toc.clustering')}</a></li>
        <li><a href="#yibai-levels">{t('idsDb.toc.yibai')}</a></li>
        <li><a href="#disagreements">{t('idsDb.toc.disagreements')}</a></li>
        <li><a href="#profiles">{t('idsDb.toc.profiles')}</a></li>
        <li><a href="#literature">{t('idsDb.toc.literature')}</a></li>
      </ol>
    </nav>

    <main>
      <header class="hero">
        <p class="kicker">{t('idsDb.hero.kicker')}</p>
        <h1>{t('idsDb.hero.title')}</h1>
        <p class="lead">{@html rich(t('idsDb.hero.lead'))}</p>
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-val">10 / 14</div><div class="kpi-lbl">{t('idsDb.kpi.corpora')}</div></div>
          <div class="kpi"><div class="kpi-val">{fmt.format(survey.shared_count)}</div><div class="kpi-lbl">{t('idsDb.kpi.shared')}</div></div>
          <div class="kpi"><div class="kpi-val">90.1–99.9%</div><div class="kpi-lbl">{t('idsDb.kpi.topOp')}</div></div>
          <div class="kpi"><div class="kpi-val">72.2–98.3%</div><div class="kpi-lbl">{t('idsDb.kpi.jaccard')}</div></div>
        </div>
      </header>

      <section class="chapter" id="taxonomy">
        <h2>{t('idsDb.s1.heading')}</h2>
        <p class="intro">{t('idsDb.s1.intro')}</p>
        <div class="tax-grid">
          <article class="tax-card flat">
            <h3>{t('idsDb.s1.flat.title')}</h3>
            <p>{t('idsDb.s1.flat.desc')}</p>
            <div class="pills"><span>BabelStone IDS.TXT</span><span>cjkvi-ids</span><span>hfhchan/ids</span><span>Unihan kIDS (prop.)</span></div>
          </article>
          <article class="tax-card ontology">
            <h3>{t('idsDb.s1.ontology.title')}</h3>
            <p>{t('idsDb.s1.ontology.desc')}</p>
            <div class="pills"><span>CHISE-IDS</span><span>Academia Sinica CDP</span><span>ids-input X-IDs</span></div>
          </article>
          <article class="tax-card multilevel">
            <h3>{t('idsDb.s1.multilevel.title')}</h3>
            <p>{t('idsDb.s1.multilevel.desc')}</p>
            <div class="pills"><span>yi-bai/ids (lv0/lv1/lv2)</span><span>zi.tools</span><span>han-compose drawn</span></div>
          </article>
          <article class="tax-card nonidc">
            <h3>{t('idsDb.s1.nonidc.title')}</h3>
            <p>{t('idsDb.s1.nonidc.desc')}</p>
            <div class="pills"><span>cjk-decomp</span><span>MakeMeAHanzi</span><span>KanjiVG</span><span>GlyphWiki / KAGE</span><span>Wenlin CDL</span></div>
          </article>
        </div>
      </section>

      <section class="chapter" id="registry">
        <h2>{t('idsDb.s2.heading')}</h2>
        <p class="intro">{t('idsDb.s2.intro')}</p>
        <div role="status" class="ui-visually-hidden">{sortStatus}</div>
        <div tabindex="0" role="region" aria-labelledby="reg-cap" class="table-wrap">
          <table>
            <caption id="reg-cap">{t('idsDb.s2.caption')}</caption>
            <thead>
              <tr>
                {#each REGISTRY_COLS as [key, label, isNum] (key)}
                  <th scope="col" class:num={isNum} aria-sort={sortKey === key ? sortDir : undefined}>
                    <button type="button" aria-description={t('idsDb.s2.sortable')} onclick={() => toggleSort(key, label)}>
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
                  <td class="num">{r.ucsLabel ?? fmt.format(r.ucs)}</td>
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
        <h2>{t('idsDb.s3.heading')}</h2>
        <p class="intro">{t('idsDb.s3.intro')}</p>
        <div class="panel">
          <h3 class="no-mt">{t('idsDb.s3.blocksTitle')}</h3>
          <div tabindex="0" role="region" aria-labelledby="blk-cap" class="table-wrap compact">
            <table>
              <caption id="blk-cap">{@html rich(t('idsDb.s3.blocksCaption'))}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('idsDb.s3.colBlock')}</th>
                  {#each BLOCK_DBS as db (db)}<th scope="col" class="num">{db}</th>{/each}
                </tr>
              </thead>
              <tbody>
                {#each blockEntries as [b, row] (b)}
                  <tr>
                    <th scope="row">{b}</th>
                    {#each BLOCK_DBS as db (db)}
                      <td class="num">{fmt.format(/** @type {Record<string, number>} */ (row)[db] || 0)}</td>
                    {/each}
                  </tr>
                {/each}
                <tr>
                  <th scope="row">{t('idsDb.s3.total')}</th>
                  {#each BLOCK_DBS as db (db)}
                    <td class="num"><strong>{fmt.format(blockTotals[db] || 0)}</strong></td>
                  {/each}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="grid-2">
          <div class="panel">
            <h3 class="no-mt">{t('idsDb.s3.nonUcsTitle')}</h3>
            <p class="subnote">{@html rich(t('idsDb.s3.nonUcsNote'))}</p>
            <div class="bars">
              {#each nonUcsEntries as [label, val] (label)}
                {@const shown = NONUCS_LABELS[label] ?? label}
                <div class="bar-row">
                  <span class="bar-label" title={shown}>{shown}</span>
                  <div class="bar-track"><div class="bar-fill indigo" style:width={`${Math.max(1.2, (val / nonUcsMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{fmt.format(val)}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3 class="no-mt">{t('idsDb.s3.customTitle')}</h3>
            <p class="subnote">{@html rich(t('idsDb.s3.customNote'))}</p>
            <div class="bars">
              {#each customEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label" title={String(label)}>{label}</span>
                  <div class="bar-track"><div class="bar-fill teal" style:width={`${Math.max(1.2, (Number(val) / customMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{fmt.format(Number(val))}</span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </section>

      <section class="chapter" id="operators">
        <h2>{t('idsDb.s4.heading')}</h2>
        <p class="intro">{@html rich(t('idsDb.s4.intro'))}</p>

        <div class="controls">
          <div class="seg" role="group" aria-label={t('idsDb.s4.dbAria')}>
            {#each survey.db_names as db (db)}
              <button type="button" aria-pressed={idcDb === db} onclick={() => { idcDb = db }}>{db}</button>
            {/each}
          </div>
        </div>

        <div class="idc-grid">
          {#each IDC_META as m (m.ch)}
            <div class="idc-card" class:v151={m.v151}>
              <div class="idc-top"><span class="idc-glyph" lang="ja">{m.ch}</span><span class="idc-cp">{m.cp}</span></div>
              <div class="idc-name">{m.name}{m.tag151 ? ' (15.1)' : ''}</div>
              <div class="idc-count">{t('idsDb.s4.chars', { count: idcCountsForDb[m.ch] || 0 })}</div>
            </div>
          {/each}
        </div>

        <div class="grid-2">
          <div class="panel">
            <h3>{t('idsDb.s4.entityTitle')}</h3>
            <p class="subnote">{@html rich(t('idsDb.s4.entityNote'))}</p>
            <div class="bars">
              {#each entityEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label">{label}</span>
                  <div class="bar-track"><div class="bar-fill indigo" style:width={`${Math.max(1.2, (val / entityMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{fmt.format(val)}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3>{t('idsDb.s4.regionTitle')}</h3>
            <p class="subnote">{@html rich(t('idsDb.s4.regionNote'))}</p>
            <div class="controls compact">
              <div class="seg" role="group" aria-label={t('idsDb.s4.regionAria')}>
                <button type="button" aria-pressed={regionSrc === 'babel'} onclick={() => { regionSrc = 'babel' }}>BabelStone</button>
                <button type="button" aria-pressed={regionSrc === 'yibai'} onclick={() => { regionSrc = 'yibai' }}>yi-bai lv1</button>
              </div>
            </div>
            <div class="bars">
              {#each regionEntries as [label, val] (label)}
                <div class="bar-row">
                  <span class="bar-label">{label}</span>
                  <div class="bar-track"><div class="bar-fill" class:teal={regionSrc === 'yibai'} style:width={`${Math.max(1.2, (val / regionMax) * 100).toFixed(1)}%`}></div></div>
                  <span class="bar-val">{fmt.format(val)}</span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </section>

      <section class="chapter" id="clustering">
        <h2>{t('idsDb.s5.heading')}</h2>
        <p class="intro">{@html rich(t('idsDb.s5.intro'))}</p>

        <div class="panel">
          <div class="controls between">
            <h3 class="no-mt">{t('idsDb.s5.matrixTitle')}</h3>
            <div class="seg" role="group" aria-label={t('idsDb.s5.metricAria')}>
              <button type="button" aria-pressed={metric === 'leaf_jaccard'} onclick={() => { metric = 'leaf_jaccard' }}>{t('idsDb.s5.metric.leafJaccard')}</button>
              <button type="button" aria-pressed={metric === 'top_op'} onclick={() => { metric = 'top_op' }}>{t('idsDb.s5.metric.topOp')}</button>
              <button type="button" aria-pressed={metric === 'exact'} onclick={() => { metric = 'exact' }}>{t('idsDb.s5.metric.exact')}</button>
            </div>
          </div>
          <div tabindex="0" role="region" aria-label={t('idsDb.s5.heatmapAria')} class="table-wrap compact" style="border:0">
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
                        title={`${survey.db_names[i]} × ${survey.db_names[j]}: ${v.toFixed(1)}% (n = ${fmt.format(survey.matrices.overlap[i][j])})`}
                        style:background={`color-mix(in oklab, var(--c-teal) ${Math.round(Math.max(0.07, Math.min(0.85, (v / 100) * 0.78)) * 100)}%, var(--ui-color-surface-sunken))`}
                      >{v.toFixed(1)}%</td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="subnote mt-sm">{@html rich(METRIC_DESC[metric])}</p>
        </div>

        <div class="panel">
          <h3 class="no-mt">{t('idsDb.s5.dendroTitle')}</h3>
          <p class="subnote">{@html rich(t('idsDb.s5.dendroNote'))}</p>
          <div class="svg-wrap">
            <svg viewBox={`0 0 540 ${dendro.height}`} width="540" height={dendro.height} role="img" aria-label={t('idsDb.s5.dendroAria')}>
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
                <text x={dendro.x0 + dendro.xSpan / 2} y={dendro.height - 1}>{t('idsDb.s5.dendroAxis')}</text>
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
            <h3 class="no-mt">{t('idsDb.s5.depthTitle')}</h3>
            <div class="controls compact">
              <div class="seg" role="group" aria-label={t('idsDb.s5.depthAria')}>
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
                  <span class="bar-val">{fmt.format(val)}</span>
                </div>
              {/each}
            </div>
          </div>

          <div class="panel">
            <h3 class="no-mt">{t('idsDb.s5.polyTitle')}</h3>
            <p class="subnote">{t('idsDb.s5.polyNote')}</p>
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
        <h2>{@html rich(t('idsDb.s6.heading'))}</h2>
        <p class="intro">{@html rich(t('idsDb.s6.intro'))}</p>

        <div tabindex="0" role="region" aria-labelledby="lv-cap" class="table-wrap">
          <table>
            <caption id="lv-cap">{t('idsDb.s6.lvCaption')}</caption>
            <thead>
              <tr><th scope="col">{t('idsDb.s6.colFile')}</th><th scope="col">{t('idsDb.s6.colPolicy')}</th><th scope="col" class="num">{t('idsDb.s6.colMulti')}</th><th scope="col">{t('idsDb.s6.colVsLv1')}</th><th scope="col">{t('idsDb.s6.colUse')}</th></tr>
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
            <caption id="lv-ex-cap">{t('idsDb.s6.exCaption')}</caption>
            <thead>
              <tr><th scope="col">{t('idsDb.s6.colChar')}</th><th scope="col">{t('idsDb.s6.colLv0')}</th><th scope="col">{t('idsDb.s6.colLv1')}</th><th scope="col">{t('idsDb.s6.colLv2')}</th><th scope="col">{t('idsDb.s6.colChanged')}</th></tr>
            </thead>
            <tbody>
              {#each YIBAI_EXAMPLES as ex (ex.ch)}
                <tr>
                  <th scope="row"><span class="char-cell" lang="ja">{ex.ch}</span></th>
                  <td><span class="ids-seq" lang="ja">{ex.lv0}</span></td>
                  <td><span class="ids-seq" lang="ja">{ex.lv1}</span></td>
                  <td><span class="ids-seq" lang="ja">{ex.lv2}</span></td>
                  <td>{@html rich(ex.diff)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>

      <section class="chapter" id="disagreements">
        <h2>{t('idsDb.s7.heading')}</h2>
        <p class="intro">{t('idsDb.s7.intro', { count: disagreeTotal })}</p>

        <div class="panel">
          <h3 class="no-mt">{t('idsDb.s7.breakdownTitle', { count: disagreeTotal })}</h3>
          <div class="bars">
            {#each disagreeEntries as [label, val] (label)}
              {@const shown = DISAGREE_LABELS[label] ?? label}
              <div class="bar-row wide-lbl">
                <span class="bar-label" title={shown}>{shown}</span>
                <div class="bar-track"><div class="bar-fill" style:width={`${Math.max(1.2, (val / disagreeMax) * 100).toFixed(1)}%`}></div></div>
                <span class="bar-val">{fmt.format(val)} ({(100 * val / disagreeTotal).toFixed(1)}%)</span>
              </div>
            {/each}
          </div>
        </div>

        <div class="controls">
          <input type="search" class="filter-input" bind:value={exQuery} placeholder={t('idsDb.s7.filterPlaceholder')} aria-label={t('idsDb.s7.filterAria')} />
          <select class="filter-select" bind:value={exCat} aria-label={t('idsDb.s7.catAria')}>
            <option value="">{t('idsDb.s7.catAll')}</option>
            {#each categories as c (c)}<option value={c}>{categoryLabel(c)}</option>{/each}
          </select>
          <div class="seg" role="group" aria-label={t('idsDb.s7.colsAria')}>
            <button type="button" aria-pressed={exMode === 'core5'} onclick={() => { exMode = 'core5' }}>{t('idsDb.s7.core5')}</button>
            <button type="button" aria-pressed={exMode === 'all10'} onclick={() => { exMode = 'all10' }}>{t('idsDb.s7.all10')}</button>
          </div>
        </div>

        <div tabindex="0" role="region" aria-labelledby="ex-cap" class="table-wrap">
          <table>
            <caption id="ex-cap">{t('idsDb.s7.exCaption', { count: filteredExamples.length })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('idsDb.s6.colChar')}</th>
                <th scope="col">{t('idsDb.s7.colDivergence')}</th>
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
                {@const rawCols = exMode === 'all10'
                  ? [e.chise, e.babelstone, e.cjkvi, e.hfhchan, e.yibai_lv0, e.yibai_lv1, e.yibai_lv2, e.cjk_decomp, e.makemeahanzi, e.kanjivg]
                  : [e.chise, e.babelstone, e.yibai_lv0, e.yibai_lv1, e.yibai_lv2]}
                {@const cellSeqs = rawCols.map(cleanSeqs)}
                {@const seqGroups = groupRowSequences(cellSeqs.map(seqs => seqs.slice(0, 3)))}
                <tr>
                  <th scope="row"><span class="char-cell" lang="ja">{e.char}</span><span class="cp-sub">{e.cp} · {e.block}</span></th>
                  <td>{@html rich(categoryLabel(e.category))}</td>
                  {#each cellSeqs as seqs, idx (idx)}
                    <td>
                      {#if seqs.length === 0}—{:else}
                        {#each seqs.slice(0, 3) as s, si (si)}
                          {@const grp = seqGroups.get(s) ?? 0}
                          <span class="ids-seq grouped" data-grp={grp} style:--grp-c={groupColorVar(grp)} lang="ja">{s}</span>{' '}
                        {/each}
                        {#if seqs.length > 3}<span class="cp-sub">{t('idsDb.s7.more', { count: seqs.length - 3 })}</span>{/if}
                      {/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div class="panel">
          <h3 class="no-mt">{@html rich(t('idsDb.s7.drawnTitle'))}</h3>
          <p class="subnote">{t('idsDb.s7.drawnNote')}</p>
          <div tabindex="0" role="region" aria-labelledby="drawn-cap" class="table-wrap compact">
            <table class="narrow">
              <caption id="drawn-cap">{t('idsDb.s7.drawnCaption')}</caption>
              <thead><tr><th scope="col">{t('idsDb.s6.colChar')}</th><th scope="col">{t('idsDb.s7.colDrawn')}</th><th scope="col">{t('idsDb.s7.colSource')}</th><th scope="col">{t('idsDb.s7.colRationale')}</th></tr></thead>
              <tbody>
                {#each survey.han_compose_drawn as d (d.char)}
                  <tr>
                    <th scope="row"><span class="char-cell" lang="ja">{d.char}</span></th>
                    <td><span class="ids-seq" lang="ja">{d.drawn}</span></td>
                    <td><span class="ids-seq" lang="ja">{d.source}</span></td>
                    <td>{DRAWN_NOTES[d.char] ?? d.note}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="chapter" id="profiles">
        <h2>{t('idsDb.s8.heading')}</h2>
        <div class="accordion">
          <details open>
            <summary>CHISE-IDS (Tomohiko Morioka, Kyoto Univ. / NIJL) <span class="acc-meta">{t('idsDb.s8.chise.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.chise.p1'))}</p>
              <p><strong>{t('idsDb.s8.caveat')}</strong> {@html rich(t('idsDb.s8.chise.p2'))}</p>
            </div>
          </details>
          <details>
            <summary>BabelStone IDS.TXT (Andrew West) <span class="acc-meta">{t('idsDb.s8.babel.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.babel.p1'))}</p>
              <p><strong>{t('idsDb.s8.caveat')}</strong> {@html rich(t('idsDb.s8.babel.p2'))}</p>
            </div>
          </details>
          <details>
            <summary>yi-bai/ids &amp; zi.tools (Yi Bai / 白易) <span class="acc-meta">{t('idsDb.s8.yibai.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.yibai.p1'))} <a href={`./baishi.html?lang=${locale}`}>{t('idsDb.s8.yibai.link')}</a></p>
            </div>
          </details>
          <details>
            <summary>cjkvi/cjkvi-ids &amp; hfhchan/ids <span class="acc-meta">{t('idsDb.s8.cjkvi.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.cjkvi.p1'))}</p>
            </div>
          </details>
          <details>
            <summary>Unicode kIDS &amp; IRG Working Sets <span class="acc-meta">{t('idsDb.s8.kids.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.kids.p1'))}</p>
            </div>
          </details>
          <details>
            <summary>{t('idsDb.s8.nonidc.title')} <span class="acc-meta">{t('idsDb.s8.nonidc.meta')}</span></summary>
            <div class="acc-body">
              <p>{@html rich(t('idsDb.s8.nonidc.p1'))}</p>
            </div>
          </details>
        </div>
      </section>

      <section class="chapter" id="literature">
        <h2>{t('idsDb.s9.heading')}</h2>

        <h3>{t('idsDb.s9.secA')}</h3>
        <ul class="bib">
          <li><strong>The Unicode Consortium.</strong> <em>The Unicode Standard §18.2: Ideographic Description Characters</em> &amp; <em>UAX #38: Unicode Han Database (Unihan)</em>. <a href="https://www.unicode.org/reports/tr38/" target="_blank" rel="noreferrer">unicode.org/reports/tr38</a></li>
          <li><strong>Lunde, K., &amp; Jenkins, J. H. (2021).</strong> <em>Preliminary proposal to add a new provisional kIDS property (Unihan)</em>. UTC L2/21-118R (IRG N2492). <a href="https://www.unicode.org/L2/L2021/21118r-kids-proposal.pdf" target="_blank" rel="noreferrer">L2/21-118R</a></li>
          <li><strong>Suzuki, T. (2021).</strong> <em>Concerns on the copyright of the IDS data referred by L2/21-118R</em>. UTC L2/21-161.</li>
          <li><strong>West, A. (2022)</strong> L2/22-136; <strong>Lunde, K., Jenkins, J. H., &amp; West, A. (2022)</strong> <em>Proposal to encode five new Ideographic Description Characters</em> (L2/22-191 / IRG N2572); <strong>SAT Committee (2022)</strong> L2/22-227.</li>
        </ul>

        <h3>{t('idsDb.s9.secB')}</h3>
        <ul class="bib">
          <li><strong>Hsieh, C.-C. (謝清俊), Juang, D.-M. (莊德明), et al. (1995–2005).</strong> <em>漢字構形資料庫的建置與應用</em> (2005); Juang et al. (2005), "Resolving the Unencoded Character Problem for Chinese Digital Libraries," <em>ACM/IEEE JCDL 2005</em>.</li>
          <li><strong>Bishop, T., &amp; Cook, R. (2003).</strong> <em>A Specification of CDL (CJKV Character Description Language)</em>. Wenlin Institute / UTC L2/03-387.</li>
          <li><strong>Kamichi, K. (上地宏一). (2007).</strong> <em>漢字グリフ管理Wikiシステム（GlyphWiki）の構築</em>. IPSJ Symposium.</li>
          <li><strong>Morioka, T. (守岡知彦). (2008).</strong> "CHISE: Character Processing based on Character Ontology." <em>LKR 2008</em>, LNAI 4938, Springer.</li>
        </ul>

        <h3>{t('idsDb.s9.secC')}</h3>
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
    --grp-0: #1e6b6b;
    --grp-1: #3b4d8f;
    --grp-2: #9a6b16;
    --grp-3: #a63446;
    --grp-4: #704199;
    --grp-5: #437328;
    --grp-6: #18648f;
    --grp-7: #ad4e1f;
    --grp-8: #9e3276;
    --grp-9: #2e7356;
    --grp-10: #7a5c1d;
    --grp-11: #525c7a;
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }
  :global([data-theme="dark"]) .page {
    --c-teal: #5bc0be;
    --c-indigo: #8ca0e8;
    --c-ochre: #e0b254;
    --grp-0: #5bc0be;
    --grp-1: #8ca0e8;
    --grp-2: #e0b254;
    --grp-3: #f08496;
    --grp-4: #c398ef;
    --grp-5: #95cc6b;
    --grp-6: #68b8ea;
    --grp-7: #f09a68;
    --grp-8: #e888c4;
    --grp-9: #6fd1a4;
    --grp-10: #d8be70;
    --grp-11: #a4b2d4;
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .page {
      --c-teal: #5bc0be;
      --c-indigo: #8ca0e8;
      --c-ochre: #e0b254;
      --grp-0: #5bc0be;
      --grp-1: #8ca0e8;
      --grp-2: #e0b254;
      --grp-3: #f08496;
      --grp-4: #c398ef;
      --grp-5: #95cc6b;
      --grp-6: #68b8ea;
      --grp-7: #f09a68;
      --grp-8: #e888c4;
      --grp-9: #6fd1a4;
      --grp-10: #d8be70;
      --grp-11: #a4b2d4;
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
  .page :global(.ids-inline) { font-family: var(--ids-font), var(--ui-font-mono); }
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
  .ids-seq.grouped {
    background: color-mix(in oklab, var(--grp-c) 15%, var(--ui-color-surface));
    border-color: color-mix(in oklab, var(--grp-c) 46%, var(--ui-color-border));
    color: color-mix(in oklab, var(--grp-c) 78%, var(--ui-color-ink));
    margin-bottom: 3px;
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
