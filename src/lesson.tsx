import { useEffect, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { blocks, dailyMinutes, kanaPassRatio, rubric, skillLabels, sourceLabels, supportedPassScore, type Activity } from '../content/curriculum.ts'
import { friendSheet, interviewBank, lessonId, lessons, type Lesson } from '../content/lessons.ts'
import { CheckExercise, GuidedNamePractice, ReviewDeck } from './checks.tsx'
import { CourseTimer } from './course-timer.tsx'
import { addStudyTime, checkKinds, draftKey, draftStudyTime, sumStudyTime, type CheckKind, type KanaRun, type StudyActivity, type StudyDraft } from './draft.ts'
import { AudioButtons, Japanese, PhraseView, type Audio, type Preferences } from './japanese.tsx'
import { PersonalPractice } from './learner-profile.tsx'
import { completedStudySteps, currentIntroductionId, introducedBy, kanaFor, lessonResult, minimumKanaCorrect, quizId, scheduleLabels, type DailyAssessment, type LessonSchedule } from './learning.ts'
import { formatStudyDate, jstDate, totalMinutes, zeroMinutes, type Assistance, type Check, type Score, type Session, type Source } from './progress.ts'
import type { LearnerProfile } from './profile.ts'
import { SentencePractice } from './sentence-practice.tsx'
import { errorMessage, recordId } from './storage.ts'
import { StudyFocus } from './study-focus.tsx'
import { studyConflict } from './sync.ts'
import { useStudyDraft, type DraftConnection } from './use-draft.ts'
import { useStudyTimer } from './use-study-timer.ts'

export const lessonPath = (lesson: Lesson, mode: 'study' | 'check' | 'log' = 'study', section?: CheckKind | StudyActivity | 'sentence-practice') =>
  `#lesson/${lessonId(lesson.day)}/${mode}${section ? `/${section}` : ''}`
export const studyPlanLink = '#progress/plan'

type LessonSection = StudyActivity | 'plan' | 'log' | 'check-speaking' | `check-${CheckKind}`
type MoveTo = (section: LessonSection, completed?: Activity) => void

// Older check and log URLs now point to sections of the same lesson.
export function lessonSection(mode?: string, detail?: string) {
  if (mode === 'check') return detail && checkKinds.some(kind => kind === detail) ? `check-${detail}` : 'results'
  if (mode === 'log') return 'log'
  return mode === 'study' ? detail : undefined
}

function resumeAt(section: LessonSection): StudyDraft['resume'] {
  const check = checkKinds.find(kind => section === `check-${kind}`)
  if (check) return { mode: 'check', check }
  if (section === 'log') return { mode: 'log', check: 'kana' }
  if (section === 'check-speaking') return { mode: 'study', check: 'kana', activity: 'speaking' }
  const activity = section === 'review' || section === 'results' ? section : blocks.find(([key]) => key === section)?.[0]
  return { mode: 'study', check: 'kana', activity }
}

export function LessonDate({ schedule }: { schedule: LessonSchedule }) {
  let label: string = scheduleLabels[schedule.schedule]
  if (schedule.finished) label = schedule.scheduledDate ? 'Finished on time' : 'Day finished'
  if (schedule.finishedLate) label = 'Finished late'
  return <div className="lesson-date">
    {schedule.scheduledDate && <span><time dateTime={schedule.scheduledDate}>{formatStudyDate(schedule.scheduledDate)}</time> JST</span>}
    <span className="schedule-badge" data-status={schedule.finished ? 'finished' : schedule.schedule}>{label}</span>
  </div>
}

const assessmentForStep: Partial<Record<Activity, keyof DailyAssessment['marks']>> = {
  kana: 'kana', listening: 'listening', speaking: 'speaking', interview: 'reading',
}

function studyTimeLabel(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} sec`
}

function StudyGuide({ lesson, reviewCount, completed, marks, moveTo }: {
  lesson: Lesson; reviewCount: number; completed: ReadonlySet<Activity>; marks: DailyAssessment['marks']; moveTo: MoveTo
}) {
  const kana = kanaFor(lesson).length
  const next = blocks.find(([key]) => !completed.has(key))?.[0]
  return <>
    <div className="guide-grid">
      <section className="panel guide-goals">
        <p className="eyebrow">Learning goals</p>
        <h2>What you’ll learn</h2>
        <ul className="goal-list">{lesson.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul>
        {lesson.day > 1 && <a href={lessonPath(lessons[lesson.day - 2])}>Revisit Day {lesson.day - 1}</a>}
      </section>
      <section className="panel memory-tip">
        <p className="eyebrow">Memory tip for Cantonese speakers</p>
        <h2>{lesson.guide.memoryTitle}</h2>
        <p>{lesson.guide.memoryTip}</p>
      </section>
    </div>
    <section className="panel study-plan study-activity" id="activity-plan" tabIndex={-1} aria-labelledby="study-plan-title">
      <div className="study-plan-heading">
        <div><p className="eyebrow">Step by step</p><h2 id="study-plan-title">Your 60-minute plan</h2></div>
        {reviewCount > 0 && <button type="button" className="review-shortcut" onClick={() => moveTo('review')}>
          Review due · {reviewCount} items
        </button>}
      </div>
      <p><strong>{completed.size} of {blocks.length} study steps done.</strong> Each check is beside its practice. Moving on after practice marks the step done; the check result is recorded separately.</p>
      {reviewCount > 0 && <p>Use the first few minutes to recall due items within today’s vocabulary time.</p>}
      <ol className="activity-plan">
        {blocks.map(([key, title, minutes], index) => {
          const step = completed.has(key) ? 'done' : key === next ? 'next' : 'todo'
          const skill = assessmentForStep[key]
          const mark = skill ? marks[skill] : undefined
          return <li key={key}>
            <button type="button" data-step={step} onClick={() => moveTo(key)}>
              <span className="activity-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className="activity-copy">
                <strong>{title}</strong><span>{lesson.guide.expectations[key].focus}</span>
                <span className="step-badges">
                  <span className="schedule-badge" data-status={step}>{step === 'done' ? 'Done' : step === 'next' ? 'Next step' : 'To do'}</span>
                  {skill && mark && mark !== 'unassessed' && <span className="schedule-badge capitalize" data-status={mark}>
                    {skill} {mark === 'met' ? 'passed' : 'retake required'}
                  </span>}
                </span>
              </span>
              <span className="activity-duration">{minutes} min <span aria-hidden="true">↓</span></span>
            </button>
          </li>
        })}
      </ol>
    </section>
    <section className="panel finish-target">
      <p className="eyebrow">End-of-lesson target</p>
      <h2>What counts as enough today?</h2>
      <ul className="goal-list">
        <li>Recognize at least <strong>{minimumKanaCorrect(kana)} of {kana}</strong> new kana in one attempt and get the reading check right.</li>
        <li>Understand one spoken prompt. A repeat or brief help is fine.</li>
        <li>{lesson.guide.expectations.speaking.focus}</li>
      </ul>
      <p><strong>Unlock the next lesson:</strong> pass and save all four checks. The daily study goal also includes {dailyMinutes} minutes of actual practice.</p>
    </section>
  </>
}

export function goToActivity(activity: string) {
  const section = document.getElementById(`activity-${activity}`)
  if (!section) return false
  if (section instanceof HTMLDetailsElement) {
    section.open = true
    section.querySelector('summary')?.focus({ preventScroll: true })
  } else {
    section.focus({ preventScroll: true })
  }
  section.scrollIntoView()
  return true
}

function lessonActivityInView(): Activity | null {
  const timer = document.querySelector('.lesson-course .course-timer')?.getBoundingClientRect()
  const top = timer && timer.top <= 1 ? timer.bottom : 0
  const bottom = window.innerHeight
  const focused = document.activeElement
  const control = focused?.matches('button, input, select, textarea, summary') ? focused.getBoundingClientRect() : undefined
  let activity: Activity | null = null
  let mostVisible = 0
  for (const zone of document.querySelectorAll<HTMLElement>('.lesson-course [data-study-activity]')) {
    const bounds = zone.getBoundingClientRect()
    const visible = Math.min(bottom, bounds.bottom) - Math.max(top, bounds.top)
    const kind = (zone.dataset.studyActivity || null) as Activity | null
    if (visible > 0 && control && control.top >= top && control.bottom <= bottom && zone.contains(focused)) return kind
    if (visible > mostVisible) {
      activity = kind
      mostVisible = visible
    }
  }
  return activity
}

function updateCompletedActivities(session: Session, key: Activity, checked: boolean) {
  const completed = new Set(session.completedActivities ?? [])
  if (checked) completed.add(key)
  else completed.delete(key)
  return [...completed]
}

function ActivitySection({ activity, title, lesson, steps, moveTo, children }: {
  activity: Activity; title: string; lesson: Lesson; steps: ReadonlySet<Activity>; moveTo: MoveTo; children: ReactNode
}) {
  const index = blocks.findIndex(([key]) => key === activity)
  const id = `activity-${activity}`
  const next = blocks[index + 1]
  return <section className="panel study-activity" id={id} tabIndex={-1} aria-labelledby={`${id}-title`} data-study-activity={activity}>
    <p className="eyebrow">{String(index + 1).padStart(2, '0')} · {blocks[index][2]} minutes</p>
    <h2 id={`${id}-title`}>{title}</h2>
    <StudyFocus expectation={lesson.guide.expectations[activity]} />
    {children}
    <div className="step-footer">
      <p className="muted">{steps.has(activity) ? 'Practice step complete' : 'When you’ve tried this practice, move on to mark it done.'}</p>
      <button className="primary course-primary" type="button" onClick={() => moveTo(next?.[0] ?? 'results', activity)}>
        Next: {next?.[1] ?? 'review results and save'}
      </button>
      {!steps.has(activity) && <button className="course-link" type="button" onClick={() => moveTo(next?.[0] ?? 'results')}>Skip for now</button>}
    </div>
  </section>
}

function InlineCheck({ kind, label, mark, children }: {
  kind: CheckKind | 'speaking'; label: string; mark?: DailyAssessment['marks'][keyof DailyAssessment['marks']]; children: ReactNode
}) {
  return <details className="inline-check study-activity" id={`activity-check-${kind}`}>
    <summary><span>{label}</span>{mark && <span className="schedule-badge" data-status={mark}>{assessmentLabels[mark]}</span>}</summary>
    {children}
  </details>
}

function LessonStudy({ exercise, reviewIds, record, profile, steps, moveTo, timer }: {
  exercise: Omit<ComponentProps<typeof CheckExercise>, 'kind' | 'record'>
  reviewIds: string[]; record: (check: Check, section: LessonSection) => void
  profile?: LearnerProfile; steps: ReadonlySet<Activity>; moveTo: MoveTo; timer: ReturnType<typeof useStudyTimer>
}) {
  const { lesson, preferences, audio, recorded, marks } = exercise
  const priority = new Set(lesson.guide.priorityWords)
  const sortedWords = lesson.vocabulary.slice().sort(([a], [b]) => Number(priority.has(b)) - Number(priority.has(a)))
  const sectionProps = { lesson, steps, moveTo }
  const inlineExercise = (kind: CheckKind, label: string) => <InlineCheck kind={kind} label={label}
    mark={kind === 'grammar' || kind === 'vocabulary' ? undefined : marks[kind]}>
    {kind === 'reading' && <p>{lesson.guide.expectations.reading.enough}</p>}
    <CheckExercise {...exercise} kind={kind} record={check => record(check, `check-${kind}`)} />
  </InlineCheck>
  return <>
    <div data-study-activity="">
      <StudyGuide lesson={lesson} reviewCount={reviewIds.length} completed={steps} marks={marks} moveTo={moveTo} />
    </div>
    {reviewIds.length > 0 && <section className="panel study-activity" id="activity-review" tabIndex={-1}
      aria-labelledby="activity-review-title" data-study-activity="vocabulary">
      <h2 id="activity-review-title">Begin with retrieval</h2>
      <StudyFocus expectation={{
        focus: 'Say the answer from memory before you reveal it.',
        enough: 'Spend the first few minutes of vocabulary time on due items. Mark the ones you needed help with.',
        later: 'Clearing every due card or getting every answer right before you move on.',
      }} />
      <ReviewDeck ids={reviewIds} record={check => record(check, 'review')} preferences={preferences} audio={audio} />
      <button className="primary" type="button" onClick={() => moveTo('kana')}>Next: {blocks[0][1]}</button>
    </section>}
    <ActivitySection activity="kana" title="Kana and reading" {...sectionProps}>
      <div className="kana-grid">
        {kanaFor(lesson).map(item => <button className="kana-tile" type="button" key={item.id}
          disabled={!audio.canPlay(item.glyph)} aria-label={`Play ${item.glyph}`} onClick={() => audio.play(item.glyph)}>
          <span className="glyph" lang="ja">{item.glyph}</span>
          {preferences.romaji && <span>{item.reading}</span>}
        </button>)}
      </div>
      <p>{lesson.readingTip}</p>
      {inlineExercise('kana', 'Kana check')}
    </ActivitySection>
    <ActivitySection activity="vocabulary" title="Vocabulary and useful phrases" {...sectionProps}>
      <div className="phrase-grid">{sortedWords.map(([id, ...phrase]) => <PhraseView key={id} phrase={phrase} preferences={preferences} audio={audio} priority={priority.has(id)} />)}</div>
      <h3>Put the words together</h3>
      <div className="phrase-grid">{lesson.phrases.map(phrase => <PhraseView key={phrase[0]} phrase={phrase} preferences={preferences} audio={audio} />)}</div>
      {inlineExercise('vocabulary', 'Vocabulary recall (optional)')}
    </ActivitySection>
    <ActivitySection activity="grammar" title={lesson.grammar.title} {...sectionProps}>
      {lesson.grammar.guidedName
        ? <div id="activity-check-grammar" className="study-activity" tabIndex={-1}><GuidedNamePractice lesson={lesson} preferences={preferences} audio={audio} profile={profile} /></div>
        : <>
          <p>{lesson.grammar.explanation}</p>
          {inlineExercise('grammar', 'Grammar recall (optional)')}
        </>}
    </ActivitySection>
    <ActivitySection activity="listening" title="Listening and shadowing" {...sectionProps}>
      <p>Try the audio-only check first. Then practise copying the model below.</p>
      {inlineExercise('listening', 'Audio-only listening check')}
      <h3>Practise shadowing</h3>
      <p>Play the model slowly and echo it. When you’re comfortable, play it at natural speed and speak along.</p>
      <AudioButtons audio={audio} text={(lesson.phrases[0] ?? lesson.interviewModel)[0]} />
      <details><summary>Show shadowing text</summary>
        <PhraseView phrase={lesson.phrases[0] ?? lesson.interviewModel} preferences={preferences} />
      </details>
      <p className="muted">Use the audio to practise listening and shadowing. Ask a partner for feedback on your own pronunciation.</p>
    </ActivitySection>
    <ActivitySection activity="speaking" title="Speaking practice" {...sectionProps}>
      <p>{lesson.speaking}</p>
      <h3>What to say</h3>
      <p>Play each example slowly and copy it aloud. The text is there if you want to follow along.</p>
      <SpeakingModels lesson={lesson} preferences={preferences} audio={audio} />
      <PersonalPractice day={lesson.day} profile={profile} preferences={preferences} audio={audio} />
      <details className="study-activity" id="activity-sentence-practice">
        <summary>Build a sentence · 5-minute speaking practice</summary>
        <SentencePractice preferences={preferences} audio={audio} />
      </details>
      <p>Take 5–10 minutes with a Japanese-speaking friend. If no one is available, use a voice tutor or record yourself and label that practice accordingly.</p>
      <details>
        <summary>Practising with a friend or voice tutor away from this page?</summary>
        <p>Start the speaking timer before you switch apps. It runs for up to 10 minutes with this lesson open. Stop it when you finish.</p>
        <button type="button" onClick={timer.toggleAway} disabled={timer.status === 'different-date'}>
          {timer.status === 'away' ? 'Stop off-page speaking timer' : 'Start off-page speaking timer'}
        </button>
      </details>
      {timer.status === 'away' && <p role="status">Off-page speaking timer running.</p>}
      <FriendSheet lesson={lesson} />
      <InlineCheck kind="speaking" label="Speaking check" mark={marks.speaking}>
        <EvidenceForm lesson={lesson} speakingOnly previous={recorded.findLast(check => check.skill === 'speaking')}
          record={check => record(check, 'check-speaking')} />
      </InlineCheck>
    </ActivitySection>
    <ActivitySection activity="interview" title="Interview practice and wrap-up" {...sectionProps}>
      <InterviewPrompt lesson={lesson} preferences={preferences} audio={audio} profile={profile} />
      <p>Do the reading check here, then review today’s results and save.</p>
      {inlineExercise('reading', 'Reading check')}
    </ActivitySection>
  </>
}

export function FriendSheet({ lesson }: { lesson: Lesson }) {
  const [status, setStatus] = useState('')
  const text = friendSheet(lesson)
  return <details>
    <summary>Japanese-only partner sheet</summary>
    <div className="sheet" lang="ja">{text}</div>
    <button type="button" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text)
        setStatus('Copied. You can paste it into LINE.')
      } catch {
        setStatus('Clipboard access is unavailable. Select and copy the Japanese text above.')
      }
    }}>Copy Japanese sheet</button>
    <p role="status">{status}</p>
  </details>
}

function SpeakingModels({ lesson, preferences, audio }: { lesson: Lesson; preferences: Preferences; audio: Audio }) {
  return <div className="phrase-grid">{lesson.speakingModels.map(({ label, phrase }) => <div key={label}>
    <h4>{label}</h4>
    <PhraseView phrase={phrase} preferences={preferences} audio={audio} audioSubject={label} />
  </div>)}</div>
}

export function InterviewPrompt({ lesson, preferences, audio, profile }: { lesson: Lesson; preferences: Preferences; audio: Audio; profile?: LearnerProfile }) {
  const question = interviewBank[lesson.interviewId]
  return <>
    <h3>Interview question</h3>
    <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>
    {preferences.english && <p>{question.english}</p>}
    <AudioButtons audio={audio} text={question.japanese} subject="interview question" />
    <h3>Your answer</h3>
    <p>{lesson.day === 1
      ? 'Start with two short lines: your name and where you’re from. Listen and repeat, then use your own details.'
      : 'Listen to the example, repeat it, then give one answer that’s true for you.'}</p>
    {lesson.day === 1 ? <>
      <SpeakingModels lesson={lesson} preferences={preferences} audio={audio} />
      <PersonalPractice day={lesson.day} profile={profile} preferences={preferences} audio={audio} />
      <details>
        <summary>Optional: hear the full introduction with greetings</summary>
        <PhraseView phrase={lesson.interviewModel} preferences={preferences} audio={audio} audioSubject="full example introduction" />
      </details>
    </> : <PhraseView phrase={lesson.interviewModel} preferences={preferences} audio={audio} audioSubject="example interview answer" />}
  </>
}

type EvidenceSkill = 'listening' | 'speaking' | 'pronunciation' | 'interview'
const oralSkills: EvidenceSkill[] = ['listening', 'speaking', 'pronunciation', 'interview']

function EvidenceForm({ lesson, record, speakingOnly = false, previous }: {
  lesson: Lesson; record: (check: Check) => void; speakingOnly?: boolean; previous?: Check
}) {
  const [skill, setSkill] = useState<EvidenceSkill>('speaking')
  const [score, setScore] = useState<Score | null>(null)
  const [source, setSource] = useState<Source>('self-report')
  const [notes, setNotes] = useState('')
  const [plays, setPlays] = useState('')
  const [tryingAgain, setTryingAgain] = useState(false)
  const available = skill === 'pronunciation'
    ? ['native-feedback', 'assessable-audio'] as const
    : ['self-report', 'native-feedback', 'assessable-audio'] as const

  function addEvidence(result = score) {
    if (result === null) return
    record({
      itemId: skill === 'interview' ? lesson.interviewId : quizId(lesson, skill),
      skill, mode: skill === 'listening' ? 'recognition' : 'application',
      assistance: result === 1 ? 'substantial' : result === 2 ? 'some' : 'none',
      source, score: result, notes,
      ...(skill === 'listening' && plays !== '' ? { plays: Number(plays) } : {}),
    })
    setScore(null)
    setNotes('')
    setPlays('')
    setTryingAgain(false)
  }

  const sourceField = <label>Evidence source
    <select value={source} onChange={event => setSource(event.target.value as Source)}>
      {available.map(entry => <option key={entry} value={entry}>{sourceLabels[entry]}</option>)}
    </select>
  </label>
  const notesField = <label>Evidence notes (optional)<textarea maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
  if (speakingOnly && previous?.score != null && !tryingAgain) return <>
    <div className="course-feedback" role="status"><strong>Speaking result added to this session.</strong> {previous.score} — {rubric[previous.score]}</div>
    <button className="course-link" type="button" onClick={() => setTryingAgain(true)}>Try speaking again</button>
  </>
  if (speakingOnly) return <div className="course-question">
    <p>Say your answer aloud, then choose how it went. You can pass with a little help. Your voice isn’t recorded.</p>
    <div className="answer-options">
      {([3, 2, 1, 0, 4] as const).map(result => <button type="button" key={result} onClick={() => addEvidence(result)}>
        {result} — {rubric[result]}
      </button>)}
    </div>
    <details className="course-support">
      <summary>Partner feedback or notes</summary>
      {sourceField}
      {notesField}
    </details>
  </div>

  return <fieldset>
    <legend>Record an oral or interview check</legend>
    {skill !== 'pronunciation' && <StudyFocus expectation={lesson.guide.expectations[skill]} />}
    <p>Only add a score after an attempt. {skill === 'speaking' && 'Choose 2 if you managed part of the task or needed a little help; choose 3 if you did it on your own.'} Use the notes for specific feedback.</p>
    <div className="form-grid">
      <label>Skill
        <select value={skill} onChange={event => {
          const next = event.target.value as EvidenceSkill
          setSkill(next)
          setSource(next === 'pronunciation' ? 'native-feedback' : 'self-report')
          setScore(null)
        }}>
          {oralSkills.map(entry => <option key={entry} value={entry}>{skillLabels[entry]}</option>)}
        </select>
      </label>
      {sourceField}
      <label>Result and help needed
        <select value={score ?? ''} onChange={event => setScore(event.target.value === '' ? null : Number(event.target.value) as Score)}>
          <option value="">Not assessed</option>
          {rubric.map((anchor, value) => <option key={anchor} value={value}>{value} — {anchor}</option>)}
        </select>
      </label>
      {skill === 'listening' && <label>Number of listens (optional)
        <input type="number" min="1" step="1" value={plays} onChange={event => setPlays(event.target.value)} />
      </label>}
    </div>
    {notesField}
    <button type="button" disabled={score === null || (skill === 'listening' && plays !== '' && (!Number.isInteger(Number(plays)) || Number(plays) < 1))}
      onClick={() => addEvidence()}>Add evidence to draft</button>
  </fieldset>
}

const sessionFormId = 'study-session-form'

function SessionForm({ draft, setDraft, lesson, record, save, busy, revision, synced, studyMs, message }: {
  draft: Session; setDraft: (patch: Partial<Session>) => void; lesson: Lesson; record: (check: Check) => void;
  save: (event: FormEvent) => void; busy: boolean; revision?: Session; synced: boolean; studyMs: number; message: string
}) {
  const itemIds = introducedBy(lesson)
  const introduced = new Set(draft.introduced.map(currentIntroductionId))
  const oral = oralSkills.map(skill => ({
    skill, check: draft.checks.findLast(check => check.skill === skill),
  }))
  const dateAndTime = <>
    <label>Study date (JST)<input type="date" required max={jstDate()} value={draft.date} onChange={event => setDraft({ date: event.target.value })} /></label>
    <fieldset>
      <legend>Actual activity minutes</legend>
      <div className="form-grid">
        {blocks.map(([key, name, planned]) => <label key={key}>{name} <small>· plan {planned}</small>
          <input type="number" inputMode="numeric" min="0" max="1440" step="1" value={draft.minutes[key] || ''}
            onChange={event => setDraft({ minutes: { ...draft.minutes, [key]: Number(event.target.value) } })} />
        </label>)}
      </div>
    </fieldset>
  </>
  const saveButton = <button className="primary" disabled={busy} type="submit">
    {busy ? 'Saving…' : `Save ${revision ? 'correction' : 'study session'} ${synced ? 'and sync' : 'locally'}`}
  </button>
  return <section className="panel study-activity" id="activity-log" tabIndex={-1} aria-labelledby="session-log-title" data-study-activity="">
    <h2 id="session-log-title">{revision ? 'Correct a saved session' : 'Save your session'}</h2>
    {revision
      ? <p>This correction will supersede the original in totals. Both versions stay in history.</p>
      : <p>Time is tracked automatically. Save whenever you stop, even if you still have checks left.</p>}
    <form id={sessionFormId} onSubmit={save} className="stack">
      {message && <p role="alert" className="error">{message}</p>}
      {revision ? dateAndTime : <>
        <p><strong>{studyTimeLabel(studyMs)}</strong> this session · {totalMinutes(draft.minutes)} whole minutes so far</p>
        <p className="muted">{draft.date ? `${formatStudyDate(draft.date)} JST` : 'Study date not set'}</p>
        <div>{saveButton}</div>
        <details onInvalid={event => { event.currentTarget.open = true }}>
          <summary>Adjust recorded time or date (optional)</summary>
          {dateAndTime}
        </details>
      </>}
      {revision && <fieldset>
        <legend>Study steps done</legend>
        {blocks.map(([key, name]) => <label className="toggle" key={key}>
          <input type="checkbox" checked={draft.completedActivities?.includes(key) ?? false}
            onChange={event => setDraft({ completedActivities: updateCompletedActivities(draft, key, event.target.checked) })} />
          {name}
        </label>)}
      </fieldset>}
      {itemIds.length > 0 && <label className="toggle"><input type="checkbox" checked={itemIds.every(id => introduced.has(id))}
        onChange={event => setDraft({ introduced: event.target.checked ? itemIds : [] })} /> I studied this lesson’s kana, vocabulary and grammar; add them to spaced review.</label>}
      <fieldset>
        <legend>Conversation (optional)</legend>
        <label>Practice partner
          <select value={draft.conversation?.partner ?? ''} onChange={event => {
            const partner = event.target.value as '' | 'native' | 'ai' | 'self'
            setDraft({ conversation: partner ? { minutes: 0, assistance: 'none', feedback: '', ...draft.conversation, partner } : null })
          }}>
            <option value="">No conversation logged</option>
            <option value="native">Native speaker</option>
            <option value="ai">AI voice tutor</option>
            <option value="self">Self-practice or recording</option>
          </select>
        </label>
        {draft.conversation && <div className="form-grid">
          <label>Conversation minutes (within speaking time)
            <input type="number" min="1" max={draft.minutes.speaking} step="1" required value={draft.conversation.minutes || ''}
              onChange={event => setDraft({ conversation: { ...draft.conversation!, minutes: Number(event.target.value) } })} />
          </label>
          <label>Assistance
            <select value={draft.conversation.assistance} onChange={event => setDraft({
              conversation: { ...draft.conversation!, assistance: event.target.value as Exclude<Assistance, 'revealed'> },
            })}>
              <option value="none">None</option><option value="some">Some</option><option value="substantial">Substantial</option>
            </select>
          </label>
          <label>Partner feedback<textarea value={draft.conversation.feedback} maxLength={2000}
            onChange={event => setDraft({ conversation: { ...draft.conversation!, feedback: event.target.value } })} /></label>
        </div>}
      </fieldset>
      <fieldset>
        <legend>Interview practice</legend>
        <label className="toggle"><input type="checkbox" checked={draft.interviewPractice !== null}
          onChange={event => setDraft({ interviewPractice: event.target.checked ? lesson.interviewId : null, introSeconds: null })} />
          Practised: {interviewBank[lesson.interviewId].label}</label>
        {draft.interviewPractice === 'intro' && <label>Actual introduction length (seconds, optional)
          <input type="number" min="1" max="3600" step="1" value={draft.introSeconds ?? ''}
            onChange={event => setDraft({ introSeconds: event.target.value === '' ? null : Number(event.target.value) })} />
        </label>}
      </fieldset>
      <details open={revision ? true : undefined}>
        <summary>Extra evidence (optional)</summary>
        <p>If someone ran a listening check with you, you can record that result here.</p>
        <EvidenceForm lesson={lesson} record={record} />
      </details>
      <div className="inset" role="status">
        <strong>{draft.checks.length} check attempts in this draft</strong>
        <ul>{oral.map(({ skill, check }) => <li key={skill}>{skillLabels[skill]}: {check
          ? check.score === undefined ? `${check.correct ? 'correct' : 'incorrect'} (${sourceLabels[check.source]})` : `${check.score}/4 (${sourceLabels[check.source]})`
          : 'Not assessed'}</li>)}</ul>
      </div>
      <label>Notes, errors and next action (optional)<textarea value={draft.notes} maxLength={2000}
        onChange={event => setDraft({ notes: event.target.value })} /></label>
      {revision && saveButton}
    </form>
  </section>
}

function newDraft(lesson: Lesson, revision?: Session): Session {
  const id = recordId('session')
  if (revision) return {
    ...revision, id, replaces: revision.id,
    createdAt: new Date(Math.max(Date.now(), Date.parse(revision.createdAt) + 1)).toISOString(),
  }
  return {
    id, replaces: null, createdAt: new Date().toISOString(), date: jstDate(), lessonId: lessonId(lesson.day), lessonVersion: lesson.version,
    rubricVersion: 1, minutes: { ...zeroMinutes }, introduced: [], checks: [], notes: '', interviewPractice: null, introSeconds: null, conversation: null,
  }
}

const assessmentLabels = { met: 'Passed', practice: 'Retake required', unassessed: 'Not assessed' }

function DailyResults({ lesson, assessment, hasDraft, saved, schedule, moveTo, busy, saveError, studyMs }: {
  lesson: Lesson; assessment: DailyAssessment; hasDraft: boolean; saved: boolean; schedule: LessonSchedule; moveTo: MoveTo
  busy: boolean; saveError: string; studyMs: number
}) {
  const { marks, metCount, targetCount, kanaTotal, bestKana, studyMinutes } = assessment
  const targets = {
    kana: `${minimumKanaCorrect(kanaTotal)} of ${kanaTotal} taught kana in one run (${Math.round(kanaPassRatio * 100)}% minimum)${bestKana === null ? '' : ` · best complete score ${bestKana}/${kanaTotal}`}`,
    reading: 'Correctly answer the lesson’s reading check.',
    listening: 'Understand the spoken prompt. A repeat is allowed.',
    speaking: `${lesson.guide.expectations.speaking.focus} Record a result of ${supportedPassScore}/4 or higher.`,
  }
  const nextLesson = lessons[lesson.day]
  return <section className="panel assessment-results study-activity" id="activity-results" tabIndex={-1} aria-labelledby="assessment-results-title" data-study-activity="">
    <p className="eyebrow">Daily assessment</p>
    <h2 id="assessment-results-title">Did you meet today’s targets?</h2>
    {saved && <p role="status"><strong>Study session saved.</strong> {schedule.complete ? 'All four passes are recorded.' : 'You can come back to any check still open below.'}</p>}
    <p><strong>{assessment.complete ? 'Assessment passed' : 'Pass all four checks to advance'}</strong>.
      {' '}{assessment.complete && hasDraft ? 'Save the session to update lesson access.' : !assessment.complete ? 'Keep your passes and retake only the checks you missed.' : 'Your passing results are recorded.'}</p>
    <p role="status"><strong>{metCount} of {targetCount} targets met</strong> · {studyMinutes}/{dailyMinutes} study minutes recorded for this lesson</p>
    <dl className="assessment-list">
      {(Object.keys(marks) as (keyof typeof marks)[]).map(skill => <div key={skill}>
        <dt>{skillLabels[skill]}</dt>
        <dd><span className="schedule-badge" data-status={marks[skill]}>{assessmentLabels[marks[skill]]}</span> <span>{targets[skill]}</span>
          {marks[skill] !== 'met' && <div>
            <button type="button" onClick={() => moveTo(`check-${skill}`)}>
              {marks[skill] === 'practice' ? 'Retake' : 'Open'} {skill} check
            </button>
          </div>}
        </dd>
      </div>)}
    </dl>
    {studyMs >= 1000 && <p>Time tracked this session: <strong>{studyTimeLabel(studyMs)}</strong></p>}
    <div className="actions">
      {schedule.complete && nextLesson && <a className="button primary" href={lessonPath(nextLesson)}>Open Day {nextLesson.day}</a>}
      <button className={schedule.complete && nextLesson ? undefined : 'primary'} type="submit" form={sessionFormId} disabled={busy}>
        {busy ? 'Saving…' : 'Save session'}
      </button>
      <button type="button" onClick={() => moveTo('log')}>Review time or add notes</button>
      <a href="#progress">View saved progress</a>
    </div>
    {saveError && <p className="error">{saveError}</p>}
  </section>
}

type LessonViewProps = {
  lesson: Lesson; preferences: Preferences; audio: Audio;
  reviewIds: string[]; schedule: LessonSchedule; savedSessions: Session[];
  onSave: (session: Session) => Promise<void>; revision?: Session; cloud?: DraftConnection; profile?: LearnerProfile
}

export function LessonView(props: LessonViewProps) {
  const [saveCount, setSaveCount] = useState(0)
  useEffect(() => {
    if (saveCount > 0) goToActivity('results')
  }, [saveCount])
  return <LessonWorkspace key={saveCount} {...props} saved={saveCount > 0} onFinished={() => setSaveCount(count => count + 1)} />
}

function LessonWorkspace({ lesson, preferences, audio, reviewIds, schedule, savedSessions, onSave, revision, cloud, profile, saved, onFinished }: LessonViewProps & {
  saved: boolean; onFinished: () => void
}) {
  const key = draftKey({ lessonId: lessonId(lesson.day), lessonVersion: lesson.version, replaces: revision?.id ?? null })
  const workspace = useStudyDraft(key, () => ({ session: newDraft(lesson, revision), kana: null, resume: resumeAt(revision ? 'log' : 'plan') }), cloud)
  const draft = workspace.draft.session
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const timer = useStudyTimer(draft.id, draft.date, !revision, (time, id, date) => workspace.edit(current => {
    if (current.session.id !== id || current.session.date !== date) return current
    const timed = addStudyTime(current, time)
    if (current.resume.mode !== 'study' || current.resume.activity || timed === current) return timed
    const activity = blocks.find(([key]) => time[key] > 0)?.[0]
    return activity ? { ...timed, resume: resumeAt(activity) } : timed
  }), lessonActivityInView)
  const studyMs = sumStudyTime(draftStudyTime(workspace.draft)) + timer.pendingMs

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setMessage('')
    if (!revision && studyMs < 1000 && !draft.checks.length && !draft.notes.trim() && !draft.introduced.length && !draft.completedActivities?.length) {
      setMessage('There’s nothing to save yet. Open a study step or record an attempt first.')
      return
    }
    setBusy(true)
    timer.hold()
    try {
      await workspace.finish(onSave)
      audio.stop()
      if (revision) window.location.hash = 'progress'
      else onFinished()
    } catch (error) {
      timer.release()
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const record = (check: Check, section: LessonSection) => workspace.edit(current => ({
    ...current, resume: resumeAt(section), session: { ...current.session, checks: [...current.session.checks, check] },
  }))
  const changeKana = (kana: KanaRun | null, check?: Check) => workspace.edit(current => ({
    ...current, kana, resume: resumeAt('check-kana'),
    session: check ? { ...current.session, checks: [...current.session.checks, check] } : current.session,
  }))
  const priorSessions = savedSessions.filter(session => session.id !== draft.id)
  const assessment = lessonResult(lesson, [...priorSessions, draft])
  const savedSteps = completedStudySteps(lesson, priorSessions)
  const steps = new Set([...savedSteps, ...(draft.completedActivities ?? [])])
  const moveTo: MoveTo = (section, completed) => {
    audio.stop()
    if (timer.status === 'away' && (section === 'results' || section === 'log')) timer.toggleAway()
    if (goToActivity(section) && section !== 'plan' && (workspace.hasDraft || completed)) {
      const resume = resumeAt(section)
      const markDone = completed && !steps.has(completed)
      workspace.edit(current => {
        if (!markDone && current.resume.mode === resume.mode && current.resume.check === resume.check && current.resume.activity === resume.activity) return current
        return {
          ...current, resume,
          session: markDone ? { ...current.session, completedActivities: updateCompletedActivities(current.session, completed, true) } : current.session,
        }
      })
    }
  }
  const resume = workspace.draft.resume
  const unfinished = blocks.find(([activity]) => !steps.has(activity))
  const start = reviewIds.length > 0 ? 'review' : unfinished?.[0] ?? 'results'
  const resumeSection = lessonSection(resume.mode, resume.mode === 'check' ? resume.check : resume.activity)
  const canResume = workspace.hasDraft && resumeSection && (resumeSection !== 'review' || reviewIds.length > 0)
  return <div className="course-layout lesson-course">
    <section className="lesson-cover course-cover" data-study-activity="">
      <div>
        <p className="eyebrow">Week 1 <span aria-hidden="true">·</span> Day {String(lesson.day).padStart(2, '0')} <span aria-hidden="true">·</span> {dailyMinutes} minutes</p>
        <h1>{lesson.title}</h1>
        {schedule.scheduledDate ? <LessonDate schedule={schedule} /> : <a className="cover-date-link" href={studyPlanLink}>Set your study start date (JST)</a>}
        <p className="cover-summary">{lesson.guide.summary}</p>
        {!revision && <div className="actions lesson-shortcuts">
          <button className="cover-cta" type="button" onClick={() => {
            if (canResume) {
              audio.stop()
              goToActivity(resumeSection)
            } else moveTo(start)
          }}>{canResume ? 'Continue where you left off' : start === 'review' ? 'Start with review' : start === 'results' ? 'Review today’s results' : `Start: ${unfinished?.[1]}`}</button>
          <button className="cover-link" type="button" onClick={() => moveTo('plan')}>See today’s plan</button>
        </div>}
      </div>
      <span className="cover-kana" lang="ja" aria-hidden="true">{kanaFor(lesson)[0].glyph}</span>
    </section>
    {!revision && <CourseTimer timer={timer} ms={studyMs} context={`this session · ${dailyMinutes} min plan`}
      active={timer.inPractice || timer.status === 'away' || timer.status === 'different-date'}>
      <nav className="lesson-shortcuts" aria-label="Lesson shortcuts">
        <button className="course-link" type="button" onClick={() => moveTo('results')}>Results</button>
        <button className="course-link" type="submit" form={sessionFormId} disabled={busy || !workspace.hasDraft}>Save session</button>
      </nav>
    </CourseTimer>}
    {workspace.status && <p role="status" className="draft-status">{workspace.status}</p>}
    {workspace.needsSync && <div className="actions">
      {workspace.status === studyConflict ? <button type="button" onClick={() => {
        if (window.confirm('Discard this tab’s unsynced draft and load the latest synced draft?')) {
          void workspace.reload().catch(error => setMessage(errorMessage(error)))
        }
      }}>Reload synced draft</button> : <button type="button" onClick={() => void workspace.flush().catch(() => {})}>Retry draft sync</button>}
    </div>}
    {!revision && <>
      <LessonStudy exercise={{ lesson, preferences, audio, run: workspace.draft.kana, changeKana, recorded: draft.checks, marks: assessment.marks }}
        reviewIds={reviewIds} record={record} profile={profile} steps={steps} moveTo={moveTo} timer={timer} />
      <DailyResults lesson={lesson} assessment={assessment} hasDraft={workspace.hasDraft} saved={saved} schedule={schedule} moveTo={moveTo}
        busy={busy} saveError={message} studyMs={studyMs} />
    </>}
    <SessionForm draft={draft} setDraft={patch => {
      if (patch.minutes || patch.date !== undefined) timer.hold()
      workspace.edit(current => ({
        ...current, ...(patch.minutes && { studyMs: undefined }), resume: resumeAt('log'), session: { ...current.session, ...patch },
      }))
      if (patch.minutes || patch.date !== undefined) timer.release()
    }}
      lesson={lesson} record={check => record(check, 'log')} save={save} busy={busy} revision={revision} synced={!!cloud} studyMs={studyMs} message={message} />
  </div>
}
