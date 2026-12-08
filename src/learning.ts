import { checkpoints, skillLabels } from '../content/curriculum.ts'
import { kanaItems, kanaRows } from '../content/kana.ts'
import { grammarId, lessonId, lessons, type Lesson } from '../content/lessons.ts'
import { addDays, currentRecords, daysBetween, totalMinutes, type Check, type Progress, type Session, type Skill } from './progress.ts'

export const kanaFor = (lesson: Lesson) => lesson.kanaRows.flatMap(index => kanaRows[index].hiragana)
export const quizId = (lesson: Lesson, skill: 'reading' | 'listening' | 'speaking' | 'pronunciation') => `${skill}-${lessonId(lesson.day)}`

export function introducedBy(lesson: Lesson) {
  return [...kanaFor(lesson).map(item => item.id), ...lesson.vocabulary.map(([id]) => id), grammarId(lesson.day)]
}

export const reviewItems = new Map<string, {
  skill: 'kana' | 'vocabulary' | 'grammar'
  prompt: string
  answer: string
  japanesePrompt?: boolean
  japaneseAnswer?: boolean
}>([
  ...kanaItems.map(item => [item.id, { skill: 'kana' as const, prompt: item.glyph, answer: item.reading, japanesePrompt: true }] as const),
  ...lessons.flatMap(lesson => lesson.vocabulary.map(([id, jp, , en]) => [id, { skill: 'vocabulary' as const, prompt: en, answer: jp, japaneseAnswer: true }] as const)),
  ...lessons.map(lesson => [grammarId(lesson.day), { skill: 'grammar' as const, prompt: lesson.grammar.prompt, answer: lesson.grammar.answer[0], japaneseAnswer: true }] as const),
])

export const independent = (check: Check) => check.assistance === 'none' && (check.correct ?? check.score >= 3)
const intervals = [1, 2, 3, 7, 16, 30]

type ItemHistory = { introduced: string; checked: Map<string, Check>; verifiedKana?: string | null }

export function reviewState(sessions: Session[]) {
  const history = new Map<string, ItemHistory>()
  const getItem = (id: string, date: string) => {
    const item: ItemHistory = history.get(id) ?? { introduced: date, checked: new Map<string, Check>() }
    history.set(id, item)
    return item
  }
  for (const session of sessions) {
    for (const id of session.introduced) {
      if (reviewItems.has(id)) getItem(id, session.date)
    }
    for (const check of session.checks) {
      if (reviewItems.get(check.itemId)?.skill !== check.skill) continue
      const item = getItem(check.itemId, session.date)
      item.checked.set(session.date, check)
      if (check.skill === 'kana' && check.source === 'browser-quiz') {
        item.verifiedKana = independent(check) ? session.date : null
      }
    }
  }
  return [...history.entries()].map(([id, item]) => {
    let step = 0
    let due = addDays(item.introduced, intervals[0])
    let streak = 0
    const checks = [...item.checked]
    for (const [date, check] of checks) {
      if (!independent(check)) {
        step = 0
        due = addDays(date, intervals[0])
        streak = 0
      } else if (date >= due) {
        step = Math.min(step + 1, intervals.length - 1)
        due = addDays(date, intervals[step])
        streak++
      }
    }
    const latest = checks.at(-1)
    const applications = checks.filter(([, check]) => check.mode === 'application' && independent(check))
    const mastered = Boolean(latest && independent(latest[1]) && applications.length >= 2 &&
      applications.some(([date, check], index) => index > 0 && check.score === 4 && daysBetween(item.introduced, date) >= 3))
    const active = Boolean(latest && independent(latest[1]) && latest[1].mode !== 'recognition')
    const recognized = item.verifiedKana || (latest && independent(latest[1]))
    const stage = mastered ? 5 : active ? 4 : recognized ? 2 : 1
    return { id, introduced: item.introduced, due, streak, latest, mastered, active, stage, verifiedKana: item.verifiedKana ?? null }
  }).sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id))
}

// Start date is an adherence baseline; lesson progression remains evidence-based.
export function lessonResult(lesson: Lesson, sessions: Session[]) {
  const candidates = sessions.filter(session => session.lessonId === lessonId(lesson.day) && session.lessonVersion === lesson.version)
  const expected = kanaFor(lesson).map(item => item.id)
  const trials = candidates.map(session => new Map(session.checks
    .filter(check => check.source === 'browser-quiz')
    .map(check => [check.itemId, check])))
  const fullKana = trials.map(checks => expected.map(id => checks.get(id)))
    .filter(checks => checks.every(check => check?.skill === 'kana'))
  const latestKana = fullKana.at(-1)
  const kanaRatio = latestKana ? latestKana.filter(check => check && independent(check)).length / expected.length : null
  const kanaPassed = fullKana.some(checks => checks.filter(check => check && independent(check)).length / expected.length >= 0.8)
  const readingPassed = trials.some(checks => checks.get(quizId(lesson, 'reading'))?.correct === true)
  const allChecks = candidates.flatMap(session => session.checks)
  const heard = allChecks.some(check => check.itemId === quizId(lesson, 'listening') && (check.correct === true || (check.score ?? 0) >= 2))
  const spoken = allChecks.some(check => check.itemId === quizId(lesson, 'speaking') && (check.score ?? 0) >= 2)
  const complete = kanaPassed && readingPassed && heard && spoken
  let nextAction = 'Complete the kana and reading checks.'
  if (complete) nextAction = 'Core checks met. Continue spaced review.'
  else if (kanaRatio !== null && kanaRatio < 0.6) nextAction = 'Reteach the missed kana and retest.'
  else if (kanaRatio !== null && !kanaPassed) nextAction = 'Review missed kana, then retest.'
  else if (kanaPassed && readingPassed) nextAction = 'Collect listening and speaking evidence before advancing.'
  return { complete, kanaRatio, readingPassed, heard, spoken, nextAction }
}

export function deriveState(progress: Progress, today: string) {
  const plan = currentRecords(progress.plans)[0] ?? null
  const sessions = currentRecords(progress.sessions).filter(record => record.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
  const planDays = plan?.startDate ? Math.max(0, Math.min(84, daysBetween(plan.startDate, today) + 1)) : null
  const plannedMinutes = planDays === null ? null : planDays * 60
  const startDate = plan?.startDate
  const actualMinutes = startDate
    ? sessions.filter(session => session.date >= startDate && session.date < addDays(startDate, 84))
      .reduce((sum, session) => sum + totalMinutes(session.minutes), 0)
    : null
  const adherence = plannedMinutes && actualMinutes !== null ? actualMinutes / plannedMinutes : null
  const statuses = lessons.map(lesson => lessonResult(lesson, sessions))
  const nextLesson = lessons.find((_, index) => !statuses[index].complete)
  const items = reviewState(sessions)
  const interview = new Set(sessions.flatMap(session => session.interviewPractice ? [session.interviewPractice] : []))
  const skills = Object.fromEntries(Object.keys(skillLabels).map(skill => {
    const samples = sessions.flatMap(session => session.checks.filter(check => check.skill === skill)
      .map(check => ({ check, date: session.date, lessonId: session.lessonId, lessonVersion: session.lessonVersion, rubricVersion: session.rubricVersion })))
    const latest = samples.at(-1) ?? null
    return [skill, latest]
  })) as Record<Skill, { check: Check; date: string; lessonId: string; lessonVersion: number; rubricVersion: number } | null>
  const native = sessions.filter(session => session.conversation?.partner === 'native')
  const conversations = sessions.filter(session => session.conversation !== null)
  const verified = (script: string) => items.filter(item => item.id.startsWith(`${script}-`) && item.verifiedKana).length
  const count = (skill: Skill, filter = (_item: typeof items[number]) => true) =>
    items.filter(item => reviewItems.get(item.id)?.skill === skill && filter(item)).length
  const independentlyAnswered = new Set(sessions.flatMap(session => session.checks)
    .filter(check => check.skill === 'interview' && independent(check)).map(check => check.itemId))
  const checkpoint = checkpoints.findLast(entry => entry.week * 7 <= (planDays ?? 0)) ?? null
  const baseline = {
    hiragana: verified('hiragana'),
    katakana: verified('katakana'),
    vocabulary: count('vocabulary'),
    grammar: count('grammar'),
    native: native.length,
    interview: interview.size,
    conversationMinutes: Math.max(0, ...conversations.map(session => session.conversation!.minutes)),
    introSeconds: Math.max(0, ...sessions.map(session => session.introSeconds ?? 0)),
  }
  const latestEvidenceDate = sessions.findLast(session => session.checks.length || session.conversation || session.interviewPractice || session.introduced.length)?.date ?? null
  const latestDate = (dates: (string | null)[]) => dates.filter(Boolean).sort().at(-1) ?? null
  const baselineDates = {
    hiragana: latestDate(items.filter(item => item.id.startsWith('hiragana-')).map(item => item.verifiedKana)),
    katakana: latestDate(items.filter(item => item.id.startsWith('katakana-')).map(item => item.verifiedKana)),
    vocabulary: latestDate(items.filter(item => reviewItems.get(item.id)?.skill === 'vocabulary').map(item => item.introduced)),
    grammar: latestDate(items.filter(item => reviewItems.get(item.id)?.skill === 'grammar').map(item => item.introduced)),
    native: native.at(-1)?.date ?? null,
    interview: sessions.findLast(session => session.interviewPractice)?.date ?? null,
    conversationMinutes: conversations.findLast(session => session.conversation?.minutes === baseline.conversationMinutes)?.date ?? null,
    introSeconds: sessions.findLast(session => session.introSeconds === baseline.introSeconds)?.date ?? null,
  }
  return {
    schemaVersion: 1,
    timezone: 'Asia/Tokyo',
    asOf: today,
    plan,
    plannedMinutes,
    actualMinutes,
    adherence,
    adherenceStatus: adherence === null ? 'Not assessed' : adherence >= 0.9 ? 'On track' : adherence >= 0.75 ? 'Needs attention' : 'Behind',
    studyMinutes: sessions.reduce((sum, session) => sum + totalMinutes(session.minutes), 0),
    completedLessons: statuses.filter(status => status.complete).length,
    nextLessonId: nextLesson ? lessonId(nextLesson.day) : null,
    nextAction: nextLesson ? statuses[nextLesson.day - 1].nextAction : 'Review any due items and use your recent results to plan the next lesson.',
    statuses,
    reviews: items.filter(item => item.due <= today),
    items,
    skills,
    baseline,
    baselineDates,
    checkpoint,
    latestEvidenceDate,
    activeVocabulary: count('vocabulary', item => item.active),
    masteredVocabulary: count('vocabulary', item => item.mastered),
    masteredGrammar: count('grammar', item => item.mastered),
    independentlyAnswered: [...independentlyAnswered].sort(),
    lastSession: sessions.at(-1) ?? null,
  }
}

export function shuffled<T>(items: readonly T[]) {
  const result = [...items]
  for (let cursor = result.length - 1; cursor > 0; cursor--) {
    const swap = Math.floor(Math.random() * (cursor + 1))
    ;[result[cursor], result[swap]] = [result[swap], result[cursor]]
  }
  return result
}
