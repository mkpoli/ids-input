// The han-compose exports the demo draws from. `?composer=`, VITE_COMPOSER_BASE or Preferences
// point the preview elsewhere; the prepared example drawings and card art are made from these
// exports, so a new export means updating COMPOSER_BASES and `bun run build:example-drawings`.
import { LOCAL_SANS } from './desktop.js'

export const COMPOSER_BASE = 'https://ids-input-composer.mkpoli.workers.dev/6290a89809fd-sans-compose-layout-v4-f7+lo2/'
// The Serif, Woodblock, Regular Kai, Fangsong and Wen Kai exports (han-compose `export-web`) are uploaded beside the sans one.
export const COMPOSER_BASES = {
  sans: COMPOSER_BASE,
  serif: 'https://ids-input-composer.mkpoli.workers.dev/6290a89809fd-serif-compose-layout-v4-serif-f7/',
  woodblock: 'https://ids-input-composer.mkpoli.workers.dev/771909314e60-woodblock-compose-layout-v4-woodblock-f7/',
  regular: 'https://ids-input-composer.mkpoli.workers.dev/c14ee5e08798-regular-compose-layout-v4-regular-f7/',
  fangsong: 'https://ids-input-composer.mkpoli.workers.dev/9f797e2322d2-fangsong-compose-layout-v4-fangsong-f7/',
  'pen-writing': 'https://ids-input-composer.mkpoli.workers.dev/ce3eaafda8f9-kaisho-compose-layout-v4-kaisho-f7/',
}

/** Where this build reads an export from: the desktop app holds a copy of the sans export, and
 *  every other export is read where it is published. @param {string} base */
export const readFrom = base => LOCAL_SANS && base.replace(/\/?$/, '/') === COMPOSER_BASE ? LOCAL_SANS : base
