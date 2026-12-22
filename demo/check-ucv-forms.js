// A chosen component lists the forms the IRG unifies with it beside its other alternatives. Run
// against a devrun server:
//   IDS_URL=http://localhost:5173 bun demo/check-ucv-forms.js
// IDS_SHOTS names a folder to write screenshots into.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const url = process.env.IDS_URL ?? 'http://localhost:5173'
const shots = process.env.IDS_SHOTS
try {
  for (const scheme of /** @type {const} */ (['light', 'dark'])) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme })
    page.setDefaultNavigationTimeout(120000)
    page.setDefaultTimeout(180000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))

    // The picker keeps its four tabs.
    await page.goto(`${url}/?lang=en&ids=${encodeURIComponent('⿰氵壬')}`, { waitUntil: 'networkidle' })
    assert.deepEqual(await page.locator('.ids-pick-tabs [role="tab"]').allInnerTexts(), ['Parts', 'Templates', 'Take parts from', 'Find'])

    // A form the source has only as an image is offered like the others.
    // The forms arrow on 壬 says the lists are read.
    await page.locator('.ids-tree .ids-cell[data-index="1"] .ids-forms-toggle').waitFor()
    await page.locator('.ids-tree .ids-part').nth(0).click()
    const traced = page.locator('.ids-swaps button.ids-unified-form[data-ucv~="430"][data-form="u6c3a-01"]')
    await traced.locator('svg path').waitFor()
    assert.match(await traced.getAttribute('aria-label') ?? '', /^氵 → 氵q4302/)

    // A chosen component with unifiable forms lists them in the unified Replace group with a UCV badge and hover details.
    await page.locator('.ids-tree .ids-part').nth(1).click()
    const ucvButtons = page.locator('.ids-swaps button.ids-unified-form[data-ucv~="1"]')
    await ucvButtons.first().waitFor()
    await ucvButtons.locator('svg path').first().waitFor()
    const forms = await ucvButtons.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-form')))
    assert.deepEqual([...forms].sort(), ['u2123c', 'u58ec-t', 'u738b'])
    const variantBtn = page.locator('.ids-swaps button.ids-unified-form[data-form="u58ec-t"]')
    assert.match(await variantBtn.getAttribute('aria-label') ?? '', /^壬 → 壬q0012/, 'the form no code point names is written with its identifier')
    await variantBtn.hover()
    const detail = page.locator('.ids-swap-detail:popover-open')
    await detail.waitFor()
    assert.equal(await detail.locator('.ids-unified-entry').innerText(), 'UCV 1')
    assert.match(await detail.locator('.ids-unified-entry').getAttribute('href') ?? '', /ucv\.html\?lang=en#ucv-1$/)
    if (shots) { await page.screenshot({ path: join(shots, `ucv-part-${scheme}.png`) }); await page.locator('.ids-swaps').screenshot({ path: join(shots, `ucv-alternatives-${scheme}.png`) }) }
    await page.locator('.ids-swaps button.ids-unified-form[data-form="u738b"]').click()
    await page.waitForFunction(() => /** @type {HTMLInputElement | null} */ (document.querySelector('.ids-field input'))?.value === '⿰氵王')

    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('PASS component variations: unifiable forms beside the chosen part')
} finally { await browser.close() }
