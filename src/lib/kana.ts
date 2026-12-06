// 女優の読み（ひらがな）の先頭の文字から、50音の行を決める
export const ROWS = [
  { key: 'a', name: 'あ行', chars: 'あいうえおぁぃぅぇぉゔ' },
  { key: 'ka', name: 'か行', chars: 'かきくけこがぎぐげご' },
  { key: 'sa', name: 'さ行', chars: 'さしすせそざじずぜぞ' },
  { key: 'ta', name: 'た行', chars: 'たちつてとだぢづでどっ' },
  { key: 'na', name: 'な行', chars: 'なにぬねの' },
  { key: 'ha', name: 'は行', chars: 'はひふへほばびぶべぼぱぴぷぺぽ' },
  { key: 'ma', name: 'ま行', chars: 'まみむめも' },
  { key: 'ya', name: 'や行', chars: 'やゆよゃゅょ' },
  { key: 'ra', name: 'ら行', chars: 'らりるれろ' },
  { key: 'wa', name: 'わ行', chars: 'わをんゎ' },
] as const;
export const OTHER = { key: 'other', name: 'その他' } as const;
const toHira = (text: string) => text.replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
export const headOf = (ruby?: string) => toHira(ruby ?? '').charAt(0);
export const rowOf = (ruby?: string) => ROWS.find((row) => row.chars.includes(headOf(ruby)))?.key ?? OTHER.key;
// ページを作る行（「その他」は該当者がいるときだけ）
export const rowsWith = (rubies: (string | undefined)[]) => {
  const used = new Set(rubies.map(rowOf));
  return [...ROWS, OTHER].filter((row) => row.key !== OTHER.key || used.has(OTHER.key));
};
