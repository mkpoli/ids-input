// @ts-check
// Source descriptions superseded by editorial disambiguation: an upstream source records a
// historical or variant form (such as a Kangxi naming taboo) that contradicts the glyph modern
// fonts draw for that code point, so reverse lookup and the OG/bot index must not map that
// sequence to the encoded character.

/** @type {ReadonlySet<string>} */
export const SUPERSEDED_SOURCE_DESCRIPTIONS = new Set([
  // U+25A5A 𥩚: BabelStone records G4K-28225's Kangxi taboo form ⿰立𤣥 (no final dot), while
  // modern fonts (Plangothic, Jigmo/Serif, Fangsong, TW-Kai) and han-compose draw 𥩚 as ⿰立玄
  // (with final dot). Leave ⿰立𤣥 unencoded so the taboo pair ⿰立玄 / ⿰立𤣥 stays distinct.
  '𥩚\t⿰立𤣥',
])

/** Whether `sequence` is a superseded upstream description for `char`.
 * @param {string} char
 * @param {string} sequence
 * @returns {boolean} */
export function isSupersededDescription(char, sequence) {
  return SUPERSEDED_SOURCE_DESCRIPTIONS.has(`${char}\t${sequence}`)
}
