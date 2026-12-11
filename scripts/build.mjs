import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { build } from 'vite'
import { readNewsEdition } from '../src/news-data.ts'

// Only these site inputs are copied; build-time imports cannot reach workspace data
// through a sibling directory as an accident of Vite's default project root.
const publishable = [
  'index.html',
  'content/conversation.ts', 'content/curriculum.ts', 'content/festival.ts', 'content/kana.ts', 'content/lessons.ts', 'content/maths.ts', 'content/news-first-edition.json', 'content/sentence-practice.ts', 'content/study-audio.json',
  'schemas/progress-v1.json',
  'src/account.tsx', 'src/checks.tsx', 'src/conversation-progress.ts', 'src/conversation-study.tsx', 'src/draft.ts', 'src/festival-progress.ts', 'src/festival.tsx', 'src/japanese.tsx', 'src/learner-profile.tsx', 'src/learning.ts', 'src/lesson.tsx',
  'src/course-timer.tsx', 'src/dashboard.tsx', 'src/main.tsx', 'src/maths-equations.ts', 'src/maths-progress.ts', 'src/maths-study.tsx', 'src/profile.ts', 'src/progress.ts', 'src/storage.ts', 'src/study-focus.tsx', 'src/sync.ts', 'src/use-draft.ts', 'src/use-study-timer.ts', 'src/use-synced-study-time.ts', 'src/style.css',
  'src/news.tsx', 'src/news-data.ts', 'src/sentence-practice.tsx',
]
const root = resolve(import.meta.dirname, '..')
readNewsEdition(JSON.parse(await readFile(join(root, 'content', 'news-first-edition.json'), 'utf8')))
const audioPattern = /^clip-[0-9a-f]{16}\.mp3$/
const clips = JSON.parse(await readFile(join(root, 'content', 'study-audio.json'), 'utf8'))
const audioFiles = [...new Set(Object.values(clips).flatMap(clip => {
  if (!audioPattern.test(clip?.natural) || (clip.slow !== undefined && !audioPattern.test(clip.slow))) {
    throw new Error('Invalid filename in the study audio manifest.')
  }
  return clip.slow ? [clip.natural, clip.slow] : [clip.natural]
}))].sort()
if (!audioFiles.length) throw new Error('The study audio manifest is empty.')
const { NIHONGO_PUBLIC_SUPABASE_URL: supabaseUrl, NIHONGO_PUBLIC_SUPABASE_KEY: supabaseKey } = process.env
if ((supabaseUrl || supabaseKey) && (!supabaseUrl?.startsWith('https://') || !supabaseKey?.startsWith('sb_publishable_'))) {
  throw new Error('Online sync requires an HTTPS Supabase URL and an sb_publishable_ key.')
}
const stage = await mkdtemp(join(root, '.site-'))
const stagedOutput = join(stage, 'output')
const output = join(root, 'dist')

try {
  for (const file of publishable) {
    const source = join(root, file)
    if (!(await lstat(source)).isFile()) throw new Error(`Expected regular site input: ${file}`)
    const target = join(stage, file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(source, target)
  }
  await build({
    root: stage, base: './', configFile: false, publicDir: false, envDir: false,
    envPrefix: 'NIHONGO_PUBLIC_',
    build: { outDir: stagedOutput, sourcemap: false },
    plugins: [{
      name: 'restrict-site-imports',
      generateBundle() {
        const inputs = new Set(publishable.map(file => join(stage, file).replaceAll('\\', '/')))
        const dependencies = join(root, 'node_modules').replaceAll('\\', '/') + '/'
        for (const id of this.getModuleIds()) {
          if (id.startsWith('\0')) continue // Internal Vite/Rolldown modules.
          const path = id.replaceAll('\\', '/').split('?')[0]
          if (!inputs.has(path) && !path.startsWith(dependencies)) throw new Error(`Non-allowlisted bundle input: ${id}`)
        }
      },
    }],
  })
  if (!(await lstat(join(root, 'audio'))).isDirectory()) throw new Error('Expected a regular study audio source directory.')
  await mkdir(join(stagedOutput, 'audio'))
  for (const file of audioFiles) {
    const source = join(root, 'audio', file)
    await verifyAudioFile(source)
    await copyFile(source, join(stagedOutput, 'audio', file))
  }
  await verifyArtifact(stagedOutput, audioFiles)
  await mkdir(output, { recursive: true })
  const html = await readFile(join(stagedOutput, 'index.html'), 'utf8')
  await buildOutput(html)
  console.log(`Verified Pages artifact: index.html, hashed JavaScript/CSS, and ${audioFiles.length} allowlisted study clips.`)
} finally {
  await rm(stage, { recursive: true, force: true })
}

async function verifyAudioFile(path) {
  const info = await lstat(path)
  if (!info.isFile() || info.size < 1000 || info.size > 512 * 1024) throw new Error(`Invalid study audio file: ${path}`)
  const bytes = await readFile(path)
  if (bytes.subarray(0, 3).toString('ascii') !== 'ID3') throw new Error(`Expected an encoded MP3 file: ${path}`)
}

async function verifyArtifact(directory, expectedAudio) {
  if (!(await lstat(directory)).isDirectory() || !(await lstat(join(directory, 'assets'))).isDirectory()) {
    throw new Error('Pages output must use regular directories.')
  }
  const entries = (await readdir(directory)).sort()
  const expected = expectedAudio || entries.includes('audio') ? 'assets,audio,index.html' : 'assets,index.html'
  if (entries.join(',') !== expected) throw new Error('Unexpected top-level Pages files.')
  const assets = await readdir(join(directory, 'assets'))
  if (assets.length !== 2 || !assets.every(file => /^index-[\w-]+\.(js|css)$/.test(file))
    || !assets.some(file => file.endsWith('.js')) || !assets.some(file => file.endsWith('.css'))) {
    throw new Error('Unexpected Pages assets.')
  }
  for (const file of ['index.html', ...assets.map(asset => `assets/${asset}`)]) {
    if (!(await lstat(join(directory, file))).isFile()) throw new Error(`Expected a regular Pages file: ${file}`)
    const text = await readFile(join(directory, file), 'utf8')
    if (/sourceMappingURL=|-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_[\w]+|gh[pousr]_[a-zA-Z0-9]{20,}|sb_secret_[\w-]{20,}|sbp_[a-zA-Z0-9]{30,}|NIHONGO_PRIVATE_SENTINEL/.test(text)) {
      throw new Error(`Nonpublishable data in ${file}.`)
    }
  }
  if (entries.includes('audio')) {
    const path = join(directory, 'audio')
    if (!(await lstat(path)).isDirectory()) throw new Error('Expected a regular Pages audio directory.')
    const audio = (await readdir(path)).sort()
    if (audio.some(file => !audioPattern.test(file)) || (expectedAudio && audio.join(',') !== expectedAudio.join(','))) {
      throw new Error('Unexpected Pages audio files.')
    }
    for (const file of audio) await verifyAudioFile(join(path, file))
  }
}

async function buildOutput(html) {
  const assets = await readdir(join(stagedOutput, 'assets'))
  if (!assets.every(file => html.includes(`./assets/${file}`))) throw new Error('Pages assets must use relative paths.')
  // dist is generated, but refuse to erase unfamiliar files someone put there.
  if (!(await lstat(output)).isDirectory()) throw new Error('dist must be a regular directory.')
  const previous = await readdir(output)
  if (previous.length) await verifyArtifact(output)
  for (const [directory, files] of [['assets', assets], ['audio', audioFiles]]) {
    await mkdir(join(output, directory), { recursive: true })
    for (const file of files) await copyFile(join(stagedOutput, directory, file), join(output, directory, file))
  }
  await copyFile(join(stagedOutput, 'index.html'), join(output, 'index.html'))
  for (const [directory, files] of [['assets', assets], ['audio', audioFiles]]) {
    for (const file of await readdir(join(output, directory))) {
      if (!files.includes(file)) await rm(join(output, directory, file))
    }
  }
  await verifyArtifact(output, audioFiles)
}
