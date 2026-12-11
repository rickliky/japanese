import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { blocks, checkpoints, dailyMinutes, roadmap, skillLabels, sourceLabels } from '../content/curriculum.ts'
import { kanaRows } from '../content/kana.ts'
import { interviewBank, lessonId, lessons } from '../content/lessons.ts'
import { linearEquationTopic } from '../content/maths.ts'
import { AccountPanel, consumeMathsSignIn, useAccountSync } from './account.tsx'
import { emptyConversation } from './conversation-progress.ts'
import { ConversationStudyView } from './conversation-study.tsx'
import { Dashboard, dashboardTitle } from './dashboard.tsx'
import { draftKey, migrationDrafts } from './draft.ts'
import { emptyFestival } from './festival-progress.ts'
import { FamilyFestival } from './festival.tsx'
import { defaultPreferences, Japanese, PronunciationButton, type Preferences, useJapaneseAudio } from './japanese.tsx'
import { ProfileForm } from './learner-profile.tsx'
import { deriveState, sessionsForLesson, type LessonSchedule } from './learning.ts'
import { FriendSheet, goToActivity, InterviewPrompt, LessonDate, lessonPath, lessonSection, LessonView, studyPlanLink } from './lesson.tsx'
import { emptyMaths } from './maths-progress.ts'
import { MathsIndex, MathsPreview, MathsStudy } from './maths-study.tsx'
import { mergeNewsReads } from './news-data.ts'
import { News } from './news.tsx'
import { currentRecords, emptyProgress, encodeProgress, jstDate, maxImportBytes, parseProgress, totalMinutes, type Plan, type Progress } from './progress.ts'
import { errorMessage, readProgress, recordId, updateProgress } from './storage.ts'
import { emptyProfile, type LearnerProfile } from './profile.ts'
import { changeDraft, finishDraft, migrateWorkspace, supabase, type Workspace } from './sync.ts'
import type { DraftConnection } from './use-draft.ts'
import './style.css'

const dashboardNavigation = [['dashboard', 'Dashboard'], ['nihongo', 'Nihongo'], ['maths', 'Maths'], ['news', 'News']] as const
const nihongoNavigation = [
  ['nihongo', 'Overview'], ['lessons', 'Lessons'], ['kana', 'Kana'], ['vocabulary', 'Vocabulary'],
  ['grammar', 'Grammar'], ['conversation', 'Conversation'], ['interview', 'Interview'], ['progress', 'Progress'],
] as const
const nihongoPages = new Set<string>([...nihongoNavigation.map(([path]) => path), 'lesson', 'revise', 'profile', 'festival', 'conversation-study'])
type State = ReturnType<typeof deriveState>
type Audio = ReturnType<typeof useJapaneseAudio>
const lastLesson = lessons[lessons.length - 1]

function latestContinuation(workspace: Workspace | null, unlockedThrough: number) {
  const drafts = Object.values(workspace?.drafts ?? {})
    .filter(entry => !entry.draft.session.replaces)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  for (const { draft } of drafts) {
    const lesson = lessons.find(lesson => lessonId(lesson.day) === draft.session.lessonId && lesson.version === draft.session.lessonVersion)
    if (!lesson || lesson.day > unlockedThrough) continue
    const { mode, check, activity } = draft.resume
    return { day: lesson.day, href: lessonPath(lesson, mode, mode === 'check' ? check : activity) }
  }
  return null
}

function storedPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem('nihongo-display') ?? '{}')
    return Object.fromEntries(Object.entries(defaultPreferences)
      .map(([key, fallback]) => [key, typeof saved?.[key] === 'boolean' ? saved[key] : fallback])) as Preferences
  } catch {
    return defaultPreferences
  }
}

function DisplayOptions({ preferences, onChange, audio }: { preferences: Preferences; onChange: (next: Preferences) => void; audio: Audio }) {
  const labels = { furigana: 'Furigana', romaji: 'Romaji', english: 'English glosses', cantonese: 'Cantonese glosses' }
  return <details className="display-options">
    <summary>Reading & audio settings</summary>
    <div className="actions">
      {(Object.keys(labels) as (keyof Preferences)[]).map(key => <label key={key} className="toggle">
        <input type="checkbox" checked={preferences[key]} onChange={event => onChange({ ...preferences, [key]: event.target.checked })} /> {labels[key]}
      </label>)}
    </div>
    <p className="muted">Use romaji as a temporary aid. Try with it off once you can read the taught kana.</p>
    <p>Lesson audio uses the same Japanese voice on every device. The device voice is used only for text without a clip.</p>
    {audio.voices.length > 0 && <label>Device voice for other text
      <select value={audio.voice?.voiceURI} onChange={event => audio.selectVoice(event.target.value)}>
        {audio.voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name}</option>)}
      </select>
    </label>}
  </details>
}

function NihongoOverview({ state, ready, resume, name, familyAvailable }: {
  state: State; ready: boolean; resume: ReturnType<typeof latestContinuation>; name?: string; familyAvailable: boolean
}) {
  const next = lessons.find(lesson => lessonId(lesson.day) === state.nextLessonId)
  const scheduled = lessons.find((_, index) => state.statuses[index].schedule === 'today')
  const scheduledLocked = scheduled && scheduled.day > state.unlockedThrough
  const primary = scheduled && !scheduledLocked ? scheduled : next
  const todayLesson = primary && primary === scheduled
  const overdue = state.statuses.filter(status => status.schedule === 'past' && !status.finished).length
  return <>
    <section className="hero">
      <div>
        <p className="eyebrow">{name ? <>Welcome, <bdi>{name}</bdi></> : '12 weeks · 60 minutes a day'}</p>
        <h1>Nihongo</h1>
        <p>Build toward everyday conversation and a short interview in Japanese. Each lesson shows exactly what to practise, how to check it and what to save.</p>
        <div className="actions">
          {resume && <a className="button primary" href={resume.href}>Continue Day {resume.day}</a>}
          {primary && primary.day !== resume?.day
            ? <a className={`button${resume ? '' : ' primary'}`} href={lessonPath(primary, scheduledLocked ? 'check' : 'study')}>
              {scheduledLocked ? `Finish Day ${primary.day} assessment` : todayLesson ? `Open today’s lesson · Day ${primary.day}` : state.lastSession ? 'Continue study' : 'Start Day 1'}
            </a>
            : null}
          {!primary && !resume && <a className="button primary" href="#lessons">Open the roadmap</a>}
          <a className="button" href={lessonPath(primary ?? lastLesson, 'study', 'sentence-practice')}>Build a sentence</a>
          {ready && !state.plan?.startDate && <a className="button" href={studyPlanLink}>Set your Day 1 date</a>}
        </div>
      </div>
      <span className="hero-kana" aria-hidden="true" lang="ja">あ</span>
    </section>
    {ready && <>
      {familyAvailable && <section className="panel family-festival-entry">
        <div><h2>🏮 Family Festival</h2><p>Three short games to discover what each player can already do in Japanese.</p></div>
        <a className="button" href="#festival">Open Family Festival</a>
      </section>}
      <section className="tiles" aria-label="Study snapshot">
        <div className="panel">
          <p className="eyebrow">{todayLesson ? 'Today’s plan' : 'Next up'}</p>
          <h2>{primary ? `Day ${primary.day} · ${primary.title}` : 'Review the published lessons'}</h2>
          {primary && <LessonDate schedule={state.statuses[primary.day - 1]} />}
          {todayLesson ? <DailyProgress schedule={state.statuses[primary.day - 1]} /> : <p>{state.nextAction}</p>}
          {overdue > 0 && <p><a href="#lessons">{overdue} overdue {overdue === 1 ? 'lesson' : 'lessons'} to finish</a></p>}
          {scheduledLocked && <p>Day {scheduled.day} is scheduled today. Pass Day {state.unlockedThrough} to unlock the next lesson.</p>}
          {todayLesson && next && next.day > primary.day && <p><a href={lessonPath(next)}>Next lesson after today · Day {next.day}</a></p>}
        </div>
        <div className="panel"><p className="eyebrow">Actual study</p><h2>{state.studyMinutes} min</h2><p>{state.completedLessons} of {lessons.length} published lessons met the core checks.</p></div>
        <div className="panel"><p className="eyebrow">Review due</p><h2>{state.reviews.length} items</h2>
          <p>{state.reviews[0] ? `Oldest due: ${state.reviews[0].due} JST` : 'No due items recorded.'}</p>
          <a href={lessonPath(next ?? lastLesson)}>Open lesson and reviews</a>
        </div>
      </section>
      <section className="panel">
        <h2>Your current evidence</h2>
        <p>{state.plan?.startDate ? `${state.adherenceStatus} for study time. ${state.actualMinutes} of ${state.plannedMinutes} planned minutes since ${state.plan.startDate}.`
          : 'Start date unset. Confirm it in Progress whenever you’re ready to track adherence.'}</p>
        <p>Listening: {state.skills.listening ? sourceLabels[state.skills.listening.check.source] : 'Not assessed'} · Speaking: {state.skills.speaking ? sourceLabels[state.skills.speaking.check.source] : 'Not assessed'} · Pronunciation: {state.skills.pronunciation ? sourceLabels[state.skills.pronunciation.check.source] : 'Not assessed'}</p>
        <a href="#progress">View progress and evidence</a>
      </section>
    </>}
  </>
}

function DailyProgress({ schedule }: { schedule: LessonSchedule }) {
  return <p className="daily-progress">
    <strong>{schedule.metCount}/{schedule.targetCount} assessment targets met</strong> · {schedule.studyMinutes}/{dailyMinutes} study min
    {schedule.scheduledMinutes !== null && schedule.scheduledMinutes !== schedule.studyMinutes && <span className="muted"> · {schedule.scheduledMinutes} min on the planned date</span>}
    <span className="muted"> · {schedule.completedSteps}/{blocks.length} study steps marked done</span>
  </p>
}

function LessonIndex({ state }: { state: State }) {
  return <>
    <h1>Lessons and roadmap</h1>
    <p>Pass and save all four daily checks to unlock the next lesson.</p>
    {!state.plan?.startDate && <a className="button" href={studyPlanLink}>Set your Day 1 date</a>}
    <div className="tiles">
      {lessons.map(lesson => <article className="panel" key={lesson.day}>
        <p className="eyebrow">Day {lesson.day} · {dailyMinutes} min</p>
        <h2><a href={lessonPath(lesson)}>{lesson.title}</a></h2>
        <LessonDate schedule={state.statuses[lesson.day - 1]} />
        {lesson.day > state.unlockedThrough && <p className="schedule-badge" data-status="practice">Locked · pass Day {state.unlockedThrough}</p>}
        <p>{lesson.guide.summary}</p>
        <DailyProgress schedule={state.statuses[lesson.day - 1]} />
      </article>)}
    </div>
    <section className="panel">
      <h2>12-week roadmap</h2>
      <p>In Months 2–3: 5 min reading, 10 vocabulary, 10 grammar, 10 listening, 15 speaking and 10 interview. Every seventh day is mainly revision and assessment.</p>
      <ol className="roadmap">{roadmap.map(([reading, conversation, check]) => <li key={reading}>
        <strong>{conversation}</strong><div>{reading}</div><div className="muted">Evidence: {check}</div>
      </li>)}</ol>
      <details><summary>Provisional checkpoint targets</summary>
        <ul>{checkpoints.map(target => <li key={target.week}>Week {target.week}: {target.week * 7} planned hours; {target.hiragana}/46 hiragana and {target.katakana}/46 katakana; {target.vocabulary} vocabulary items, {target.grammar} patterns introduced; {target.native} native sessions; {target.interview} interview prompts; {target.conversationMinutes} min supported conversation and {target.introSeconds} sec prepared introduction.</li>)}</ul>
      </details>
      <p>At six months, revisit independence in familiar interactions and routine messages. At 12 months, reassess broader everyday and workplace communication.</p>
    </section>
  </>
}

function KanaReference({ audio, preferences, checkLink }: { audio: Audio; preferences: Preferences; checkLink: string }) {
  const [script, setScript] = useState<'hiragana' | 'katakana'>('hiragana')
  return <>
    <h1>Kana reference</h1>
    <p>All 46 basic hiragana and 46 basic katakana. Tap any character to hear its sound.</p>
    <div className="actions">
      {(['hiragana', 'katakana'] as const).map(name => <button className="capitalize" key={name} type="button" aria-pressed={script === name} onClick={() => setScript(name)}>{name}</button>)}
      <a className="button" href={checkLink}>Open kana check</a>
    </div>
    <p className="muted">Choose a kana set in the check. は is read wa as a topic particle; を is usually read o as a particle.</p>
    <div className="tiles">
      {kanaRows.map(row => <section className="panel compact" key={row.label}><h2>{row.label}</h2>
        <div className="kana-grid">{row[script].map(item => <button key={item.id} type="button" className="kana-tile"
          disabled={!audio.canPlay(item.glyph)} aria-label={`Play ${item.glyph}`} onClick={() => audio.play(item.glyph)}>
          <span className="glyph" lang="ja">{item.glyph}</span>{preferences.romaji && <span>{item.reading}</span>}
        </button>)}</div>
      </section>)}
    </div>
  </>
}

function Reference({ page, preferences, audio, unlockedThrough }: {
  page: 'vocabulary' | 'grammar' | 'conversation'; preferences: Preferences; audio: Audio; unlockedThrough: number
}) {
  return <>
    <h1>{{ vocabulary: 'Vocabulary flashcards', grammar: 'Grammar practice', conversation: 'Conversation with a partner' }[page]}</h1>
    <p>{{ vocabulary: 'Recall the Japanese first, then open the flashcards in the lesson check.',
      grammar: 'Start with a model you can follow aloud. Change one part at a time.',
      conversation: 'Prepare your answer, then share the Japanese-only prompts. Ask for one or two concrete observations.' }[page]}</p>
    <div className="tiles">{lessons.filter(lesson => lesson.day <= unlockedThrough).map(lesson => <section className="panel" key={lesson.day}>
      <p className="eyebrow">Day {lesson.day}</p>
      <h2>{page === 'grammar' ? lesson.grammar.title : lesson.title}</h2>
      {page === 'grammar' && <p>{lesson.grammar.explanation}</p>}
      {page === 'vocabulary' && <ul>{lesson.vocabulary.map(([id, jp, romaji, en, zh]) => <li key={id}>
        <Japanese text={jp} furigana={preferences.furigana} />{preferences.romaji && ` · ${romaji}`}{preferences.english && ` · ${en}`}{preferences.cantonese && <> · <span lang="zh-Hant">{zh}</span></>}
        {' '}<PronunciationButton audio={audio} text={jp} />
      </li>)}</ul>}
      {page === 'conversation' && <><p>{lesson.speaking}</p><FriendSheet lesson={lesson} /></>}
      {page === 'grammar' && <a href={lessonPath(lesson, 'study', 'grammar')}>Open grammar practice</a>}
      {page === 'vocabulary' && <a href={lessonPath(lesson, 'check', 'vocabulary')}>Open vocabulary recall</a>}
      {page === 'conversation' && <a href={lessonPath(lesson, 'log')}>Log practice</a>}
    </section>)}</div>
  </>
}

function Interview({ preferences, audio, profile }: { preferences: Preferences; audio: Audio; profile?: LearnerProfile }) {
  return <>
    <h1>Japanese interview practice</h1>
    <section className="panel">
      <h2>If the interview is soon</h2>
      <ol>
        <li>Practise a truthful 10–15 second introduction (name and origin). Use the Day 1 model below.</li>
        <li>Rehearse one relevant follow-up and one variant without reading. Give confirmed facts only.</li>
        <li>Ask for repetition or slower speech. Offer to explain complex work in English when appropriate.</li>
      </ol>
      <InterviewPrompt lesson={lessons[0]} preferences={preferences} audio={audio} profile={profile} />
    </section>
    <div className="tiles">{Object.values(interviewBank).map(question => <section className="panel" key={question.label}>
      <h2>{question.label}</h2>
      <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>
      {preferences.english && <p>{question.english}</p>}
      <PronunciationButton audio={audio} text={question.japanese} />
    </section>)}</div>
  </>
}

function PlanForm({ plan, save, synced }: { plan: Plan | null; save: (plan: Plan) => Promise<void>; synced: boolean }) {
  const [start, setStart] = useState(plan?.startDate ?? '')
  const [interview, setInterview] = useState(plan?.interviewDate ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    setBusy(true)
    try {
      await save({
        id: recordId('plan'), replaces: plan?.id ?? null,
        createdAt: new Date(Math.max(Date.now(), plan ? Date.parse(plan.createdAt) + 1 : 0)).toISOString(),
        startDate: start || null, interviewDate: interview || null,
      })
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return <form className="stack" onSubmit={submit}>
    <div className="form-grid">
      <label>Day 1 study date (JST)<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>Interview date (optional, JST)<input type="date" value={interview} onChange={event => setInterview(event.target.value)} /></label>
    </div>
    <div className="actions">
      <button type="button" onClick={() => setStart(jstDate())}>Use today for Day 1</button>
      <button className="primary" type="submit" disabled={busy || (start === (plan?.startDate ?? '') && interview === (plan?.interviewDate ?? ''))}>
        {synced ? 'Save and sync plan' : 'Save plan locally'}
      </button>
    </div>
    {message && <p role="alert" className="error">{message}</p>}
  </form>
}

const checkpointNames = {
  hiragana: 'Hiragana verified in browser checks', katakana: 'Katakana verified in browser checks',
  vocabulary: 'Vocabulary introduced or attempted', grammar: 'Grammar introduced or attempted',
  native: 'Native-speaker sessions logged', interview: 'Interview prompts practised',
  conversationMinutes: 'Longest supported conversation (min)', introSeconds: 'Longest prepared introduction (sec)',
}

function ProgressView({ data, state, update, readCurrent, migrate }: {
  data: Progress; state: State; update: (progress: Progress) => Promise<void>; readCurrent: () => Promise<Progress>; migrate?: () => Promise<void>
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fingerprint = (value: Progress) => [...value.plans, ...value.sessions].map(record => record.id).join(',')
  const [exported, setExported] = useState(() => {
    try { return localStorage.getItem('nihongo-export-version') } catch { return null }
  })
  const history = currentRecords(data.sessions).slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  async function exportFile() {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const latest = await readCurrent()
      const url = URL.createObjectURL(new Blob([encodeProgress(latest)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `nihongo-progress-${jstDate()}.json`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExported(fingerprint(latest))
      try { localStorage.setItem('nihongo-export-version', fingerprint(latest)) } catch { /* Download still works. */ }
      setMessage('Export prepared. Put the JSON in your private canonical store when ready.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setMessage('')
    setError('')
    setBusy(true)
    try {
      if (file.size > maxImportBytes) throw new Error('Progress file exceeds 5 MB.')
      await update(parseProgress(await file.text()))
      setMessage(migrate ? 'Validated and synced to your study account.' : 'Validated and merged into this browser.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <h1>Progress and evidence</h1>
    <div className="tiles">
      <section className="panel">
        <h2>{migrate ? 'Synced progress and backup' : 'Save and transfer'}</h2>
        <p>{migrate ? 'Your saved sessions sync between devices signed in to this account.' : data.sessions.length || data.plans.length
          ? exported === fingerprint(data) ? 'Current saved records were exported from this browser.' : 'Saved in this browser. Current records have not been exported here.'
          : 'No saved records in this browser.'}</p>
        <p>Exports include the plan and finished session records. Save a session before including it in a backup.</p>
        <div className="actions">
          <button type="button" className="primary" onClick={exportFile} disabled={busy}>Export progress JSON</button>
          <label>Import progress JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={importFile} /></label>
        </div>
        {migrate && <button type="button" disabled={busy} onClick={async () => {
          setBusy(true)
          setMessage('')
          setError('')
          try {
            await migrate()
            setMessage('This browser’s existing plan, results, and supported drafts were brought into your account.')
          } catch (cause) {
            setError(errorMessage(cause))
          } finally {
            setBusy(false)
          }
        }}>Bring over this browser’s progress</button>}
        {message && <p role="status">{message}</p>}
        {error && <p role="alert" className="error">{error}</p>}
      </section>
      <section className="panel study-activity" id="study-plan" tabIndex={-1} aria-labelledby="study-plan-heading">
        <h2 id="study-plan-heading">Study plan</h2>
        <p>{state.plannedMinutes === null ? 'Set your Day 1 date to schedule one lesson per calendar day in Japan time.' : `${state.adherenceStatus}: ${state.actualMinutes} actual / ${state.plannedMinutes} planned minutes through ${state.asOf} JST.`}</p>
        <PlanForm key={state.plan?.id ?? 'baseline'} plan={state.plan} save={plan => update({ ...emptyProgress, plans: [plan] })} synced={!!migrate} />
      </section>
    </div>
    <section className="panel">
      <h2>Daily schedule and results</h2>
      <p>A day is finished once you meet all four assessment targets and log {dailyMinutes} minutes for its lesson. An overdue lesson stays open so you can catch up.</p>
      <ol className="daily-schedule">
        {lessons.map((lesson, index) => <li key={lesson.day}>
          <div><h3><a href={lessonPath(lesson)}>Day {lesson.day} · {lesson.title}</a></h3><LessonDate schedule={state.statuses[index]} /></div>
          <DailyProgress schedule={state.statuses[index]} />
        </li>)}
      </ol>
    </section>
    <section className="panel">
      <h2>Checkpoint comparison</h2>
      <p>{state.checkpoint ? `Most recent scheduled checkpoint: Week ${state.checkpoint.week}.` : 'No checkpoint has come due. The first comparison is at Week 2.'}
        {' '}Latest logged evidence: {state.latestEvidenceDate ?? 'none'}.</p>
      <dl className="metrics">
        {(Object.keys(checkpointNames) as (keyof typeof checkpointNames)[]).map(key => {
          const actual = state.baseline[key]
          const target = state.checkpoint?.[key]
          const date = state.baselineDates[key]
          return <div key={key}><dt>{checkpointNames[key]}</dt>
            <dd>{actual || 'No evidence'}{target !== undefined && ` / target ${target}${actual ? ` (variance ${actual - target})` : ''}`}{date && ` · ${date}`}</dd>
          </div>
        })}
      </dl>
      <p>Vocabulary: {state.activeVocabulary} with independent recall, {state.masteredVocabulary} with delayed transfer. Grammar: {state.masteredGrammar} with delayed transfer.</p>
    </section>
    <section className="panel">
      <h2>Latest skill evidence</h2>
      <dl className="metrics">
        {(Object.keys(skillLabels) as (keyof typeof skillLabels)[]).map(skill => {
          const evidence = state.skills[skill]
          return <div key={skill}><dt>{skillLabels[skill]}</dt><dd>{evidence
            ? `${evidence.check.score === undefined ? evidence.check.correct ? 'Correct item' : 'Missed item' : `${evidence.check.score}/4 · rubric v${evidence.rubricVersion}`} · ${sourceLabels[evidence.check.source]} · ${evidence.date}`
            : 'Not assessed'}</dd></div>
        })}
      </dl>
      <p>Interview evidence: {state.baseline.introSeconds ? 'Prepared intro timed' : 'Intro duration unassessed'} · {state.independentlyAnswered.length} prompt(s) answered independently · {state.skills.listening ? 'Listening evidence logged' : 'Follow-up listening unassessed'}.</p>
    </section>
    <section className="panel">
      <h2>Study history</h2>
      {!history.length && <p>No saved sessions.</p>}
      <ul className="history">{history.map(session => {
        const lesson = lessons.find(entry => lessonId(entry.day) === session.lessonId && entry.version === session.lessonVersion)
        const kana = [...new Map(session.checks.filter(check => check.skill === 'kana' && check.correct !== undefined).map(check => [check.itemId, check])).values()]
        return <li key={session.id}>
          <strong>{session.date} · {lesson?.title ?? session.lessonId} v{session.lessonVersion}</strong>
          <div>{totalMinutes(session.minutes)} min · {session.checks.length} attempts{session.replaces && ' · Revised'}</div>
          {kana.length > 0 && <div>Kana: {kana.filter(check => check.correct).length}/{kana.length} · {kana.filter(check => !check.correct).map(check => check.itemId).join(', ') || 'No misses'}</div>}
          {session.notes && <p className="preserve">{session.notes}</p>}
          {lesson && <a href={`#revise/${session.id}`}>Correct this session</a>}
        </li>
      })}</ul>
      {data.sessions.length > history.length && <p>{data.sessions.length - history.length} superseded version(s) retained in exports.</p>}
    </section>
  </>
}

function App() {
  const [hash, setHash] = useState(window.location.hash.slice(1) || 'dashboard')
  const [browserProgress, setBrowserProgress] = useState<Progress | null>(null)
  const account = useAccountSync()
  const festivalOnly = account.festivalName !== null
  const privatePath = festivalOnly ? 'festival' : account.conversationOnly ? 'conversation-study' : null
  const nihongoTrack = privatePath ?? 'nihongo'
  const emailCallback = useRef(new URLSearchParams(window.location.search).has('code'))
  const [error, setError] = useState('')
  const [preferences, setPreferences] = useState(storedPreferences)
  const [today, setToday] = useState(() => jstDate())
  const audio = useJapaneseAudio()
  const [page, id, mode, detail] = hash.split('/')
  const area = page === 'maths' || page === 'news' ? page : nihongoPages.has(page) ? 'nihongo' : 'dashboard'
  const onLinearEquation = page === 'maths' && id === linearEquationTopic.id
  const progress = account.userId ? account.workspace?.progress ?? null : browserProgress
  const ready = progress !== null
  const state = deriveState(progress ?? emptyProgress, today)
  const resume = latestContinuation(account.workspace, state.unlockedThrough)
  const revision = page === 'revise' ? currentRecords(progress?.sessions ?? []).find(session => session.id === id) : undefined
  const lesson = lessons.find(entry => lessonId(entry.day) === (revision?.lessonId ?? id) && (!revision || entry.version === revision.lessonVersion))
  const selected = lessons.find(entry => lessonId(entry.day) === state.nextLessonId) ?? lastLesson

  useEffect(() => {
    let alive = true
    const updateDate = () => setToday(jstDate())
    const clock = window.setInterval(updateDate, 60_000)
    const refresh = () => {
      updateDate()
      // Cancel the effect's previous read before applying a newer one.
      const read = ++generation
      void readProgress().then(value => {
        if (alive && read === generation) { setBrowserProgress(value); setError('') }
      }, cause => {
        if (alive && read === generation) setError(`Browser progress could not load: ${errorMessage(cause)}`)
      })
    }
    let generation = 0
    refresh()
    const navigate = () => {
      audio.stop()
      setHash(window.location.hash.slice(1) || 'dashboard')
    }
    const sync = (event: StorageEvent) => {
      if (event.key === 'nihongo-storage-change') refresh()
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('storage', sync)
    window.addEventListener('focus', refresh)
    return () => {
      alive = false
      window.clearInterval(clock)
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => {
    if (account.checking) return
    if ((account.userId || account.recovering) && emailCallback.current) {
      emailCallback.current = false
      const mathsReturn = !account.callbackError && consumeMathsSignIn()
      if (mathsReturn) {
        if (window.location.hash !== mathsReturn) window.location.replace(mathsReturn)
        return
      }
    }
    if (account.recovering) return
    if (privatePath && area === 'nihongo' && hash !== privatePath) window.location.replace(`#${privatePath}`)
  }, [account.userId, account.checking, account.recovering, account.callbackError, privatePath, hash, area])

  useEffect(() => {
    const sectionTitle = onLinearEquation ? linearEquationTopic.title : dashboardNavigation.find(([path]) => area === path)?.[1]
    document.title = area === 'dashboard' ? dashboardTitle : `${sectionTitle} · ${dashboardTitle}`
  }, [area, onLinearEquation])

  useEffect(() => {
    const section = page === 'lesson' ? lessonSection(mode, detail) : undefined
    if (section && goToActivity(section)) return
    if (page === 'progress' && id === 'plan' && ready) {
      const plan = document.getElementById('study-plan')
      plan?.focus({ preventScroll: true })
      plan?.scrollIntoView()
      return
    }
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [hash, page, id, mode, detail, ready, account.checking])

  async function apply(incoming: Progress) {
    if (account.userId) {
      await account.change(workspace => migrateWorkspace(workspace, incoming, {}))
      return
    }
    const updated = await updateProgress(incoming)
    setBrowserProgress(updated)
    try { localStorage.setItem('nihongo-storage-change', `${Date.now()}:${Math.random()}`) } catch { /* Other tabs refresh on focus. */ }
  }

  const name = account.workspace?.profile?.name || account.workspace?.profile?.japaneseName || account.festivalName || undefined
  let content
  if (account.checking || account.recovering) {
    content = null
  } else if (area === 'dashboard') {
    content = <Dashboard track={nihongoTrack} resume={resume} name={name} />
  } else if (page === 'maths' && !onLinearEquation) {
    content = <MathsIndex progress={account.workspace?.maths} />
  } else if (account.userId && !ready) {
    content = <p>Loading your synced study workspace. You can retry the connection above if it doesn’t load.</p>
  } else if (page === 'news') {
    content = <News key={account.userId ?? 'visitor'} today={today} date={id} storyId={mode}
      userId={account.userId} reads={account.workspace?.newsReads} save={entries => account.change(workspace => {
        const current = workspace.newsReads ?? {}
        const newsReads = mergeNewsReads(current, entries)
        return newsReads === current ? workspace : { ...workspace, newsReads }
      })} />
  } else if (onLinearEquation) {
    content = account.userId && account.workspace
      ? <MathsStudy key={account.userId} id={account.userId} today={today} progress={account.workspace.maths ?? emptyMaths}
          save={update => account.change(workspace => {
            const current = workspace.maths ?? emptyMaths
            const maths = update(current)
            return maths === current ? workspace : { ...workspace, maths }
          })} />
      : <MathsPreview canSignIn={!!supabase} />
  } else if (festivalOnly || (page === 'festival' && !account.conversationOnly)) {
    content = account.userId && account.workspace
      ? <FamilyFestival key={account.userId} today={today} audio={audio} progress={account.workspace.festival ?? emptyFestival}
          learner={{ id: account.userId, name: account.festivalName || account.workspace.profile?.name || account.workspace.profile?.japaneseName || 'Festival player' }}
          save={update => account.change(workspace => {
            const existing = workspace.festival ?? emptyFestival
            const festival = update(existing)
            return festival === existing ? workspace : { ...workspace, festival }
          })} />
      : <section className="panel"><h1>Family Festival</h1><p>Sign in with your own email to open your trail and sync your progress.</p></section>
  } else if (account.conversationOnly || page === 'conversation-study') {
    const workspace = account.workspace
    content = account.conversationOnly && account.userId && workspace
      ? <ConversationStudyView key={account.userId} id={account.userId} name={workspace.profile?.name || 'Japanese learner'}
          audio={audio} preferences={preferences} today={today} study={workspace.conversationStudy ?? emptyConversation}
          readCurrent={async () => (await account.readCurrent()).conversationStudy ?? emptyConversation}
          save={update => account.change(current => {
            const existing = current.conversationStudy ?? emptyConversation
            const conversationStudy = update(existing)
            return conversationStudy === existing ? current : { ...current, conversationStudy }
          })} />
      : <section className="panel"><h1>Conversation Practice</h1><p>{account.userId
        ? 'Sign in with the email for your conversation track to open your practice.'
        : 'Sign in above with your own email to sync your practice.'}</p></section>
  } else if (page === 'lesson' && lesson && lesson.day > state.unlockedThrough) {
    content = ready ? <section className="panel assessment-results">
      <p className="eyebrow">Prerequisite assessment</p>
      <h1>Day {lesson.day} is locked</h1>
      <p>Pass and save all four Day {selected.day} checks to unlock the next lesson. Your study dates and saved attempts are kept.</p>
      <a className="button primary" href={lessonPath(selected, 'check')}>Go to Day {selected.day} assessment</a>
    </section> : <p>Checking which lessons you’ve unlocked…</p>
  } else if ((page === 'lesson' || revision) && lesson) {
    const savedSessions = sessionsForLesson(lesson, currentRecords(progress?.sessions ?? [])).filter(session => session.date <= today)
    const key = draftKey({ lessonId: lessonId(lesson.day), lessonVersion: lesson.version, replaces: revision?.id ?? null })
    const cloud: DraftConnection | undefined = account.workspace ? {
      current: account.workspace.drafts[key],
      reload: async () => (await account.readCurrent()).drafts[key],
      write: async (draft, expected) => { await account.change(workspace => changeDraft(workspace, key, draft, expected)) },
      finish: async (session, expected) => { await account.change(workspace => finishDraft(workspace, key, session, expected)) },
    } : undefined
    content = <LessonView key={`${account.userId ?? 'browser'}:${key}`} lesson={lesson} revision={revision} preferences={preferences} audio={audio}
      schedule={state.statuses[lesson.day - 1]} savedSessions={savedSessions}
      reviewIds={state.reviews.map(item => item.id)}
      profile={account.workspace?.profile} cloud={cloud} onSave={session => apply({ ...emptyProgress, sessions: [session] })} />
  } else if (page === 'lesson') content = <><h1>Lesson unavailable</h1><p>Days 1–{lastLesson.day} are available in this release.</p><a href="#lessons">Open available lessons</a></>
  else if (page === 'lessons') content = <LessonIndex state={state} />
  else if (page === 'kana') content = <KanaReference audio={audio} preferences={preferences} checkLink={lessonPath(selected, 'check', 'kana')} />
  else if (page === 'vocabulary' || page === 'grammar' || page === 'conversation') content = <Reference page={page} preferences={preferences} audio={audio} unlockedThrough={state.unlockedThrough} />
  else if (page === 'interview') content = <Interview preferences={preferences} audio={audio} profile={account.workspace?.profile} />
  else if (page === 'profile') content = account.userId ? <ProfileForm key={account.userId} profile={account.workspace?.profile} save={async (profile, expected) => {
    await account.change(workspace => {
      const current = JSON.stringify(workspace.profile ?? emptyProfile)
      if (current === JSON.stringify(profile)) return workspace
      if (current !== JSON.stringify(expected)) throw new Error('Your profile changed on another device. Reload this page before editing it again.')
      return { ...workspace, profile }
    })
  }} /> : <section className="panel"><h1>Your study profile</h1><p>Sign in above to set up your personal practice examples.</p></section>
  else if (page === 'progress') content = progress ? <ProgressView key={account.userId ?? 'browser'} data={progress} state={state} update={apply}
    readCurrent={account.userId ? async () => (await account.readCurrent()).progress : readProgress}
    migrate={account.userId ? async () => {
      const local = await readProgress()
      const drafts = migrationDrafts()
      await account.change(workspace => migrateWorkspace(workspace, local, drafts))
    } : undefined} /> : <p>Progress is unavailable until browser storage loads.</p>
  else content = <NihongoOverview state={state} ready={ready} resume={resume} familyAvailable={!!account.userId} name={name} />

  return <>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <header>
      <div className="site-header">
        <a className="brand" href="#dashboard" onClick={audio.stop}>
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          {dashboardTitle}
        </a>
        <time className="header-date" dateTime={today}>{today} JST</time>
      </div>
      {!account.recovering && <nav className="site-nav dashboard-nav" aria-label="Dashboard navigation">
        {dashboardNavigation.map(([key, label]) => <a key={key} href={`#${key === 'nihongo' ? nihongoTrack : key}`} onClick={audio.stop}
          aria-current={area === key ? 'location' : undefined}>{label}</a>)}
      </nav>}
      {!account.recovering && area === 'nihongo' && !privatePath && <div className="nihongo-navigation">
        <nav className="site-nav nihongo-nav" aria-label="Nihongo navigation">
          {nihongoNavigation.map(([key, label]) => <a href={`#${key}`} key={key} onClick={audio.stop}
            aria-current={page === key || (key === 'lessons' && page === 'lesson') || (key === 'progress' && page === 'revise') ? 'page' : undefined}>{label}</a>)}
        </nav>
      </div>}
    </header>
    <main id="main" tabIndex={-1}>
      <AccountPanel account={account} practiceSignIn={page === 'maths' ? 'Maths' : page === 'festival' ? 'Festival' : page === 'conversation-study' ? 'Conversation Practice' : undefined} />
      {!account.recovering && area === 'nihongo' && !festivalOnly && <DisplayOptions preferences={preferences} audio={audio} onChange={next => {
        setPreferences(next)
        try { localStorage.setItem('nihongo-display', JSON.stringify(next)) } catch { /* Settings stay active in this tab. */ }
      }} />}
      {error && <p role="alert" className="error">{error}</p>}
      {content}
    </main>
    <footer>{dashboardTitle} · {account.userId ? 'Signed-in progress syncs to your private study account.' : 'Sign in to sync your progress across devices.'}
      {area === 'nihongo' && <>{' '}· <a href="https://voicevox.hiroshiba.jp/nemo/term/">Audio: VOICEVOX Nemo</a></>}</footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
