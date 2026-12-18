// The faces a passage is set in. Each composer export is cut from a font the workshop also serves:
// the passage takes its encoded characters from that font and draws its descriptions from the
// export. Sans and Serif have no such font here, so their ideographs, kana and Hangul are drawn
// from the export too, and GenZui Sans and Nôm Na Tống give their punctuation and Latin.
import twKai from '../../../fonts/TWKai-Regular.woff2?url'
import nomNaTong from '../../../fonts/NomNaTong-Regular.woff2?url'
import zhuque from '../../../fonts/ZhuqueFangsong-Regular.woff2?url'
import kureedo from '../../../fonts/Kureedo-Regular.woff2?url'
import genZui from '../../../fonts/GenZuiSans-Regular.woff2?url'

/** @typedef {'regular' | 'woodblock' | 'fangsong' | 'pen-writing' | 'serif' | 'sans'} Face */

/** @type {Face[]} */
export const FACES = ['regular', 'woodblock', 'fangsong', 'pen-writing', 'serif', 'sans']

/** The copyright and licence of each font, which a passage font made from its outlines carries.
 *  @type {Record<string, { copyright: string, licence: string }>} */
const NOTICES = {
  twKai: { copyright: 'TW-Kai, Ministry of Digital Affairs (Taiwan), CNS 11643 fonts 11510.1', licence: 'Open Government Data License 1.0 (https://data.gov.tw/license)' },
  nomNaTong: { copyright: '© 2011–2026 The Vietnamese Nom Preservation Foundation — Nom Na Group', licence: 'MIT License' },
  zhuque: { copyright: 'Copyright (c) 2023, Zhejiang JadeFoci Techonology Co. LTD; Latin, Cyrillic and Greek Copyright 2011 The Alegreya Project Authors', licence: 'SIL Open Font License 1.1' },
  kureedo: { copyright: 'Copyright 2020 The Klee Project Authors; historical glyphs Copyright 2026 The Kureedo Project Authors', licence: 'SIL Open Font License 1.1' },
  genZui: { copyright: 'Copyright 2012 Google Inc.; (c) 2017-2024 Adobe; Copyright 2023 The Noto Project Authors (GenZui Sans)', licence: 'SIL Open Font License 1.1' },
}

/** @type {Record<Face, { fonts: string[], notices: { copyright: string, licence: string }[], drawn: boolean }>} */
export const FACE_FONTS = {
  regular: { fonts: [twKai], notices: [NOTICES.twKai], drawn: false },
  woodblock: { fonts: [nomNaTong], notices: [NOTICES.nomNaTong], drawn: false },
  fangsong: { fonts: [zhuque], notices: [NOTICES.zhuque], drawn: false },
  'pen-writing': { fonts: [kureedo, genZui], notices: [NOTICES.kureedo, NOTICES.genZui], drawn: false },
  serif: { fonts: [nomNaTong], notices: [NOTICES.nomNaTong], drawn: true },
  sans: { fonts: [genZui], notices: [NOTICES.genZui], drawn: true },
}

/** The passage font's copyright and licence records for a face. @param {Face} face */
export function noticeOf(face) {
  const { notices } = FACE_FONTS[face]
  return {
    copyright: `${notices.map(notice => notice.copyright).join('; ')}. Composed characters drawn by han-compose; see https://ids.mkpo.li/sources.`,
    license: `Outlines from the fonts above: ${[...new Set(notices.map(notice => notice.licence))].join('; ')}. Composed characters: SIL Open Font License 1.1, and CC BY-SA 3.0 for KanjiVG-assisted cuts.`,
  }
}

/** Characters the export draws as a whole character in its em box: ideographs, kana, Hangul,
 *  Bopomofo and the other scripts it cuts. */
export const DRAWN = /^[\p{Ideographic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Tangut}\p{Script=Khitan_Small_Script}\p{Script=Nushu}\u{2E80}-\u{2FDF}\u{31C0}-\u{31EF}]/u
