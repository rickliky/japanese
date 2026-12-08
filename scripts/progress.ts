import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { dailyMinutes } from '../content/curriculum.ts'
import { lessons } from '../content/lessons.ts'
import { deriveState } from '../src/learning.ts'
import { emptyProgress, encodeProgress, jstDate, mergeProgress, parseProgress, validDate } from '../src/progress.ts'

const root = resolve(import.meta.dirname, '..')

async function atomicWrite(file: string, contents: string) {
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 })
    await rename(temporary, file)
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

async function readCanonical(file: string) {
  try {
    return parseProgress(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyProgress
    throw error
  }
}

async function run() {
  const { positionals: [command, input, ...extra], values } = parseArgs({
    allowPositionals: true,
    options: { 'as-of': { type: 'string' }, store: { type: 'string' } },
  })
  const today = values['as-of'] ?? jstDate()
  if (!validDate(today)) throw new Error('--as-of must be a valid JST date (YYYY-MM-DD).')
  if (extra.length || !['import', 'state', 'report'].includes(command) || (command === 'import') !== !!input) {
    throw new Error('Usage: npm run progress -- import <export.json> | state | report [--as-of YYYY-MM-DD] [--store <private-dir>]')
  }
  const store = values.store ? resolve(values.store) : join(root, 'private')
  const records = join(store, 'progress.json')
  const stateFile = join(store, 'current-state.json')

  if (command === 'report') {
    const state = deriveState(await readCanonical(records), today)
    console.log(`As of ${today} JST: ${state.studyMinutes} minutes, ${state.completedLessons} core checks met, ${state.reviews.length} reviews due.`)
    const planned = state.statuses.flatMap((status, index) => status.scheduledDate
      ? [`Day ${lessons[index].day} (${status.scheduledDate}): ${status.metCount}/${status.targetCount} targets, ${status.studyMinutes}/${dailyMinutes} min${status.finishedLate ? ' · finished late' : status.finished ? ' · finished on time' : status.schedule === 'past' ? ' · overdue' : ''}`]
      : [])
    if (planned.length) console.log(`Daily schedule: ${planned.join('; ')}`)
    console.log(`Next lesson: ${state.nextLessonId ?? 'all published lesson checks met'}. ${state.nextAction}`)
    console.log(`Latest skill evidence: ${Object.entries(state.skills).map(([skill, evidence]) =>
      `${skill}: ${evidence ? `${evidence.date} (${evidence.check.source})` : 'not assessed'}`).join('; ')}`)
    if (state.reviews.length) console.log(`Due items: ${state.reviews.map(item => `${item.id} (${item.due})`).join(', ')}`)
    return
  }

  const incoming = input ? parseProgress(await readFile(input, 'utf8')) : null
  await mkdir(store, { recursive: true, mode: 0o700 })
  const lockFile = join(store, '.progress.lock')
  const lock = await open(lockFile, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('Canonical store is locked by another process.')
    throw error
  })
  try {
    const saved = await readCanonical(records)
    const next = incoming ? mergeProgress(saved, incoming) : saved
    if (incoming) await atomicWrite(records, encodeProgress(next))
    await atomicWrite(stateFile, `${JSON.stringify(deriveState(next, today), null, 2)}\n`)
    console.log(`${incoming ? 'Validated canonical import' : 'Regenerated state'}: ${next.sessions.length} session record(s), ${next.plans.length} plan revision(s).`)
    console.log(stateFile)
  } finally {
    await lock.close()
    await unlink(lockFile)
  }
}

run().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
