import Ajv from 'ajv'
import { blocks, type Activity } from '../content/curriculum.ts'
import schema from '../schemas/progress-v1.json' with { type: 'json' }

export type Skill = 'kana' | 'vocabulary' | 'grammar' | 'reading' | 'listening' | 'speaking' | 'pronunciation' | 'interview'
export type Assistance = 'none' | 'some' | 'substantial' | 'revealed'
export type Source = 'browser-quiz' | 'self-report' | 'native-feedback' | 'assessable-audio' | 'ai-text'
export type Score = 0 | 1 | 2 | 3 | 4

export type Check = {
  itemId: string
  kanaRun?: { id: string; scope: 'lesson' | 'reference' }
  skill: Skill
  mode: 'recognition' | 'recall' | 'application'
  assistance: Assistance
  source: Source
  response?: string
  plays?: number
  furigana?: boolean
  notes?: string
} & ({ correct: boolean; score?: never } | { score: Score; correct?: never })

type Revision = { id: string; replaces: string | null; createdAt: string }
export type Plan = Revision & { startDate: string | null; interviewDate: string | null }
export type Session = Revision & {
  date: string
  lessonId: string
  lessonVersion: number
  rubricVersion: 1
  minutes: Record<Activity, number>
  completedActivities?: Activity[]
  introduced: string[]
  checks: Check[]
  notes: string
  interviewPractice: string | null
  introSeconds: number | null
  conversation: {
    partner: 'native' | 'ai' | 'self'
    minutes: number
    assistance: Exclude<Assistance, 'revealed'>
    feedback: string
  } | null
}
export type Progress = { schemaVersion: 1; plans: Plan[]; sessions: Session[] }

export const emptyProgress: Progress = { schemaVersion: 1, plans: [], sessions: [] }
export const zeroMinutes = Object.fromEntries(blocks.map(([key]) => [key, 0])) as Record<Activity, number>

const validateSchema = new Ajv({ ownProperties: true, strictRequired: false }).compile<Progress>(schema)
export const maxImportBytes = 5 * 1024 * 1024

const jstFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })
const calendarFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const dayMs = 86_400_000
export function jstDate(date = new Date()) {
  const parts = Object.fromEntries(jstFormatter.formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}
export const daysBetween = (earlier: string, later: string) => (Date.parse(later) - Date.parse(earlier)) / dayMs
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10)
export const formatStudyDate = (date: string) => calendarFormatter.format(new Date(`${date}T00:00:00Z`))
export const totalMinutes = (minutes: Session['minutes']) => Object.values(minutes).reduce((sum, count) => sum + count, 0)

export function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date
}

function checkGraph<T extends Revision>(records: T[], label: string, sameKind: (child: T, parent: T) => boolean) {
  const byId = new Map(records.map(record => [record.id, record]))
  if (byId.size !== records.length) throw new Error(`Duplicate ${label} IDs in one file.`)
  const replaced = new Set<string>()
  for (const record of records) {
    const timestamp = new Date(record.createdAt)
    if (!Number.isFinite(+timestamp) || timestamp.toISOString().slice(0, 19) !== record.createdAt.slice(0, 19)) {
      throw new Error(`Invalid timestamp in ${label} ${record.id}.`)
    }
    if (record.replaces === null) continue
    const parent = byId.get(record.replaces)
    if (!parent || Date.parse(parent.createdAt) >= +timestamp || !sameKind(record, parent) || replaced.has(parent.id)) {
      throw new Error(`Conflicting or invalid ${label} revision: ${record.id}.`)
    }
    replaced.add(parent.id)
  }
}

export function validateProgress(data: unknown): Progress {
  if (!validateSchema(data)) {
    const error = validateSchema.errors?.[0]
    throw new Error(`Invalid progress file: ${error?.instancePath || 'document'} ${error?.message ?? 'does not match schema v1'}.`)
  }
  checkGraph(data.plans, 'plan', () => true)
  if (data.plans.filter(plan => plan.replaces === null).length > 1) throw new Error('Conflicting study plans. Choose one plan history before merging.')
  checkGraph(data.sessions, 'session', (child, parent) => child.lessonId === parent.lessonId && child.lessonVersion === parent.lessonVersion)

  for (const plan of data.plans) {
    if ([plan.startDate, plan.interviewDate].some(date => date !== null && !validDate(date))) {
      throw new Error(`Invalid JST calendar date in plan ${plan.id}.`)
    }
  }
  for (const session of data.sessions) {
    if (!validDate(session.date) || totalMinutes(session.minutes) > 1440) throw new Error(`Invalid date or study minutes in session ${session.id}.`)
    if (session.conversation && session.conversation.minutes > session.minutes.speaking) {
      throw new Error('Conversation minutes must fit within speaking minutes.')
    }
    if (session.introSeconds && session.interviewPractice !== 'intro') throw new Error('Introduction duration requires introduction practice.')
    for (const check of session.checks) {
      if (check.skill === 'pronunciation' && !['native-feedback', 'assessable-audio'].includes(check.source)) {
        throw new Error('Pronunciation needs native feedback or reviewed audio.')
      }
      if (['listening', 'speaking', 'pronunciation'].includes(check.skill) && check.source === 'ai-text') {
        throw new Error('Text feedback cannot assess listening, speaking or pronunciation.')
      }
      if (check.source === 'browser-quiz' && (check.score !== undefined || !['kana', 'reading', 'listening'].includes(check.skill))) {
        throw new Error('Browser checks only provide objective kana, reading, or listening results.')
      }
      if (check.kanaRun && (check.skill !== 'kana' || check.source !== 'browser-quiz' || check.mode !== 'recognition')) {
        throw new Error('Only browser kana recognition attempts can belong to a kana run.')
      }
      if (check.score !== undefined && check.score >= 3 && check.assistance !== 'none') {
        throw new Error('Independent rubric scores require no assistance.')
      }
    }
  }
  return data
}

export function parseProgress(text: string): Progress {
  if (new TextEncoder().encode(text).length > maxImportBytes) throw new Error('Progress file exceeds 5 MB.')
  return validateProgress(JSON.parse(text.trimStart()))
}

function stableJSON(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJSON).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => `${JSON.stringify(key)}:${stableJSON(entry)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function mergeRecords<T extends Revision>(saved: T[], incoming: T[], label: string): T[] {
  const byId = new Map(saved.map(record => [record.id, record]))
  for (const record of incoming) {
    const previous = byId.get(record.id)
    if (previous && stableJSON(previous) !== stableJSON(record)) throw new Error(`Conflicting ${label} ID: ${record.id}. No records were changed.`)
    byId.set(record.id, previous ?? record)
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
}

export function mergeProgress(saved: Progress, incoming: Progress): Progress {
  const merged = validateProgress({
    schemaVersion: 1,
    plans: mergeRecords(saved.plans, incoming.plans, 'plan'),
    sessions: mergeRecords(saved.sessions, incoming.sessions, 'session'),
  })
  if (new TextEncoder().encode(encodeProgress(merged)).length > maxImportBytes) {
    throw new Error('The merged export would exceed the 5 MB progress limit.')
  }
  return merged
}

export function currentRecords<T extends Revision>(records: T[]) {
  const superseded = new Set(records.map(record => record.replaces))
  return records.filter(record => !superseded.has(record.id))
}

export function encodeProgress(progress: Progress) {
  return `${JSON.stringify(progress, null, 2)}\n`
}
