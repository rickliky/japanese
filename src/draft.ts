import { blocks, type Activity } from '../content/curriculum.ts'
import { kanaItems } from '../content/kana.ts'
import { lessonId, lessons } from '../content/lessons.ts'
import { emptyProgress, validateProgress, type Session } from './progress.ts'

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
