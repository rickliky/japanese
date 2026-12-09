import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { conversationAudio } from '../content/conversation.ts'
import { festivalClues } from '../content/festival.ts'
import { kanaItems } from '../content/kana.ts'
import { grammarId, japaneseText, lessonId, lessons } from '../content/lessons.ts'
import { mathsMissions, mathsWritingPrompts } from '../content/maths.ts'
import { deriveState, introducedBy, kanaFor, quizId } from '../src/learning.ts'
import { addStudyTime, draftKey, draftStudyTime, validateDraft, type StudyDraft } from '../src/draft.ts'
import { emptyConversation, latestConversationReview, recordConversationAttempt, recordConversationReflection, validateConversation,
  type ConversationAttempt } from '../src/conversation-progress.ts'
import { emptyFestival, ensureFestivalPlayer, recordFestivalAttempt, startFestivalRound, validateFestival, type FestivalAttempt } from '../src/festival-progress.ts'
import { checkMathsEquation } from '../src/maths-equations.ts'
import { emptyMaths, recordMathsAttempt, saveMathsStorySet, validateMaths, type MathsAttempt, type MathsStorySet } from '../src/maths-progress.ts'
import {
  addDays, emptyProgress, encodeProgress, jstDate, mergeProgress, parseProgress, validDate, validateProgress, zeroMinutes, type Check, type Progress, type Session,
} from '../src/progress.ts'
import { changeDraft, emptyWorkspace, finishDraft, migrateWorkspace, readWorkspace } from '../src/sync.ts'
import clips from '../content/study-audio.json' with { type: 'json' }

const date = '2026-12-08'
const makeSession = (offset: number, fields: Partial<Session> = {}): Session => {
  const day = addDays(date, offset)
  return {
    id: `test-session-${offset}`, replaces: null, createdAt: `${day}T09:00:00.000Z`, date: day,
    lessonId: 'day-001', lessonVersion: 1, rubricVersion: 1,
    minutes: { ...zeroMinutes }, introduced: [], checks: [], notes: '',
    interviewPractice: null, introSeconds: null, conversation: null, ...fields,
  }
}
const data = (...sessions: Session[]): Progress => ({ ...emptyProgress, sessions })
const kanaCheck = (itemId: string, correct: boolean): Check => ({
  itemId, skill: 'kana', correct, mode: 'recognition', source: 'browser-quiz', assistance: 'none',
})

test('maths equation writing accepts equivalent relationships and preserves old and new evidence', () => {
  for (const problem of mathsMissions.flatMap(mission => mission.problems)) {
    if (problem.kind === 'equation') assert.equal(checkMathsEquation(problem.answer, problem.answer, problem.variables), 'correct', problem.id)
  }
  assert.equal(checkMathsEquation('48 = p + (1/3)p', 'p+p/3=48', 'p'), 'correct')
  assert.equal(checkMathsEquation('4p = 144', 'p+p/3=48', 'p'), 'correct')
  assert.equal(checkMathsEquation('p/3 = 48 − p', 'p+p/3=48', 'p'), 'correct')
  assert.equal(checkMathsEquation('p = 36', 'p+p/3=48', 'p'), 'solved')
  assert.equal(checkMathsEquation('p + p/3 = 48.1', 'p+p/3=48', 'p'), 'incorrect')
  assert.equal(checkMathsEquation('p = p', 'p+p/3=48', 'p'), 'incorrect')
  assert.equal(checkMathsEquation('p − 25%p = s', 's=0.75*p', 'ps'), 'correct')
  assert.equal(checkMathsEquation('b = v + 8', 'b-8=v', 'bv'), 'correct')
  assert.equal(checkMathsEquation('0.8p = 2,400', 'p-0.2*p=2400', 'p'), 'correct')
  for (const invalid of ['p^2=48', 'p*p=48', 'p/p=48', 'p/0=48', 'q+p/3=48', 'p+p/3=4 8', 'p+']) {
    assert.equal(checkMathsEquation(invalid, 'p+p/3=48', 'p'), 'invalid', invalid)
  }

  const at = '2026-12-08T03:00:00.000Z'
  const original = recordMathsAttempt(emptyMaths, {
    id: '4818866e-59e6-4d7a-928c-c44c0eeb0f8a', version: 1, at, problemId: 'parts-seats', response: 1, usedHint: false,
  })
  assert.equal(validateMaths(original), original)
  const newer: MathsAttempt = {
    id: '12b9867d-9010-44de-a227-f8b6114b3599', version: 1, at,
    problemId: 'related-practice', response: '48 = p + p / 3', usedHint: false,
  }
  const updated = recordMathsAttempt(original, newer)
  assert.equal(recordMathsAttempt(updated, newer), updated)
  assert.throws(() => recordMathsAttempt(original, { ...newer, response: 'p/p=48' }), /could not be saved/)
  assert.deepEqual(mathsWritingPrompts.map(prompt => prompt.id), ['two-payments', 'sale-price', 'monthly-budget', 'journey-legs'])
  const stories: MathsStorySet = {
    id: '46e96126-0ddc-4bde-8e32-d5d51c17799d', at, promptId: 'sale-price',
    stories: ['A ¥500 shirt is 10% off. Find the new price.', 'A ¥100 ticket is 20% off. What do you pay?', 'A mug is 30% off. The original price was ¥600. Find the sale price.'],
  }
  assert.throws(() => saveMathsStorySet(updated, { ...stories, stories: ['Same', 'same', 'Same   '] }), /different stories/)
  const combined = saveMathsStorySet(updated, stories)
  assert.equal(saveMathsStorySet(combined, stories), combined)
  assert.equal(validateMaths(combined), combined)
})

test('content has both complete modern kana sets and publishes Days 1–3', () => {
  assert.equal(new Set(kanaItems.map(item => item.id)).size, 92)
  for (const script of ['hiragana', 'katakana']) assert.equal(kanaItems.filter(item => item.script === script).length, 46)
  assert.deepEqual(lessons.map(lesson => lessonId(lesson.day)), ['day-001', 'day-002', 'day-003'])
  assert.equal(new Set(lessons.flatMap(introducedBy)).size, 33)
  assert.equal(kanaFor(lessons[2]).map(item => item.glyph).join(''), 'さしすせそ')
})

test('kana share consistent speech and listening and answer models have two recordings', () => {
  const audio: Record<string, { natural: string; slow?: string }> = clips
  for (const item of kanaItems) {
    assert.ok(audio[item.glyph]?.natural, item.glyph)
    const matching = kanaItems.find(entry => entry.script === 'hiragana' && entry.reading === item.reading)!
    assert.equal(audio[item.glyph].natural, audio[matching.glyph].natural)
  }
  for (const lesson of lessons) {
    for (const japanese of [...lesson.vocabulary.map(([, jp]) => jp), ...lesson.phrases.map(([jp]) => jp)]) {
      assert.ok(audio[japaneseText(japanese)]?.natural, japanese)
    }
    const recordedModels = [lesson.listening.japanese, lesson.interviewModel[0], ...lesson.speakingModels.map(({ phrase }) => phrase[0])]
    for (const japanese of recordedModels) {
      const clip = audio[japaneseText(japanese)]
      assert.ok(clip?.natural && clip.slow, japanese)
      assert.notEqual(clip.natural, clip.slow)
    }
  }
  for (const clue of festivalClues.values()) {
    if (clue.skill === 'listening' || clue.skill === 'speaking') assert.ok(audio[clue.japanese]?.natural, clue.id)
    if (clue.skill === 'speaking') assert.ok(audio[clue.model]?.natural, clue.id)
  }
  for (const japanese of conversationAudio) {
    const clip = audio[japaneseText(japanese)]
    assert.ok(clip?.natural && clip.slow && clip.natural !== clip.slow, japanese)
  }
})

test('blank state has no assessed skills, start date or due review', () => {
  const blank = deriveState(emptyProgress, date)
  assert.equal(blank.studyMinutes, 0)
  assert.equal(blank.nextLessonId, 'day-001')
  assert.equal(blank.plan, null)
  assert.equal(blank.adherence, null)
  assert.equal(blank.skills.pronunciation, null)
  assert.equal(blank.statuses[0].scheduledDate, null)
  assert.equal(blank.statuses[0].marks.kana, 'unassessed')
  assert.deepEqual(blank.reviews, [])
  assert.equal(jstDate(new Date('2026-12-07T15:05:00Z')), date)
  assert.equal(validDate('2026-02-30'), false)
})

test('draft timing keeps partial minutes across activities and preserves prior manual time', () => {
  const original: StudyDraft = {
    session: makeSession(0, { minutes: { ...zeroMinutes, speaking: 5 } }),
    resume: { mode: 'study', check: 'kana' },
    kana: null,
  }
  const first = addStudyTime(original, { ...zeroMinutes, kana: 35_000 })
  const restored = validateDraft(draftKey(first.session), JSON.parse(JSON.stringify(first)))
  const second = addStudyTime(restored, { ...zeroMinutes, vocabulary: 30_000 })
  assert.deepEqual(second.session.minutes, { ...zeroMinutes, speaking: 5, kana: 1 })
  assert.deepEqual(draftStudyTime(second), { ...zeroMinutes, speaking: 300_000, kana: 35_000, vocabulary: 30_000 })
})

test('conversation study distinguishes skipped evidence and uses encounter gaps for delayed review', () => {
  assert.equal(latestConversationReview(emptyConversation), null)
  const skipped: ConversationAttempt = {
    id: crypto.randomUUID(), clueId: 'start-keyword', at: '2026-12-08T00:00:00.000Z', version: 1,
    help: 'none', natural: 0, slow: 0, answer: { kind: 'choice', option: null },
  }
  assert.throws(() => recordConversationAttempt(emptyConversation, { ...skipped, answer: { kind: 'choice', option: 0 } }), /Could not save/)
  const attempted = recordConversationAttempt(emptyConversation, skipped)
  assert.equal(latestConversationReview(attempted), null)
  const reflection = {
    id: crypto.randomUUID(), at: '2026-12-08T14:58:00.000Z', date, role: 'coach', support: 'with a cue or repetition',
    understood: 'Feedback about movement.', gap: 'Missed the day change.', focus: 'listening',
  } as const
  const reflected = recordConversationReflection(attempted, reflection)
  const review = latestConversationReview(reflected)!
  assert.equal(review.date, '2026-12-09')
  assert.equal(review.clue.id, 'review-change')
  const early: ConversationAttempt = { ...skipped, id: crypto.randomUUID(), clueId: review.clue.id,
    at: '2026-12-08T14:59:00.000Z', natural: 1, reviewOf: reflection.id, answer: { kind: 'choice', option: 0 } }
  assert.throws(() => recordConversationAttempt(reflected, early), /review changed/)
  const delayed = recordConversationAttempt(reflected, { ...early, at: '2026-12-08T15:00:00.000Z' })
  assert.equal(latestConversationReview(delayed)?.date, '2026-12-12')
  assert.deepEqual(validateConversation(JSON.parse(JSON.stringify(delayed))), delayed)
  assert.deepEqual(readWorkspace({ ...emptyWorkspace, conversationStudy: delayed }).conversationStudy, delayed)
})

test('festival missions adapt by skill on each player’s next JST day', () => {
  const ids = [crypto.randomUUID(), crypto.randomUUID()]
  let progress = ensureFestivalPlayer(ensureFestivalPlayer(emptyFestival, ids[0], 'Player One'), ids[1], 'Player Two')
  for (const id of ids) progress = startFestivalRound(progress, id, 0, date)
  const play = (playerIndex: number, dayIndex: number, at: string, answer: (clueId: string) => Omit<FestivalAttempt, 'id' | 'clueId' | 'at'>) => {
    for (const clueId of progress.players[playerIndex].rounds[dayIndex].deck) {
      const attempt = { ...answer(clueId), id: crypto.randomUUID(), clueId, at }
      progress = recordFestivalAttempt(progress, ids[playerIndex], dayIndex, attempt)
      assert.equal(recordFestivalAttempt(progress, ids[playerIndex], dayIndex, attempt), progress)
    }
  }
  const noHelp = { help: 'none', plays: 0, slow: false } as const
  // The last minute of Dec 8 in Japan is still Dec 8, but the next UTC
  // minute is already eligible for the Dec 9 mission.
  play(0, 0, '2026-12-08T14:59:00.000Z', clueId => {
    const skill = festivalClues.get(clueId)!.skill
    if (skill === 'speaking') return { ...noHelp, response: { type: 'speaking', score: 3, source: 'self' } }
    return { ...noHelp, plays: skill === 'listening' ? 2 : 0, response: { type: 'choice', option: 0 } }
  })
  play(1, 0, '2026-12-08T13:00:00.000Z', clueId => {
    const skill = festivalClues.get(clueId)!.skill
    if (skill === 'speaking') return { ...noHelp, response: { type: 'speaking', score: 3, source: 'partner' } }
    return { ...noHelp, plays: skill === 'listening' ? 1 : 0, response: { type: 'choice', option: skill === 'listening' ? 0 : null } }
  })
  assert.throws(() => startFestivalRound(progress, ids[0], 1, date), /next JST day/)
  for (const id of ids) progress = startFestivalRound(progress, id, 1, addDays(date, 1))
  const [one, two] = progress.players.map(player => player.rounds[1].deck)
  assert.ok(one.includes('stall-kata-ko') && one.includes('stall-coupon') && one.includes('stall-where-work') && one.includes('stall-say-origin'))
  assert.ok(two.includes('stall-i') && two.includes('stall-money') && two.includes('stall-visitor') && two.includes('stall-say-reason'))
  assert.deepEqual(validateFestival(JSON.parse(JSON.stringify(progress))), progress)
  assert.deepEqual(readWorkspace({ ...emptyWorkspace, festival: progress }).festival, progress)
})

test('first lesson advances on objective and oral evidence rather than minutes or page visits', () => {
  const lesson = lessons[0]
  const objective: Check[] = [
    ...kanaFor(lesson).map(item => kanaCheck(item.id, true)),
    { itemId: quizId(lesson, 'reading'), skill: 'reading', mode: 'recognition', correct: true, source: 'browser-quiz', assistance: 'none' },
  ]
  const written = makeSession(0, { minutes: { ...zeroMinutes, kana: 15 }, checks: objective })
  const afterWritten = deriveState(data(written), date)
  assert.equal(afterWritten.nextLessonId, 'day-001')
  assert.deepEqual(afterWritten.statuses[0].marks, { kana: 'met', reading: 'met', listening: 'unassessed', speaking: 'unassessed' })
  const oral = makeSession(1, { checks: [
    { itemId: quizId(lesson, 'listening'), skill: 'listening', mode: 'recognition', correct: true, source: 'browser-quiz', assistance: 'some', plays: 2 },
    { itemId: quizId(lesson, 'speaking'), skill: 'speaking', mode: 'application', score: 2, source: 'native-feedback', assistance: 'some' },
  ] })
  const result = deriveState(data(written, oral), addDays(date, 1))
  assert.equal(result.nextLessonId, 'day-002')
  assert.equal(result.baseline.hiragana, 5)
  assert.equal(result.skills.pronunciation, null)
  assert.equal(result.statuses[0].metCount, 4)
  assert.equal(result.statuses[0].finished, false)

  const plan = { id: 'test-plan', replaces: null, createdAt: '2026-12-08T00:00:00Z', startDate: date, interviewDate: null }
  const late = { ...oral, minutes: { ...zeroMinutes, listening: 20, speaking: 25 } }
  const makeDatePlan = (...sessions: Session[]) => ({ ...data(...sessions), plans: [plan] })
  const behind = deriveState(makeDatePlan(written), addDays(date, 1))
  assert.deepEqual(behind.statuses.map(status => status.schedule), ['past', 'today', 'upcoming'])
  assert.deepEqual(behind.statuses.map(status => status.scheduledDate), [date, addDays(date, 1), addDays(date, 2)])
  assert.equal(behind.statuses[0].finished, false)
  const finishedLate = deriveState(makeDatePlan(written, late), addDays(date, 1)).statuses[0]
  assert.equal(finishedLate.finished, true)
  assert.equal(finishedLate.finishedLate, true)
  assert.equal(finishedLate.scheduledMinutes, 15)
  assert.equal(finishedLate.studyMinutes, 60)
  const finishedOnTime = deriveState(makeDatePlan(written, { ...late, date }), addDays(date, 1)).statuses[0]
  assert.equal(finishedOnTime.finished, true)
  assert.equal(finishedOnTime.finishedLate, false)
  assert.equal(finishedOnTime.scheduledMinutes, 60)
})

test('the kana pass uses one taught run and preserves it after a failed retake', () => {
  const lesson = lessons[0]
  const expected = kanaFor(lesson)
  const run = (id: string, scope: 'lesson' | 'reference', wins: number[], items = expected): Check[] =>
    items.map((item, index) => ({ ...kanaCheck(item.id, wins.includes(index)), kanaRun: { id, scope } }))
  const records = [
    ...run('first', 'lesson', [0, 1, 2]),
    ...run('practice', 'reference', [0, 1, 2, 3, 4]),
    ...run('partial', 'lesson', [0, 1, 2, 3], expected.slice(0, 4)),
    ...run('mixed', 'lesson', [3, 4], expected.slice(3)),
  ]
  const result = (checks: Check[]) => deriveState(data(makeSession(0, { checks })), date).statuses[0]
  assert.equal(result(records).bestKana, 3)
  assert.equal(result(records).marks.kana, 'practice')
  const retried = [...records, ...run('pass', 'lesson', [0, 1, 2, 3]), ...run('later', 'lesson', [4])]
  assert.equal(result(retried).bestKana, 4)
  assert.equal(result(retried).marks.kana, 'met')
  assert.equal(deriveState(data(makeSession(0, { checks: retried })), date).unlockedThrough, 1)
})

test('review dates, misses and delayed transfer are evidence-driven', () => {
  const word = 'watashi'
  const success: Check = { itemId: word, skill: 'vocabulary', mode: 'application', score: 4, source: 'self-report', assistance: 'none' }
  const first = makeSession(0, { introduced: [word, grammarId(1)], checks: [success] })
  const dates = [1, 3, 6, 13, 29, 59]
  const reviews = dates.map(offset => makeSession(offset, { checks: [success] }))
  for (const [index, offset] of dates.entries()) {
    const before = deriveState(data(first, ...reviews.slice(0, index)), addDays(date, offset))
    assert.equal(before.reviews.find(item => item.id === word)?.due, addDays(date, offset))
    assert.equal(before.masteredVocabulary, offset > 3 ? 1 : 0)
  }
  const failure = makeSession(7, { checks: [{ ...success, score: 1, assistance: 'substantial' }] })
  const state = deriveState(data(first, ...reviews.slice(0, 3), failure), addDays(date, 7))
  assert.equal(state.items.find(item => item.id === word)?.due, addDays(date, 8))
  assert.equal(state.masteredVocabulary, 0)
})

test('idempotent import preserves old versions and rejects corruption and divergent revisions', () => {
  const original = makeSession(0, { notes: '練習してみました。', minutes: { ...zeroMinutes, kana: 7 } })
  const correction = makeSession(1, {
    replaces: original.id, date, notes: 'Corrected', minutes: { ...zeroMinutes, kana: 9 },
  })
  const roundTrip = parseProgress(encodeProgress(data(original, correction)))
  const merged = mergeProgress(data(original), roundTrip)
  assert.deepEqual(mergeProgress(merged, roundTrip), merged)
  assert.equal(deriveState(merged, date).studyMinutes, 9)
  assert.equal(merged.sessions[0].notes, '練習してみました。')
  assert.throws(() => mergeProgress(merged, data({ ...original, notes: 'conflict' })), /Conflicting session ID/)
  assert.throws(() => mergeProgress(merged, data(makeSession(2, { replaces: original.id }))), /Conflicting or invalid/)
  assert.throws(() => validateProgress(data({ ...original, date: '2026-02-30' })), /Invalid date/)
  assert.throws(() => parseProgress('{"schemaVersion":2}'), /Invalid progress file/)
  assert.throws(() => validateProgress(data(makeSession(0, { checks: [{
    itemId: quizId(lessons[0], 'pronunciation'), skill: 'pronunciation', mode: 'application', score: 3, source: 'ai-text', assistance: 'none',
  }] }))), /Pronunciation needs/)
})

test('adherence starts only from a confirmed date and caps at 84 days', () => {
  const plan = { id: 'test-plan', replaces: null, createdAt: `${date}T00:00:00Z`, startDate: date, interviewDate: null }
  const sessions = [-1, 0, 85].map((offset, index) => makeSession(offset, {
    id: `record-${index}`, minutes: { ...zeroMinutes, kana: 10 },
  }))
  const state = deriveState({ ...data(...sessions), plans: [plan] }, addDays(date, 86))
  assert.equal(state.studyMinutes, 30)
  assert.equal(state.actualMinutes, 10)
  assert.equal(state.plannedMinutes, 5040)
  assert.equal(state.checkpoint?.week, 12)
})

test('a synced draft rejects stale edits and a retried finish preserves one session', () => {
  const session = makeSession(0, { notes: 'A draft', minutes: { ...zeroMinutes, kana: 15 } })
  const draft: StudyDraft = { session, kana: null, resume: { mode: 'log', check: 'kana' } }
  const key = draftKey(session)
  const entry = { stamp: 'first-device', updatedAt: session.createdAt, draft }
  const first = changeDraft(emptyWorkspace, key, entry, null)
  assert.equal(readWorkspace(first).drafts[key], entry)
  assert.equal(changeDraft(first, key, entry, null), first)
  const edits = { ...entry, stamp: 'second-device', draft: { ...draft, session: { ...session, notes: 'Newer draft' } } }
  const second = changeDraft(first, key, edits, entry.stamp)
  assert.throws(() => changeDraft(second, key, { ...entry, stamp: 'stale-device' }, entry.stamp), /changed on another device/)
  assert.throws(() => finishDraft(second, key, session, entry.stamp), /changed on another device/)
  const finished = finishDraft(second, key, edits.draft.session, edits.stamp)
  assert.equal(finished.drafts[key], undefined)
  assert.equal(finished.progress.sessions.length, 1)
  assert.equal(finishDraft(finished, key, edits.draft.session, edits.stamp), finished)
  assert.throws(() => finishDraft(finished, key, session, entry.stamp), /Conflicting session ID/)
})

test('migration joins matching study dates without overwriting an online plan', () => {
  const plan = { id: 'online-plan', replaces: null, createdAt: `${date}T00:00:00Z`, startDate: date, interviewDate: null }
  const workspace = { ...emptyWorkspace, progress: { ...emptyProgress, plans: [plan] } }
  const local = { ...data(makeSession(0)), plans: [{ ...plan, id: 'browser-plan' }] }
  const migrated = migrateWorkspace(workspace, local, {})
  assert.deepEqual(migrated.progress.plans, [plan])
  assert.equal(migrated.progress.sessions.length, 1)
  assert.throws(() => migrateWorkspace(workspace, { ...local, plans: [{ ...local.plans[0], startDate: addDays(date, 1) }] }, {}), /Conflicting study plans/)
})

test('private CLI handoff is durable, repeatable and rejects invalid updates', async () => {
  const root = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Temp', 'opencode') : tmpdir()
  const temporary = await mkdtemp(join(root, 'nihongo-test-')).catch(() => mkdtemp(join(tmpdir(), 'nihongo-test-')))
  try {
    const input = join(temporary, 'export.json')
    const store = join(temporary, 'private-store')
    const run = (command: string, ...args: string[]) => spawnSync(process.execPath, [
      resolve(import.meta.dirname, '../scripts/progress.ts'), command, ...args, '--store', store, '--as-of', addDays(date, 1),
    ], { encoding: 'utf8' })
    const record = makeSession(0, { notes: 'SYNTHETIC_EXTERNAL_TEST', introduced: ['hiragana-a'], minutes: { ...zeroMinutes, kana: 8 } })
    await writeFile(input, encodeProgress(data(record)))
    for (let index = 0; index < 2; index++) {
      const imported = run('import', input)
      assert.equal(imported.status, 0, imported.stderr)
    }
    const canonical = await readFile(join(store, 'progress.json'), 'utf8')
    assert.equal(parseProgress(canonical).sessions.length, 1)
    const state = JSON.parse(await readFile(join(store, 'current-state.json'), 'utf8'))
    assert.equal(state.studyMinutes, 8)
    assert.equal(state.reviews[0].id, 'hiragana-a')
    await writeFile(input, encodeProgress(data({ ...record, notes: 'conflicting test' })))
    assert.equal(run('import', input).status, 1)
    assert.equal(await readFile(join(store, 'progress.json'), 'utf8'), canonical)
    assert.match(run('report').stdout, /8 minutes.*1 reviews due/)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
