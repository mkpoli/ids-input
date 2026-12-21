// Run against a local devrun server with IDS_URL. Sets a passage with two descriptions, then checks
// every download: the font maps them to the Private Use Area, the text uses those code points, the
// SVG draws them as outlines, the PNG is the page at twice its size, and Typst writes a PDF.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import * as fontkit from 'fontkit'

const base = (process.env.IDS_URL ?? 'http://localhost:5186').replace(/\/$/, '')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(`${base}/typeset.html?lang=en`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Text', { exact: true }).fill('會⿰禾⿱尤旨山陰之⿱艹⿵門柬亭，A。')
  await page.waitForTimeout(400)
  await page.locator('.sheet[data-ready]').waitFor({ timeout: 300000 })

  /** @param {string} format @returns {Promise<Buffer>} */
  const save = async format => {
    await page.getByRole('radio', { name: format, exact: true }).check({ force: true })
    const wait = page.waitForEvent('download', { timeout: 300000 })
    await page.getByRole('button', { name: `Save ${format}` }).click()
    return readFileSync(/** @type {string} */ (await (await wait).path()))
  }

  const text = (await save('TXT')).toString('utf8')
  assert.equal(text, '會\uE000山陰之\uE001亭，A。', 'the text writes each description as its code point')

  const font = /** @type {any} */ (fontkit.create(await save('TTF')))
  assert.equal(font.familyName, 'IDS Typeset')
  for (const char of text) assert.ok(font.glyphForCodePoint(char.codePointAt(0)).id, `the font draws ${char}`)
  assert.ok(font.glyphForCodePoint(0xe000).path.commands.length > 20, 'the first description has an outline')
  assert.match(font.getName('copyright') ?? '', /Ministry of Digital Affairs/, 'the font carries its face font’s copyright')

  const svg = (await save('SVG')).toString('utf8')
  assert.match(svg, /<path id="ge000" d="M/, 'the SVG draws the first description')
  assert.match(svg, /<path id="ge001" d="M/, 'the SVG draws the second description')
  assert.doesNotMatch(svg, /<text/, 'every character is an outline')

  const png = await save('PNG')
  const box = await page.locator('.sheet').boundingBox()
  assert.equal(png.readUInt32BE(16), Math.round(Math.ceil(/** @type {any} */ (box).width) * 2), 'the PNG is twice the page’s width')

  await page.getByRole('radio', { name: 'Typst', exact: true }).check({ force: true })
  await page.locator('.render svg').waitFor({ timeout: 300000 })
  const pdf = await save('PDF')
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', 'Typst writes a PDF')
  assert.ok(pdf.includes('IDS'), 'the PDF embeds the passage font')

  // A character written with combining marks is a character of its own, and the bare letter keeps
  // its glyph; in vertical lines Latin letters stay upright.
  /** @param {object} settings @param {string} text */
  const fontFor = async (settings, text) => {
    const fresh = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await fresh.addInitScript(value => localStorage.setItem('ids-input:typeset', value), JSON.stringify({ ...settings, text, view: 'page', pageFormat: 'ttf' }))
    await fresh.goto(`${base}/typeset.html?lang=en`, { waitUntil: 'domcontentloaded' })
    await fresh.locator('.sheet[data-ready]').waitFor({ timeout: 300000 })
    const wait = fresh.waitForEvent('download', { timeout: 300000 })
    await fresh.getByRole('button', { name: 'Save TTF' }).click()
    const bytes = readFileSync(/** @type {string} */ (await (await wait).path()))
    await fresh.close()
    return /** @type {any} */ (fontkit.create(bytes))
  }
  const vietnamese = await fontFor({ face: 'woodblock', direction: 'horizontal' }, 'Tie\u0302\u0301ng Vie\u0323\u0302t e')
  const bare = vietnamese.glyphForCodePoint(0x65)
  const marked = vietnamese.glyphForCodePoint(0xe000)
  assert.ok(marked.id && bare.id && marked.id !== bare.id, 'ế has a glyph of its own')
  assert.ok(marked.bbox.maxY > bare.bbox.maxY + 100, 'ế carries its marks above the letter and e does not')
  const upright = await fontFor({ face: 'pen-writing', direction: 'vertical' }, 'ABC，')
  const letter = upright.glyphForCodePoint(0x41)
  assert.ok(letter.bbox.maxY - letter.bbox.minY > letter.bbox.maxX - letter.bbox.minX, 'A stands upright in vertical lines')

  // Any character of the page opens the IDS input on it: used unchanged it stays, and a new
  // sequence takes its place in the text. The arrow keys move between characters.
  const editing = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await editing.addInitScript(() => localStorage.setItem('ids-input:typeset', JSON.stringify({ text: '永和九年A', view: 'page', direction: 'horizontal' })))
  await editing.goto(`${base}/typeset.html?lang=en`, { waitUntil: 'domcontentloaded' })
  await editing.locator('.sheet[data-ready]').waitFor({ timeout: 300000 })
  const textField = editing.getByLabel('Text', { exact: true })
  await editing.locator('.sheet .char[tabindex="0"]').focus()
  await editing.keyboard.press('ArrowRight')
  assert.equal(await editing.evaluate(() => document.activeElement?.getAttribute('title')), 'Edit 和', 'the arrow keys move to the next character')
  await editing.keyboard.press('Enter')
  const sequence = editing.locator('dialog[open] input').first()
  await editing.locator('dialog[open] .drawn svg').waitFor({ timeout: 300000 })
  assert.equal(await sequence.inputValue(), '⿰禾口', 'the editor opens on the character’s description')
  await editing.getByRole('button', { name: /Use this form/ }).click()
  assert.equal(await textField.inputValue(), '永和九年A', 'an unchanged character stays itself')
  await editing.locator('.sheet .char[title="Edit 和"]').click()
  await editing.locator('dialog[open] .drawn svg').waitFor({ timeout: 300000 })
  await sequence.fill('⿰木木')
  await editing.locator('.sheet .char[title="Edit 和"]').click()
  assert.equal(await sequence.inputValue(), '⿰木木', 'clicking the character being edited keeps the edit')
  await editing.getByRole('button', { name: /Use this form/ }).click()
  assert.equal(await textField.inputValue(), '永⿰木木九年A', 'the new sequence takes the character’s place')
  // A character with no description opens empty, and the first sequence written is used.
  await editing.locator('.sheet .char[title="Edit A"]').click()
  await sequence.waitFor({ timeout: 300000 })
  await sequence.fill('⿱日月')
  await editing.getByRole('button', { name: /Use this form/ }).click()
  await editing.waitForFunction(() => /** @type {HTMLTextAreaElement} */ (document.querySelector('textarea')).value.endsWith('⿱日月'), null, { timeout: 30000 })
  await editing.locator('.sheet[data-ready] .char[title="Edit ⿰木木"]').waitFor({ timeout: 300000 })
  // In vertical columns Down and Left go on through the text.
  await editing.getByRole('radio', { name: 'Vertical', exact: true }).check({ force: true })
  await editing.locator('.sheet[data-vertical][data-ready]').waitFor({ timeout: 300000 })
  await editing.locator('.sheet .char[title="Edit 永"]').focus()
  await editing.keyboard.press('ArrowLeft')
  assert.equal(await editing.evaluate(() => document.activeElement?.getAttribute('title')), 'Edit ⿰木木', 'Left goes on in vertical text')
  await editing.close()
  console.log('typeset: downloads and editing checked')
} finally {
  await browser.close()
}
