import { mathsProblems, mathsWritingPrompts, type MathsProblem, type MathsWritingPrompt } from '../content/maths.ts'
import { mergeStudyTimeEntries, validStudyTimeEntry, type StudyTimeEntry } from './draft.ts'
import { checkMathsEquation } from './maths-equations.ts'

export type MathsAttempt = {
  id: string; problemId: string; version: 1; at: string; response: number | string | null; usedHint: boolean
}
export type MathsStorySet = {
  id: string; promptId: MathsWritingPrompt; at: string; stories: [string, string, string]
}
export type MathsProgress = { version: 1; attempts: MathsAttempt[]; time: StudyTimeEntry[]; storySets?: MathsStorySet[] }
export const emptyMaths: MathsProgress = { version: 1, attempts: [], time: [] }
export const mathsStoryLimit = 600

const validId = (value: string) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)
const validTimestamp = (value: string) => typeof value === 'string' &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value

export function correctMathsAnswer(problem: MathsProblem, response: MathsAttempt['response']) {
  return problem.kind === 'equation'
    ? typeof response === 'string' && checkMathsEquation(response, problem.answer, problem.variables) === 'correct'
    : response === problem.answer
}

function validAttempt(attempt: MathsAttempt) {
  const problem = mathsProblems.get(attempt?.problemId)
  if (!problem || attempt.version !== 1 || !validId(attempt.id) || !validTimestamp(attempt.at) || typeof attempt.usedHint !== 'boolean') return false
  const response = attempt.response
  if (response === null) return true
  if (problem.kind === 'equation') {
    if (typeof response !== 'string' || response.length > 100) return false
    const result = checkMathsEquation(response, problem.answer, problem.variables)
    return result === 'correct' || result === 'incorrect'
  }
  return typeof response === 'number' && Number.isSafeInteger(response) && response >= 0 &&
    response < (problem.kind === 'choice' ? problem.choices.length : 1_000_000)
}

export function validMathsStories(stories: readonly string[]) {
  return Array.isArray(stories) && stories.length === 3 &&
    stories.every(story => typeof story === 'string' && story.trim() && story.length <= mathsStoryLimit) &&
    new Set(stories.map(story => story.toLowerCase().trim().replace(/\s+/g, ' '))).size === stories.length
}

function validStorySet(set: MathsStorySet) {
  return !!set && validId(set.id) && validTimestamp(set.at) &&
    mathsWritingPrompts.some(prompt => prompt.id === set.promptId) && validMathsStories(set.stories)
}

export function validateMaths(value: unknown): MathsProgress {
  const progress = value as MathsProgress
  const validEntries = <T extends { id: string }>(entries: T[], valid: (entry: T) => boolean) =>
    Array.isArray(entries) && entries.every(valid) && new Set(entries.map(entry => entry.id)).size === entries.length
  if (progress?.version !== 1 || !validEntries(progress.attempts, validAttempt) || !validEntries(progress.time, validStudyTimeEntry) ||
    (progress.storySets !== undefined && !validEntries(progress.storySets, validStorySet))) {
    throw new Error('Invalid maths progress.')
  }
  return progress
}

export function recordMathsAttempt(progress: MathsProgress, attempt: MathsAttempt): MathsProgress {
  if (progress.attempts.some(previous => previous.id === attempt.id)) return progress
  if (!validAttempt(attempt)) throw new Error('This maths answer could not be saved.')
  return { ...progress, attempts: [...progress.attempts, attempt] }
}

export function recordMathsTime(progress: MathsProgress, entries: StudyTimeEntry[]): MathsProgress {
  const time = mergeStudyTimeEntries(progress.time, entries)
  return time === progress.time ? progress : { ...progress, time }
}

export function saveMathsStorySet(progress: MathsProgress, set: MathsStorySet): MathsProgress {
  const storySets = progress.storySets ?? []
  if (storySets.some(previous => previous.id === set.id)) return progress
  if (!validStorySet(set)) throw new Error('Write three different stories before saving.')
  return { ...progress, storySets: [...storySets, set] }
}

export function latestMathsAttempts(attempts: MathsAttempt[]) {
  const latest = new Map<string, MathsAttempt>()
  for (const attempt of attempts) {
    const previous = latest.get(attempt.problemId)
    if (!previous || attempt.at >= previous.at) latest.set(attempt.problemId, attempt)
  }
  return latest
}
