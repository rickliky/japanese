import { blocks, type Activity } from '../content/curriculum.ts'
import { kanaItems } from '../content/kana.ts'
import { lessonId, lessons } from '../content/lessons.ts'
import { emptyProgress, validDate, validateProgress, zeroMinutes, type Session } from './progress.ts'

export const checkKinds = ['kana', 'reading', 'listening', 'vocabulary', 'grammar'] as const
export type CheckKind = typeof checkKinds[number]
export type StudyActivity = Activity | 'review' | 'results'
export const kanaSets = ['Taught in this lesson', 'Full hiragana (46)', 'Full katakana (46)'] as const
export type KanaSet = typeof kanaSets[number]

export type KanaRun = {
  id?: string
  set: KanaSet
  deck: { id: string; choices: string[] }[]
  cursor: number
  responses: string[]
}

export type StudyDraft = {
  session: Session
  kana: KanaRun | null
  resume: { mode: 'study' | 'check' | 'log'; check: CheckKind; activity?: StudyActivity }
  studyMs?: StudyTime
}

export type StudyTime = Record<Activity, number>
export type StudyTimeEntry = { id: string; date: string; ms: number }
export const minuteMs = 60_000
export const maxStudyMs = 1440 * minuteMs
export const sumStudyTime = (time: StudyTime) => Object.values(time).reduce((total, ms) => total + ms, 0)

export function validStudyTimeEntry(entry: StudyTimeEntry) {
  return entry && typeof entry.id === 'string' && /^[a-f0-9-]{36}$/.test(entry.id) &&
    typeof entry.date === 'string' && validDate(entry.date) &&
    Number.isSafeInteger(entry.ms) && entry.ms > 0 && entry.ms <= maxStudyMs
}

export function mergeStudyTimeEntries(previous: StudyTimeEntry[], entries: StudyTimeEntry[]) {
  const seen = new Set(previous.map(entry => entry.id))
  const added = entries.filter(entry => {
    if (seen.has(entry.id)) return false
    if (!validStudyTimeEntry(entry)) throw new Error('Could not sync study time.')
    seen.add(entry.id)
    return true
  })
  return added.length ? [...previous, ...added] : previous
}

function wholeStudyMinutes(time: StudyTime): Session['minutes'] {
  const minutes = { ...zeroMinutes }
  for (const [activity] of blocks) minutes[activity] = Math.floor(time[activity] / minuteMs)
  const extra = Math.floor(sumStudyTime(time) / minuteMs) - sumStudyTime(minutes)
  // Count each completed minute once, even if it spans two activities.
  const byRemainder = blocks.map(([activity]) => activity).sort((a, b) => time[b] % minuteMs - time[a] % minuteMs)
  for (const activity of byRemainder.slice(0, extra)) minutes[activity]++
  return minutes
}

export function draftStudyTime({ session, studyMs }: StudyDraft): StudyTime {
  if (studyMs) {
    const minutes = wholeStudyMinutes(studyMs)
    if (blocks.every(([activity]) => minutes[activity] === session.minutes[activity])) return studyMs
  }
  const time = { ...zeroMinutes }
  for (const [activity] of blocks) time[activity] = session.minutes[activity] * minuteMs
  return time
}

export function addStudyTime(draft: StudyDraft, time: StudyTime): StudyDraft {
  const studyMs = { ...draftStudyTime(draft) }
  let remaining = maxStudyMs - sumStudyTime(studyMs)
  if (remaining <= 0 || !sumStudyTime(time)) return draft
  for (const [activity] of blocks) {
    const added = Math.min(remaining, time[activity])
    studyMs[activity] += added
    remaining -= added
  }
  return { ...draft, studyMs, session: { ...draft.session, minutes: wholeStudyMinutes(studyMs) } }
}

export function draftKey(session: Pick<Session, 'lessonId' | 'lessonVersion' | 'replaces'>) {
  return `${session.lessonId}:${session.lessonVersion}:${session.replaces ?? 'new'}`
}

export const localDraftKey = (key: string) => `nihongo-draft:${key}`
const kanaById = new Map(kanaItems.map(item => [item.id, item]))

export function readLocalDraft(key: string): StudyDraft | null {
  const saved = localStorage.getItem(localDraftKey(key))
  if (!saved) return null
  const data = JSON.parse(saved)
  // Before cross-device drafts, the stored value was the session itself.
  return data.session ? data : { session: data, kana: null, resume: { mode: 'log', check: 'kana' } }
}

export function migrationDrafts(): Record<string, StudyDraft> {
  const drafts: Record<string, StudyDraft> = {}
  for (const lesson of lessons) {
    const key = draftKey({ lessonId: lessonId(lesson.day), lessonVersion: lesson.version, replaces: null })
    const draft = readLocalDraft(key)
    if (draft) drafts[key] = draft
  }
  return drafts
}

export function validateDraft(key: string, draft: StudyDraft) {
  if (!draft || !draft.session || draftKey(draft.session) !== key || !['study', 'check', 'log'].includes(draft.resume?.mode)
    || !checkKinds.includes(draft.resume?.check)) throw new Error('Invalid study draft.')
  const { activity } = draft.resume
  if (activity !== undefined && activity !== 'review' && activity !== 'results' && !blocks.some(([key]) => key === activity)) {
    throw new Error('Invalid study activity.')
  }
  const session = draft.session
  const time = draft.studyMs
  if (time !== undefined && (!time || Object.keys(time).length !== blocks.length
    || !blocks.every(([activity]) => Number.isSafeInteger(time[activity]) && time[activity] >= 0)
    || sumStudyTime(time) > maxStudyMs)) throw new Error('Invalid tracked study time.')
  // A partial draft may have a blank date or unfinished conversation fields.
  validateProgress({
    ...emptyProgress,
    sessions: [{ ...session, date: session.date || '2000-01-01', replaces: null, conversation: null }],
  })
  const kana = draft.kana
  if (kana !== null && (!kana || !kanaSets.includes(kana.set) || !Array.isArray(kana.deck)
    || (kana.id !== undefined && (typeof kana.id !== 'string' || !/^kana-[a-f0-9-]{36}$/.test(kana.id)))
    || !Array.isArray(kana.responses) || !Number.isInteger(kana.cursor) || kana.cursor < 0
    || kana.deck.length < 1 || kana.deck.length > 46 || kana.cursor > kana.deck.length
    || kana.responses.length < kana.cursor || kana.responses.length > Math.min(kana.cursor + 1, kana.deck.length)
    || !kana.deck.every((entry, index) => {
      const item = entry && kanaById.get(entry.id)
      return item && Array.isArray(entry.choices) && entry.choices.length === 5 && new Set(entry.choices).size === 5
        && entry.choices.includes(item.reading) && entry.choices.every(choice => typeof choice === 'string')
        && (index >= kana.responses.length || entry.choices.includes(kana.responses[index]))
    }))) {
    throw new Error('Invalid kana check draft.')
  }
  return draft
}
