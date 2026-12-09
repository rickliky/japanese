import { mathsProblems } from '../content/maths.ts'
import { mergeStudyTimeEntries, validStudyTimeEntry, type StudyTimeEntry } from './draft.ts'

export type MathsAttempt = {
  id: string; problemId: string; version: 1; at: string; response: number | null; usedHint: boolean
}
export type MathsProgress = { version: 1; attempts: MathsAttempt[]; time: StudyTimeEntry[] }
export const emptyMaths: MathsProgress = { version: 1, attempts: [], time: [] }

function validAttempt(attempt: MathsAttempt) {
  const problem = mathsProblems.get(attempt?.problemId)
  return !!problem && attempt.version === 1 && typeof attempt.id === 'string' && /^[a-f0-9-]{36}$/.test(attempt.id) &&
    typeof attempt.at === 'string' && Number.isFinite(Date.parse(attempt.at)) && new Date(attempt.at).toISOString() === attempt.at &&
    typeof attempt.usedHint === 'boolean' && (attempt.response === null || (
      Number.isSafeInteger(attempt.response) && attempt.response >= 0 &&
      attempt.response < (problem.kind === 'choice' ? problem.choices.length : 1_000_000)
    ))
}

export function validateMaths(value: unknown): MathsProgress {
  const progress = value as MathsProgress
  const validEntries = <T extends { id: string }>(entries: T[], valid: (entry: T) => boolean) =>
    Array.isArray(entries) && entries.every(valid) && new Set(entries.map(entry => entry.id)).size === entries.length
  if (progress?.version !== 1 || !validEntries(progress.attempts, validAttempt) || !validEntries(progress.time, validStudyTimeEntry)) {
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

export function latestMathsAttempts(attempts: MathsAttempt[]) {
  const latest = new Map<string, MathsAttempt>()
  for (const attempt of attempts) {
    const previous = latest.get(attempt.problemId)
    if (!previous || attempt.at >= previous.at) latest.set(attempt.problemId, attempt)
  }
  return latest
}
