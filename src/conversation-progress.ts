import { baselineClues, conversationClues, followUpClues, type ConversationFocus } from '../content/conversation.ts'
import { maxStudyMs } from './draft.ts'
import { addDays, jstDate, validDate, type Score } from './progress.ts'

export const studyLengths = [15, 30, 45, 60] as const
export const encounterDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export const encounterRoles = ['coach', 'teammate', 'parent', 'friend'] as const
export const encounterHelp = ['on my own', 'with a cue or repetition', 'with translation', 'didn’t get to speak'] as const
export const conversationFocuses = ['listening', 'speaking', 'clarification'] as const

type Settings = {
  minutes: typeof studyLengths[number] | null
  days: (typeof encounterDays[number])[]
  missionDate: string | null
}
export type ConversationAnswer =
  | { kind: 'choice'; option: number | null }
  | { kind: 'speaking'; score: Score | null; source: 'self' | 'partner' }
export type ConversationAttempt = {
  id: string
  clueId: string
  version: 1
  at: string
  help: 'none' | 'hint' | 'model'
  natural: number
  slow: number
  reviewOf?: string
  answer: ConversationAnswer
}
export type ConversationReflection = {
  id: string
  at: string
  date: string
  role: typeof encounterRoles[number]
  support: typeof encounterHelp[number]
  understood: string
  gap: string
  focus: ConversationFocus
}
export type ConversationTime = { id: string; date: string; ms: number }
export type ConversationStudy = {
  version: 1
  settings: Settings
  attempts: ConversationAttempt[]
  reflections: ConversationReflection[]
  time: ConversationTime[]
}

export const emptyConversation: ConversationStudy = {
  version: 1, settings: { minutes: null, days: [], missionDate: null }, attempts: [], reflections: [], time: [],
}
const idPattern = /^[a-f0-9-]{36}$/
const isId = (value: unknown): value is string => typeof value === 'string' && idPattern.test(value)
const isTimestamp = (value: unknown): value is string => typeof value === 'string' &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
const isDate = (value: unknown): value is string => typeof value === 'string' && validDate(value)

function validAttempt(attempt: ConversationAttempt) {
  const clue = conversationClues.get(attempt?.clueId)
  if (!clue || attempt.version !== 1 || !isId(attempt.id) || !isTimestamp(attempt.at) ||
    !['none', 'hint', 'model'].includes(attempt.help) ||
    ![attempt.natural, attempt.slow].every(count => Number.isInteger(count) && count >= 0 && count <= 100)) return false
  const review = Object.values(followUpClues).some(entry => entry.id === clue.id)
  if (review ? !(attempt.reviewOf === 'baseline' || isId(attempt.reviewOf)) : attempt.reviewOf !== undefined) return false
  if ((clue.kind === 'kana' || !clue.japanese) && (attempt.natural || attempt.slow)) return false
  const answer = attempt.answer
  if (clue.kind === 'speaking') return answer?.kind === 'speaking' && ['self', 'partner'].includes(answer.source) &&
    (answer.score === null || (Number.isInteger(answer.score) && answer.score >= 0 && answer.score <= 4 &&
      (answer.score < 3 || attempt.help === 'none') && (!clue.japanese || attempt.natural + attempt.slow > 0)))
  return answer?.kind === 'choice' && attempt.help !== 'model' &&
    (answer.option === null || (Number.isInteger(answer.option) && answer.option >= 0 && answer.option < clue.choices.length &&
      (clue.kind !== 'listening' || attempt.natural + attempt.slow > 0)))
}

function validReflection(reflection: ConversationReflection) {
  return reflection && isId(reflection.id) && isTimestamp(reflection.at) && isDate(reflection.date) &&
    reflection.date <= jstDate(new Date(reflection.at)) && encounterRoles.includes(reflection.role) &&
    encounterHelp.includes(reflection.support) && conversationFocuses.includes(reflection.focus) &&
    [reflection.understood, reflection.gap].every(field => typeof field === 'string' && field.length <= 600) &&
    Boolean(reflection.understood.trim() || reflection.gap.trim())
}

function validTime(entry: ConversationTime) {
  return entry && isId(entry.id) && isDate(entry.date) && Number.isSafeInteger(entry.ms) && entry.ms > 0 && entry.ms <= maxStudyMs
}

function validSettings(settings: Settings) {
  return settings && (settings.minutes === null || studyLengths.includes(settings.minutes)) &&
    Array.isArray(settings.days) && settings.days.every(day => encounterDays.includes(day)) &&
    settings.days.length === new Set(settings.days).size && (settings.missionDate === null || isDate(settings.missionDate))
}

export function validateConversation(value: unknown): ConversationStudy {
  const study = value as ConversationStudy
  const unique = <T extends { id: string }>(entries: T[], check: (entry: T) => boolean) =>
    Array.isArray(entries) && entries.every(check) && new Set(entries.map(entry => entry.id)).size === entries.length
  if (!study || study.version !== 1 || !validSettings(study.settings) ||
    !unique(study.attempts, validAttempt) || !unique(study.reflections, validReflection) || !unique(study.time, validTime)) {
    throw new Error('Invalid conversation study records.')
  }
  return study
}

export function setConversationPlan(study: ConversationStudy, patch: Partial<Settings>) {
  const settings = { ...study.settings, ...patch }
  if (!validSettings(settings)) throw new Error('Invalid study length or encounter date.')
  return { ...study, settings }
}

export function independentConversation(attempt: ConversationAttempt) {
  if (attempt.help !== 'none' || attempt.slow || attempt.natural > 1) return false
  return attempt.answer.kind === 'choice' ? attempt.answer.option === 0
    : attempt.answer.source === 'partner' && (attempt.answer.score ?? 0) >= 3
}

export function latestConversationReview(study: ConversationStudy) {
  const reflection = study.reflections.reduce<ConversationReflection | undefined>((latest, entry) =>
    !latest || entry.date > latest.date || (entry.date === latest.date && entry.at > latest.at) ? entry : latest, undefined)
  const baseline = baselineClues.map(clue => study.attempts.find(attempt => attempt.clueId === clue.id))
  if (!reflection && baseline.some(attempt => !attempt)) return null

  const trigger = reflection?.id ?? 'baseline'
  const contrast = baseline.find(attempt => attempt?.clueId === 'start-contrast')
  const listeningGap = baseline.slice(0, 3).some(attempt => attempt?.answer.kind === 'choice' &&
    attempt.answer.option !== null && !independentConversation(attempt))
  const focus = reflection?.focus ?? (contrast?.answer.kind === 'choice' && contrast.answer.option !== null && !independentConversation(contrast)
    ? 'clarification' : listeningGap ? 'listening' : 'speaking')
  const attempts = study.attempts.filter(attempt => attempt.reviewOf === trigger)
  const intervals = [1, 3, 7]
  let streak = 0
  for (const attempt of attempts) streak = independentConversation(attempt) ? streak + 1 : 0
  const latestAttempt = attempts.at(-1)
  const date = latestAttempt ? jstDate(new Date(latestAttempt.at)) : reflection?.date ?? jstDate(new Date(baseline.at(-1)!.at))
  return { trigger, focus, clue: followUpClues[focus], date: addDays(date, intervals[Math.min(streak, intervals.length - 1)]) }
}

export function recordConversationAttempt(study: ConversationStudy, attempt: ConversationAttempt): ConversationStudy {
  if (study.attempts.some(entry => entry.id === attempt.id)) return study
  if (!validAttempt(attempt)) throw new Error('Could not save this attempt.')
  if (attempt.reviewOf) {
    const review = latestConversationReview(study)
    if (!review || review.trigger !== attempt.reviewOf || review.clue.id !== attempt.clueId ||
      jstDate(new Date(attempt.at)) < review.date) throw new Error('This review changed on another device. Reopen today’s lesson.')
  } else if (study.attempts.some(entry => entry.clueId === attempt.clueId)) {
    throw new Error('This attempt was already saved on another device. Continue with the next one.')
  }
  return { ...study, attempts: [...study.attempts, attempt] }
}

export function recordConversationReflection(study: ConversationStudy, reflection: ConversationReflection): ConversationStudy {
  if (study.reflections.some(entry => entry.id === reflection.id)) return study
  if (!validReflection(reflection)) throw new Error('Enter a valid date and a short note about the conversation.')
  return { ...study, reflections: [...study.reflections, reflection] }
}

export function recordConversationTime(study: ConversationStudy, entries: ConversationTime[]): ConversationStudy {
  const time = study.time.slice()
  const existing = new Set(time.map(entry => entry.id))
  for (const entry of entries) {
    if (existing.has(entry.id)) continue
    if (!validTime(entry)) throw new Error('Could not sync study time.')
    time.push(entry)
    existing.add(entry.id)
  }
  return time.length === study.time.length ? study : { ...study, time }
}
