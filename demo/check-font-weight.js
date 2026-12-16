// The output panel and large preview expose a stroke-weight slider (65%-150%) that redraws the
// active face without unmounting the preview, persists across reloads, and resets to 100%.
// Run against a devrun server:
//   IDS_URL=http://localhost:5186 bun demo/check-font-weight.js
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${process.env.IDS_URL ?? 'http://localhost:5186'}?lang=en#⿰木口`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  })

  const slider = page.locator('#output-font-weight')
  await slider.waitFor({ timeout: 60000 })
  await page.waitForFunction(() => Boolean(document.querySelector('#output-panel .ids-preview svg path')), null, { timeout: 60000 })

  const currentPaths = () => page.evaluate(() => {
    const svgs = [...document.querySelectorAll('#output-panel .ids-preview-large svg')]
    const svg = svgs[svgs.length - 1]
    return svg ? [...svg.querySelectorAll('path')].map(p => p.getAttribute('d') ?? '').join('|') : ''
  })
  const at100 = await currentPaths()
  assert.ok(at100.length > 0, 'preview draws at default 100% weight')
  assert.equal(await slider.inputValue(), '100')
  assert.equal(await page.locator('#output-panel .weight-reset').isDisabled(), true, 'reset button disabled/hidden at 100%')
  const widthAt100 = (await slider.boundingBox())?.width ?? 0

  // Increase weight to 145% and confirm the drawn SVG paths change and slider width stays constant.
  await slider.fill('145')
  await slider.dispatchEvent('input')
  await slider.dispatchEvent('change')
  await page.waitForFunction(before => {
    const svgs = [...document.querySelectorAll('#output-panel .ids-preview-large svg')]
    const svg = svgs[svgs.length - 1]
    const now = svg ? [...svg.querySelectorAll('path')].map(p => p.getAttribute('d') ?? '').join('|') : ''
    return now.length > 0 && now !== before
  }, at100, { timeout: 60000 })
  const at145 = await currentPaths()
  assert.notEqual(at145, at100, '145% weight produces different outline paths than 100%')
  assert.equal(await page.locator('#output-panel .weight-value').textContent(), '145%')
  assert.equal(await page.locator('#output-panel .weight-reset').isDisabled(), false, 'reset button enabled when weight != 100%')
  assert.equal((await slider.boundingBox())?.width, widthAt100, 'slider track width does not shift when reset appears')

  // Decrease weight to 65% and confirm the drawn SVG paths change again.
  await slider.fill('65')
  await slider.dispatchEvent('input')
  await slider.dispatchEvent('change')
  await page.waitForFunction(([b1, b2]) => {
    const svgs = [...document.querySelectorAll('#output-panel .ids-preview-large svg')]
    const svg = svgs[svgs.length - 1]
    const now = svg ? [...svg.querySelectorAll('path')].map(p => p.getAttribute('d') ?? '').join('|') : ''
    return now.length > 0 && now !== b1 && now !== b2
  }, [at145, at100], { timeout: 60000 })
  const at65 = await currentPaths()
  assert.notEqual(at65, at145)
  assert.notEqual(at65, at100)

  // Reset returns to 100% and disables the reset button again.
  await page.locator('#output-panel .weight-reset').click()
  assert.equal(await slider.inputValue(), '100')
  assert.equal(await page.locator('#output-panel .weight-reset').isDisabled(), true)
  await page.waitForFunction(expected => {
    const svgs = [...document.querySelectorAll('#output-panel .ids-preview-large svg')]
    const svg = svgs[svgs.length - 1]
    const now = svg ? [...svg.querySelectorAll('path')].map(p => p.getAttribute('d') ?? '').join('|') : ''
    return now === expected
  }, at100, { timeout: 60000 })

  // Large preview exposes the synced weight slider and resets on double-click.
  await page.locator('#output-panel .adjust button[aria-controls="large-preview"]').click()
  const largeSlider = page.locator('#large-font-weight')
  await largeSlider.waitFor({ timeout: 15000 })
  assert.equal(await largeSlider.inputValue(), '100')
  await largeSlider.fill('130')
  await largeSlider.dispatchEvent('input')
  assert.equal(await largeSlider.inputValue(), '130')
  await largeSlider.dblclick()
  assert.equal(await largeSlider.inputValue(), '100')
  await page.locator('#large-preview .large-close').click()

  // Export padding slider also resets to its default (0.06) on double-click.
  const paddingSlider = page.locator('.export input[type="range"]')
  await paddingSlider.fill('0.2')
  await paddingSlider.dispatchEvent('input')
  assert.equal(await paddingSlider.inputValue(), '0.2')
  await paddingSlider.dblclick()
  assert.equal(await paddingSlider.inputValue(), '0.06')

  assert.deepEqual(errors, [])
  console.log('PASS font weight adjusts main preview and resets cleanly')
} finally {
  await browser.close()
}
