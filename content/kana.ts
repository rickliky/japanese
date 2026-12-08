const rows = [
  ['Vowels', 'あいうえお', 'アイウエオ', 'a i u e o'],
  ['K', 'かきくけこ', 'カキクケコ', 'ka ki ku ke ko'],
  ['S', 'さしすせそ', 'サシスセソ', 'sa shi su se so'],
  ['T', 'たちつてと', 'タチツテト', 'ta chi tsu te to'],
  ['N', 'なにぬねの', 'ナニヌネノ', 'na ni nu ne no'],
  ['H', 'はひふへほ', 'ハヒフヘホ', 'ha hi fu he ho'],
  ['M', 'まみむめも', 'マミムメモ', 'ma mi mu me mo'],
  ['Y', 'やゆよ', 'ヤユヨ', 'ya yu yo'],
  ['R', 'らりるれろ', 'ラリルレロ', 'ra ri ru re ro'],
  ['W + N', 'わをん', 'ワヲン', 'wa wo n'],
] as const

export const kanaRows = rows.map(([label, hira, kata, sounds]) => ({
  label,
  hiragana: makeRow('hiragana', hira, sounds),
  katakana: makeRow('katakana', kata, sounds),
}))

function makeRow(script: 'hiragana' | 'katakana', glyphs: string, sounds: string) {
  return sounds.split(' ').map((reading, index) => ({
    id: `${script}-${reading}`,
    glyph: glyphs[index],
    reading,
    script,
  }))
}

export const kanaItems = kanaRows.flatMap(row => [...row.hiragana, ...row.katakana])
