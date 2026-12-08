import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { build } from 'vite'

// Only these site inputs are copied; build-time imports cannot reach workspace data
// through a sibling directory as an accident of Vite's default project root.
const publishable = [
  'index.html',
  'content/curriculum.ts', 'content/kana.ts', 'content/lessons.ts',
  'schemas/progress-v1.json',
  'src/account.tsx', 'src/checks.tsx', 'src/draft.ts', 'src/japanese.tsx', 'src/learning.ts', 'src/lesson.tsx',
  'src/main.tsx', 'src/progress.ts', 'src/storage.ts', 'src/sync.ts', 'src/use-draft.ts', 'src/style.css',
]
const root = resolve(import.meta.dirname, '..')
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
  await verifyArtifact(stagedOutput)
  await mkdir(output, { recursive: true })
  const html = await readFile(join(stagedOutput, 'index.html'), 'utf8')
  await buildOutput(html)
  console.log('Verified Pages artifact: index.html and hashed JavaScript/CSS only.')
} finally {
  await rm(stage, { recursive: true, force: true })
}

async function verifyArtifact(directory) {
  if (!(await lstat(directory)).isDirectory() || !(await lstat(join(directory, 'assets'))).isDirectory()) {
    throw new Error('Pages output must use regular directories.')
  }
  const entries = (await readdir(directory)).sort()
  if (entries.join(',') !== 'assets,index.html') throw new Error('Unexpected top-level Pages files.')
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
}

async function buildOutput(html) {
  const assets = await readdir(join(stagedOutput, 'assets'))
  if (!assets.every(file => html.includes(`./assets/${file}`))) throw new Error('Pages assets must use relative paths.')
  // dist is generated, but refuse to erase unfamiliar files someone put there.
  if (!(await lstat(output)).isDirectory()) throw new Error('dist must be a regular directory.')
  const previous = await readdir(output)
  if (previous.length) await verifyArtifact(output)
  await mkdir(join(output, 'assets'), { recursive: true })
  for (const file of assets) await copyFile(join(stagedOutput, 'assets', file), join(output, 'assets', file))
  await copyFile(join(stagedOutput, 'index.html'), join(output, 'index.html'))
  for (const file of await readdir(join(output, 'assets'))) {
    if (!assets.includes(file)) await rm(join(output, 'assets', file))
  }
  await verifyArtifact(output)
}
