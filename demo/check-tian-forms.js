// IDS_URL=http://127.0.0.1:5199 bun demo/check-tian-forms.js
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const url = process.env.IDS_URL ?? 'http://127.0.0.1:5199'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, colorScheme })
    const field = page.locator('.ids-field input')
    // The bundled 天 pair can be selected without waiting for a face's variation table.
    const long = '天\u{E0100}'
    await page.goto(`${url}/?ids=${encodeURIComponent('⿰天天')}`, { waitUntil: 'domcontentloaded' })
    const right = page.locator('.ids-tree .ids-part[data-path="1"]')
    await right.hover()
    const card = page.locator('.ids-character-info:popover-open')
    await card.locator(`[data-vs-option="${long}"]`).click()
    assert.equal(await field.inputValue(), '⿰天' + long)
    const leaves = page.locator('.ids-tree .ids-part .ids-form svg path')
    await leaves.nth(1).waitFor()
    assert.notEqual(await leaves.nth(0).getAttribute('d'), await leaves.nth(1).getAttribute('d'))
    const painted = page.locator('.sequence-run .bundled svg path')
    assert.deepEqual(await painted.evaluateAll(paths => paths.map(path => path.getAttribute('d'))),
      await leaves.evaluateAll(paths => paths.map(path => path.getAttribute('d'))))
    await page.locator('.ids-tree .ids-forms-toggle[data-hover-path="1"]').click()
    assert.equal(await page.locator(`.ids-menu [data-form="${long}"]`).getAttribute('aria-checked'), 'true')
    await page.locator('.ids-menu [data-form="天"]').click()
    assert.equal(await field.inputValue(), '⿰天天')
    await field.fill('⿱天天')
    await page.locator('.ids-tree .ids-forms-toggle[data-hover-path="0"]').click()
    await page.locator(`.ids-menu [data-form="${long}"]`).click()
    assert.equal(await field.inputValue(), '⿱' + long + '天')
    await field.fill('⿰天&GW-u5929-g;')
    await page.locator('.ids-tree .ids-forms-toggle[data-hover-path="1"]').click()
    assert.equal(await page.locator('.ids-menu [data-form="天"]').getAttribute('aria-checked'), 'true')
    await page.locator(`.ids-menu [data-form="${long}"]`).click()
    assert.equal(await field.inputValue(), '⿰天' + long)
    const marked = long + '\u302E'
    await field.fill('⿰' + marked + '天')
    const first = page.locator('.sequence-run [data-path="0"][data-character]')
    assert.equal(await first.textContent(), marked)
    assert.equal(await first.locator('svg path').getAttribute('d'), await leaves.first().getAttribute('d'))
    await page.locator('.ids-tree .ids-forms-toggle[data-hover-path="0"]').click()
    await page.locator('.ids-menu [data-form="天"]').click()
    assert.equal(await field.inputValue(), '⿰天\u302E天')
    await page.close()
  }
} finally {
  await browser.close()
}
