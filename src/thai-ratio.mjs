// thaiRatio (#12): Thai-script letters ÷ all letters in a tile's text, 0–1.
// Null when the text has no letters. Letters are Unicode \p{L}; Thai vowel signs and
// tone marks that are combining marks (\p{M}) are not counted on either side.
export function thaiRatio(text) {
  const letters = text.match(/\p{L}/gu) || [];
  if (!letters.length) return null;
  const thai = letters.filter((ch) => /\p{Script=Thai}/u.test(ch)).length;
  return thai / letters.length;
}
