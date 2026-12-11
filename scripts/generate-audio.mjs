import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { kanaRows } from '../content/kana.ts'
import { interviewBank, japaneseText, lessons } from '../content/lessons.ts'
import { conversationAudio } from '../content/conversation.ts'
import { sentencePracticeAudio } from '../content/sentence-practice.ts'

const root = resolve(import.meta.dirname, '..')
const directory = join(root, 'audio')
const manifestPath = join(root, 'content', 'study-audio.json')
const endpoint = 'http://127.0.0.1:50021'
const style = process.argv[2]
const targetedAudio = new Set([
  ...(process.argv.includes('--conversation', 3) ? conversationAudio : []),
  ...(process.argv.includes('--sentence-practice', 3) ? sentencePracticeAudio : []),
].map(japaneseText))
if (!/^\d+$/.test(style ?? '')) throw new Error('Provide a VOICEVOX Nemo talk style ID as the first argument.')

const work = new Map()
const put = (original, { spoken = japaneseText(original), kana = false, slow = false } = {}) => {
  const text = japaneseText(original)
  const existing = work.get(text)
  work.set(text, { text, spoken, kana, slow: slow || existing?.slow || false })
}

for (const row of kanaRows) {
  for (const [index, hiragana] of row.hiragana.entries()) {
    const katakana = row.katakana[index].glyph
    // In modern speech を is pronounced like お. An explicit kana query prevents
    // the text front end from reading an isolated は/へ as a particle.
    const pronunciation = katakana === 'ヲ' ? 'オ' : katakana
    for (const glyph of [hiragana.glyph, katakana]) put(glyph, { spoken: pronunciation, kana: true })
  }
}

function addPhrase(japanese, slow = false) {
  // Keep the lesson's nan/nani distinction where the reader defaults to nani.
  const spoken = japaneseText(japanese.replaceAll('何{なん}', 'なん')).replace(/か。$/, 'か？')
  put(japanese, { spoken, slow })
}

for (const lesson of lessons) {
  for (const [, japanese] of lesson.vocabulary) addPhrase(japanese)
  for (const [japanese] of lesson.phrases) addPhrase(japanese, true)
  addPhrase(lesson.grammar.answer[0])
  addPhrase(lesson.listening.japanese, true)
  addPhrase(lesson.interviewModel[0], true)
}
for (const { japanese } of Object.values(interviewBank)) addPhrase(japanese, true)
for (const japanese of conversationAudio) addPhrase(japanese, true)
for (const japanese of sentencePracticeAudio) addPhrase(japanese, true)

const [speakerResponse, versionResponse] = await Promise.all([
  fetch(`${endpoint}/speakers`, { signal: AbortSignal.timeout(5000) }),
  fetch(`${endpoint}/version`, { signal: AbortSignal.timeout(5000) }),
])
if (!speakerResponse.ok || !versionResponse.ok) throw new Error('The local VOICEVOX Nemo engine is unavailable.')
const engineVersion = await versionResponse.json()
const speaker = (await speakerResponse.json()).find(entry => entry.styles.some(voice =>
  voice.id === Number(style) && ['talk', 'streaming_talk'].includes(voice.type)))
if (!speaker) throw new Error(`No talk voice with style ID ${style}.`)

async function render(entry, speed) {
  const params = new URLSearchParams({ text: entry.spoken, speaker: style })
  const response = await fetch(`${endpoint}/audio_query?${params}`, { method: 'POST', signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`Cannot read ${entry.text}: ${await response.text()}`)
  const query = await response.json()
  if (entry.kana && query.kana?.replaceAll("'", '') !== entry.spoken) {
    const explicit = new URLSearchParams({ text: `${entry.spoken}'`, speaker: style, is_kana: 'true' })
    const accents = await fetch(`${endpoint}/accent_phrases?${explicit}`, { method: 'POST', signal: AbortSignal.timeout(30000) })
    if (!accents.ok) throw new Error(`Cannot force the isolated reading for ${entry.text}: ${await accents.text()}`)
    query.accent_phrases = await accents.json()
  }
  const wav = await fetch(`${endpoint}/synthesis?speaker=${style}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ ...query, speedScale: speed, prePhonemeLength: 0.14, postPhonemeLength: 0.18 }),
  })
  if (!wav.ok) throw new Error(`Cannot synthesize ${entry.text}: HTTP ${wav.status}`)
  const pcm = Buffer.from(await wav.arrayBuffer())
  const measured = ffmpeg(['-af', 'volumedetect', '-f', 'null', '-'], pcm)
  const mean = Number(/mean_volume:\s*(-?[\d.]+)/.exec(measured.stderr)?.[1])
  const peak = Number(/max_volume:\s*(-?[\d.]+)/.exec(measured.stderr)?.[1])
  if (!Number.isFinite(mean) || !Number.isFinite(peak) || peak < -40) throw new Error(`No usable signal for ${entry.text}.`)
  const gain = Math.min(-19 - mean, -2.5 - peak, 9).toFixed(2)
  const encoded = ffmpeg(['-af', `volume=${gain}dB`, '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', 'pipe:1'], pcm).stdout
  const file = `clip-${createHash('sha256').update(encoded).digest('hex').slice(0, 16)}.mp3`
  await writeFile(join(directory, file), encoded)
  if (!entry.kana && speed === 1) console.log(`${entry.text} → ${query.kana}`)
  return file
}

function ffmpeg(options, input) {
  const output = spawnSync('ffmpeg', ['-hide_banner', '-i', 'pipe:0', ...options], { input, maxBuffer: 4 * 1024 * 1024 })
  if (output.error) throw output.error
  if (output.status !== 0) throw new Error(output.stderr.toString())
  return { stdout: output.stdout, stderr: output.stderr.toString() }
}

function files(manifest) {
  return new Set(Object.values(manifest).flatMap(entry => Object.values(entry)))
}

await mkdir(directory, { recursive: true })
const previous = await readFile(manifestPath, 'utf8').then(JSON.parse, error => {
  if (error.code === 'ENOENT') return {}
  throw error
})
const manifest = targetedAudio.size ? { ...previous } : {}
const generated = new Map()
for (const entry of work.values()) {
  if (targetedAudio.size && (!targetedAudio.has(entry.text) || (previous[entry.text]?.natural && previous[entry.text]?.slow))) continue
  const key = JSON.stringify([entry.spoken, entry.kana, entry.slow])
  let clip = generated.get(key)
  if (!clip) {
    clip = { natural: await render(entry, 1) }
    if (entry.slow) clip.slow = await render(entry, 0.82)
    generated.set(key, clip)
  }
  manifest[entry.text] = clip
}
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
const published = files(manifest)
for (const file of files(previous)) {
  if (!published.has(file) && /^clip-[a-f0-9]{16}\.mp3$/.test(file)) {
    await unlink(join(directory, file)).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}
console.log(`Prepared ${published.size} MP3s for ${Object.keys(manifest).length} prompts. VOICEVOX Nemo ${engineVersion} · ${speaker.name} · style ${style}`)
