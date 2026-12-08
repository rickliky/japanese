import { useState, type FormEvent, type ReactNode } from 'react'
import { blocks, dailyMinutes, kanaPassRatio, rubric, skillLabels, sourceLabels, supportedPassScore, type Activity } from '../content/curriculum.ts'
import { friendSheet, interviewBank, lessonId, lessons, type Lesson } from '../content/lessons.ts'
import { Checks, ReviewDeck } from './checks.tsx'
import { draftKey, type CheckKind, type KanaRun } from './draft.ts'
import { AudioButtons, Japanese, PhraseView, PronunciationButton, type Audio, type Preferences } from './japanese.tsx'
import { PersonalPractice } from './learner-profile.tsx'
import { completedStudySteps, introducedBy, kanaFor, lessonResult, minimumKanaCorrect, quizId, scheduleLabels, type DailyAssessment, type LessonSchedule } from './learning.ts'
import { formatStudyDate, jstDate, totalMinutes, zeroMinutes, type Assistance, type Check, type Score, type Session, type Source } from './progress.ts'
import type { LearnerProfile } from './profile.ts'
import { errorMessage, recordId } from './storage.ts'
import { StudyFocus } from './study-focus.tsx'
import { studyConflict } from './sync.ts'
import { useStudyDraft, type DraftConnection } from './use-draft.ts'

export const lessonPath = (lesson: Lesson, mode: 'study' | 'check' | 'log' = 'study', section?: CheckKind | Activity | 'review') =>
  `#lesson/${lessonId(lesson.day)}/${mode}${section ? `/${section}` : ''}`
export const studyPlanLink = '#progress/plan'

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

function StudyGuide({ lesson, reviewCount, completed, marks }: {
  lesson: Lesson; reviewCount: number; completed: ReadonlySet<Activity>; marks: DailyAssessment['marks']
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
        {reviewCount > 0 && <button type="button" className="review-shortcut" onClick={() => goToActivity('review')}>
          Start with review · {reviewCount} due
        </button>}
      </div>
      <p><strong>{completed.size} of {blocks.length} study steps done.</strong> Tap a step to jump to it, then mark it done when you finish.</p>
      {reviewCount > 0 && <p>Use the first few minutes to recall due items within today’s vocabulary time.</p>}
      <ol className="activity-plan">
        {blocks.map(([key, title, minutes], index) => {
          const step = completed.has(key) ? 'done' : key === next ? 'next' : 'todo'
          const skill = assessmentForStep[key]
          const mark = skill ? marks[skill] : undefined
          return <li key={key}>
            <button type="button" data-step={step} onClick={() => goToActivity(key)}>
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
      <a href={lessonPath(lesson, 'check')}>Open daily assessment</a>
    </section>
  </>
}

export function goToActivity(activity: string) {
  const section = document.getElementById(`activity-${activity}`)
  if (!section) return false
  section.focus({ preventScroll: true })
  section.scrollIntoView()
  return true
}

type StepChecklist = { saved: ReadonlySet<Activity>; completed: ReadonlySet<Activity>; toggle: (key: Activity, checked: boolean) => void }

function updateCompletedActivities(session: Session, key: Activity, checked: boolean) {
  const completed = new Set(session.completedActivities ?? [])
  if (checked) completed.add(key)
  else completed.delete(key)
  return [...completed]
}

function ActivitySection({ activity, title, lesson, steps, children }: {
  activity: Activity; title: string; lesson: Lesson; steps: StepChecklist; children: ReactNode
}) {
  const index = blocks.findIndex(([key]) => key === activity)
  const id = `activity-${activity}`
  return <section className="panel study-activity" id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
    <p className="eyebrow">{String(index + 1).padStart(2, '0')} · {blocks[index][2]} minutes</p>
    <h2 id={`${id}-title`}>{title}</h2>
    <StudyFocus expectation={lesson.guide.expectations[activity]} />
    {children}
    <div className="actions step-footer">
      <label className="toggle"><input type="checkbox" checked={steps.completed.has(activity)} disabled={steps.saved.has(activity)}
        onChange={event => steps.toggle(activity, event.target.checked)} />
        {steps.saved.has(activity) ? 'Done in a saved session' : 'Mark this study step done'}
      </label>
      <button type="button" onClick={() => goToActivity('plan')}>Back to plan</button>
    </div>
  </section>
}

function LessonStudy({ lesson, preferences, audio, reviewIds, record, profile, steps, marks }: {
  lesson: Lesson; preferences: Preferences; audio: Audio; reviewIds: string[]; record: (check: Check) => void
  profile?: LearnerProfile; steps: StepChecklist; marks: DailyAssessment['marks']
}) {
  const priority = new Set(lesson.guide.priorityWords)
  const sortedWords = lesson.vocabulary.slice().sort(([a], [b]) => Number(priority.has(b)) - Number(priority.has(a)))
  return <>
    <StudyGuide lesson={lesson} reviewCount={reviewIds.length} completed={steps.completed} marks={marks} />
    {reviewIds.length > 0 && <section className="panel study-activity" id="activity-review" tabIndex={-1} aria-labelledby="activity-review-title">
      <h2 id="activity-review-title">Begin with retrieval</h2>
      <StudyFocus expectation={{
        focus: 'Say the answer from memory before you reveal it.',
        enough: 'Spend the first few minutes of vocabulary time on due items. Mark the ones you needed help with.',
        later: 'Clearing every due card or getting every answer right before you move on.',
      }} />
      <ReviewDeck ids={reviewIds} record={record} preferences={preferences} audio={audio} />
    </section>}
    <ActivitySection activity="kana" title="Kana and reading" lesson={lesson} steps={steps}>
      <div className="kana-grid">
        {kanaFor(lesson).map(item => <button className="kana-tile" type="button" key={item.id}
          disabled={!audio.canPlay(item.glyph)} aria-label={`Play ${item.glyph}`} onClick={() => audio.play(item.glyph)}>
          <span className="glyph" lang="ja">{item.glyph}</span>
          {preferences.romaji && <span>{item.reading}</span>}
        </button>)}
      </div>
      <p>{lesson.readingTip}</p>
      <a className="button" href={lessonPath(lesson, 'check', 'kana')} onClick={audio.stop}>Open kana check</a>
    </ActivitySection>
    <ActivitySection activity="vocabulary" title="Vocabulary and useful phrases" lesson={lesson} steps={steps}>
      <div className="phrase-grid">{sortedWords.map(([id, ...phrase]) => <PhraseView key={id} phrase={phrase} preferences={preferences} audio={audio} priority={priority.has(id)} />)}</div>
      <h3>Put the words together</h3>
      <div className="phrase-grid">{lesson.phrases.map(phrase => <PhraseView key={phrase[0]} phrase={phrase} preferences={preferences} audio={audio} />)}</div>
      <a className="button" href={lessonPath(lesson, 'check', 'vocabulary')}>Practise vocabulary recall</a>
    </ActivitySection>
    <ActivitySection activity="grammar" title={lesson.grammar.title} lesson={lesson} steps={steps}>
      <p>{lesson.grammar.explanation}</p>
      <p><strong>Try it:</strong> {lesson.grammar.prompt}</p>
      <a className="button" href={lessonPath(lesson, 'check', 'grammar')}>Try the grammar exercise</a>
    </ActivitySection>
    <ActivitySection activity="listening" title="Listening and shadowing" lesson={lesson} steps={steps}>
      <p>Try the audio-only check first. Then come back here: play the model slowly and echo it. When you’re comfortable, play it at natural speed and speak along.</p>
      <a className="button" href={lessonPath(lesson, 'check', 'listening')} onClick={audio.stop}>Open audio-only check</a>
      <AudioButtons audio={audio} text={(lesson.phrases[0] ?? lesson.interviewModel)[0]} />
      <details><summary>Show shadowing text</summary>
        <PhraseView phrase={lesson.phrases[0] ?? lesson.interviewModel} preferences={preferences} />
      </details>
      <p className="muted">Use the audio to practise listening and shadowing. Ask a partner for feedback on your own pronunciation.</p>
    </ActivitySection>
    <ActivitySection activity="speaking" title="Speaking practice" lesson={lesson} steps={steps}>
      <PersonalPractice day={lesson.day} profile={profile} preferences={preferences} />
      <p>{lesson.speaking}</p>
      <p>Take 5–10 minutes with a Japanese-speaking friend. If no one is available, use a voice tutor or record yourself and label that practice accordingly.</p>
      <FriendSheet lesson={lesson} />
    </ActivitySection>
    <ActivitySection activity="interview" title="Interview practice and wrap-up" lesson={lesson} steps={steps}>
      <InterviewPrompt lesson={lesson} preferences={preferences} audio={audio} profile={profile} />
      <p>Do the reading check, then log actual time and how much help you needed.</p>
      <div className="actions">
        <a className="button" href={lessonPath(lesson, 'check', 'reading')}>Open reading check</a>
        <a className="button primary" href={lessonPath(lesson, 'log')}>Log and save session</a>
      </div>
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

export function InterviewPrompt({ lesson, preferences, audio, profile }: { lesson: Lesson; preferences: Preferences; audio: Audio; profile?: LearnerProfile }) {
  const question = interviewBank[lesson.interviewId]
  return <>
    <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>
    {preferences.english && <p>{question.english}</p>}
    <PronunciationButton audio={audio} text={question.japanese} />
    <p>Answer in 10–15 seconds using only true facts. If the prompt is a repair phrase, practise saying it politely after an unclear question.</p>
    {lesson.day === 1 && <PersonalPractice day={lesson.day} profile={profile} preferences={preferences} />}
    <details><summary>Show a short model after your attempt</summary><PhraseView phrase={lesson.interviewModel} preferences={preferences} audio={audio} /></details>
  </>
}

type EvidenceSkill = 'listening' | 'speaking' | 'pronunciation' | 'interview'
const oralSkills: EvidenceSkill[] = ['listening', 'speaking', 'pronunciation', 'interview']

function EvidenceForm({ lesson, record }: { lesson: Lesson; record: (check: Check) => void }) {
  const [skill, setSkill] = useState<EvidenceSkill>('speaking')
  const [score, setScore] = useState<Score | null>(null)
  const [source, setSource] = useState<Source>('self-report')
  const [notes, setNotes] = useState('')
  const [plays, setPlays] = useState('')
  const available = skill === 'pronunciation'
    ? ['native-feedback', 'assessable-audio'] as const
    : ['self-report', 'native-feedback', 'assessable-audio'] as const

  function addEvidence() {
    if (score === null) return
    record({
      itemId: skill === 'interview' ? lesson.interviewId : quizId(lesson, skill),
      skill, mode: skill === 'listening' ? 'recognition' : 'application',
      assistance: score === 1 ? 'substantial' : score === 2 ? 'some' : 'none',
      source, score, notes,
      ...(skill === 'listening' && plays !== '' ? { plays: Number(plays) } : {}),
    })
    setScore(null)
    setNotes('')
    setPlays('')
  }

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
      <label>Evidence source
        <select value={source} onChange={event => setSource(event.target.value as Source)}>
          {available.map(entry => <option key={entry} value={entry}>{sourceLabels[entry]}</option>)}
        </select>
      </label>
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
    <label>Evidence notes (optional)<textarea maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
    <button type="button" disabled={score === null || (skill === 'listening' && plays !== '' && (!Number.isInteger(Number(plays)) || Number(plays) < 1))}
      onClick={addEvidence}>Add evidence to draft</button>
  </fieldset>
}

function SessionForm({ draft, setDraft, lesson, record, save, busy, revision, synced }: {
  draft: Session; setDraft: (patch: Partial<Session>) => void; lesson: Lesson; record: (check: Check) => void;
  save: (event: FormEvent) => void; busy: boolean; revision?: Session; synced: boolean
}) {
  const itemIds = introducedBy(lesson)
  const oral = oralSkills.map(skill => ({
    skill, check: draft.checks.findLast(check => check.skill === skill),
  }))
  return <section className="panel">
    <h2>{revision ? 'Correct a saved session' : 'Study session log'}</h2>
    {revision
      ? <p>This correction will supersede the original in totals. Both versions stay in history.</p>
      : <ol className="log-guide">
        <li>Enter the minutes you actually studied.</li>
        <li>Add a speaking result below. If a friend ran the listening check, add that result too.</li>
        <li>Tick the review box for the material you studied, then save. Your checks already in this draft will be saved with it.</li>
      </ol>}
    <form onSubmit={save} className="stack">
      <label>Study date (JST)<input type="date" required max={jstDate()} value={draft.date} onChange={event => setDraft({ date: event.target.value })} /></label>
      <fieldset>
        <legend>Actual activity minutes</legend>
        <div className="form-grid">
          {blocks.map(([key, name, planned]) => <label key={key}>{name} <small>· plan {planned}</small>
            <input type="number" inputMode="numeric" min="0" max="1440" step="1" value={draft.minutes[key] || ''}
              onChange={event => setDraft({ minutes: { ...draft.minutes, [key]: Number(event.target.value) } })} />
          </label>)}
        </div>
        <p><strong>{totalMinutes(draft.minutes)} minutes</strong> logged in this draft</p>
      </fieldset>
      {revision && <fieldset>
        <legend>Study steps done</legend>
        {blocks.map(([key, name]) => <label className="toggle" key={key}>
          <input type="checkbox" checked={draft.completedActivities?.includes(key) ?? false}
            onChange={event => setDraft({ completedActivities: updateCompletedActivities(draft, key, event.target.checked) })} />
          {name}
        </label>)}
      </fieldset>}
      {itemIds.length > 0 && <label className="toggle"><input type="checkbox" checked={itemIds.every(id => draft.introduced.includes(id))}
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
      <EvidenceForm lesson={lesson} record={record} />
      <div className="inset" role="status">
        <strong>{draft.checks.length} check attempts in this draft</strong>
        <ul>{oral.map(({ skill, check }) => <li key={skill}>{skillLabels[skill]}: {check
          ? check.score === undefined ? `${check.correct ? 'correct' : 'incorrect'} (${sourceLabels[check.source]})` : `${check.score}/4 (${sourceLabels[check.source]})`
          : 'Not assessed'}</li>)}</ul>
      </div>
      <label>Notes, errors and next action (optional)<textarea value={draft.notes} maxLength={2000}
        onChange={event => setDraft({ notes: event.target.value })} /></label>
      <button className="primary" disabled={busy} type="submit">
        {busy ? 'Saving…' : `Save ${revision ? 'correction' : 'study session'} ${synced ? 'and sync' : 'locally'}`}
      </button>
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

const lessonModes = [
  ['study', 'Study', 'Follow the plan'],
  ['check', 'Daily check', 'Try it from memory'],
  ['log', 'Session log', 'Save what you did'],
] as const

const practiceSection: Record<CheckKind, Activity> = {
  kana: 'kana', vocabulary: 'vocabulary', grammar: 'grammar', listening: 'listening', reading: 'interview',
}

const assessmentLabels = { met: 'Passed', practice: 'Retake required', unassessed: 'Not assessed' }

function DailyResults({ lesson, assessment, hasDraft, active }: {
  lesson: Lesson; assessment: DailyAssessment; hasDraft: boolean; active: CheckKind | 'log'
}) {
  const { marks, metCount, targetCount, kanaTotal, bestKana, studyMinutes } = assessment
  const targets = {
    kana: `${minimumKanaCorrect(kanaTotal)} of ${kanaTotal} taught kana in one run (${Math.round(kanaPassRatio * 100)}% minimum)${bestKana === null ? '' : ` · best complete score ${bestKana}/${kanaTotal}`}`,
    reading: 'Correctly answer the lesson’s reading check.',
    listening: 'Understand the spoken prompt. A repeat is allowed.',
    speaking: `${lesson.guide.expectations.speaking.focus} Record a result of ${supportedPassScore}/4 or higher in Session log.`,
  }
  return <section className="panel assessment-results" aria-labelledby="assessment-results-title">
    <p className="eyebrow">Daily assessment</p>
    <h2 id="assessment-results-title">Did you meet today’s targets?</h2>
    <p><strong>{assessment.complete ? 'Assessment passed' : 'Pass all four checks to advance'}</strong>.
      {' '}{assessment.complete && hasDraft ? 'Save the session to update lesson access.' : !assessment.complete ? 'Keep your passes and retake only the checks you missed.' : 'Your passing results are recorded.'}</p>
    <p role="status"><strong>{metCount} of {targetCount} targets met</strong> · {studyMinutes}/{dailyMinutes} study minutes recorded for this lesson</p>
    <dl className="assessment-list">
      {(Object.keys(marks) as (keyof typeof marks)[]).map(skill => <div key={skill}>
        <dt>{skillLabels[skill]}</dt>
        <dd><span className="schedule-badge" data-status={marks[skill]}>{assessmentLabels[marks[skill]]}</span> <span>{targets[skill]}</span>
          {marks[skill] !== 'met' && active !== (skill === 'speaking' ? 'log' : skill) && <div>
            <a href={skill === 'speaking' ? lessonPath(lesson, 'log') : lessonPath(lesson, 'check', skill)}>
              {marks[skill] === 'practice' ? 'Retake' : 'Open'} {skill} check
            </a>
          </div>}
        </dd>
      </div>)}
    </dl>
    <p className="muted">{hasDraft ? 'You can save your work before passing, then come back to retake a check.' : 'Vocabulary, grammar and interview practice guide what to review.'}</p>
  </section>
}

export function LessonView({ lesson, mode, checkKind, preferences, audio, reviewIds, schedule, savedSessions, onSave, revision, cloud, profile }: {
  lesson: Lesson; mode: 'study' | 'check' | 'log'; preferences: Preferences; audio: Audio;
  checkKind: CheckKind; reviewIds: string[]; schedule: LessonSchedule; savedSessions: Session[];
  onSave: (session: Session) => Promise<void>; revision?: Session; cloud?: DraftConnection; profile?: LearnerProfile
}) {
  const key = draftKey({ lessonId: lessonId(lesson.day), lessonVersion: lesson.version, replaces: revision?.id ?? null })
  const resume = { mode, check: checkKind }
  const workspace = useStudyDraft(key, () => ({ session: newDraft(lesson, revision), kana: null, resume }), cloud)
  const draft = workspace.draft.session
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    if (!revision && !totalMinutes(draft.minutes) && !draft.checks.length && !draft.notes.trim() && !draft.introduced.length && !draft.completedActivities?.length) {
      setMessage('Add actual study minutes, a check, a completed step, or notes before saving.')
      return
    }
    setBusy(true)
    try {
      await workspace.finish(onSave)
      window.location.hash = 'progress'
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const record = (check: Check) => workspace.edit(current => ({
    ...current, resume, session: { ...current.session, checks: [...current.session.checks, check] },
  }))
  const changeKana = (kana: KanaRun | null, check?: Check) => workspace.edit(current => ({
    ...current, kana, resume,
    session: check ? { ...current.session, checks: [...current.session.checks, check] } : current.session,
  }))
  const priorSessions = savedSessions.filter(session => session.id !== draft.id)
  const assessment = lessonResult(lesson, [...priorSessions, draft])
  const savedSteps = completedStudySteps(lesson, priorSessions)
  const steps: StepChecklist = {
    saved: savedSteps,
    completed: new Set([...savedSteps, ...(draft.completedActivities ?? [])]),
    toggle: (key, checked) => workspace.edit(current => ({
      ...current, resume,
      session: { ...current.session, completedActivities: updateCompletedActivities(current.session, key, checked) },
    })),
  }
  const results = mode !== 'study' && !revision
    ? <DailyResults lesson={lesson} hasDraft={workspace.hasDraft} active={mode === 'log' ? 'log' : checkKind} assessment={assessment} />
    : null
  return <>
    <section className={`lesson-cover${mode === 'study' ? '' : ' lesson-cover-compact'}`}>
      <div>
        <p className="eyebrow">Week 1 <span aria-hidden="true">·</span> Day {String(lesson.day).padStart(2, '0')} <span aria-hidden="true">·</span> {dailyMinutes} minutes</p>
        <h1>{lesson.title}</h1>
        {schedule.scheduledDate ? <LessonDate schedule={schedule} /> : <a className="cover-date-link" href={studyPlanLink}>Set your study start date (JST)</a>}
        <p className="cover-summary">{lesson.guide.summary}</p>
        {mode === 'study' && <button className="cover-cta" type="button" onClick={() => goToActivity('plan')}>See today’s plan <span aria-hidden="true">↓</span></button>}
      </div>
      <span className="cover-kana" lang="ja" aria-hidden="true">{kanaFor(lesson)[0].glyph}</span>
    </section>
    {!revision && <nav className="lesson-modes" aria-label="Lesson modes">
      {lessonModes.map(([entry, label, description], index) => <a className="lesson-mode" key={entry}
        aria-current={mode === entry ? 'page' : undefined} href={lessonPath(lesson, entry)} onClick={audio.stop}>
        <span className="mode-number" aria-hidden="true">{index + 1}</span>
        <span><strong>{label}</strong><span className="mode-description" aria-hidden="true">{description}</span></span>
      </a>)}
    </nav>}
    {workspace.status && <p role="status" className="draft-status">{workspace.status}</p>}
    {workspace.needsSync && <div className="actions">
      {workspace.status === studyConflict ? <button type="button" onClick={() => {
        if (window.confirm('Discard this tab’s unsynced draft and load the latest synced draft?')) {
          void workspace.reload().catch(error => setMessage(errorMessage(error)))
        }
      }}>Reload synced draft</button> : <button type="button" onClick={() => void workspace.flush().catch(() => {})}>Retry draft sync</button>}
    </div>}
    {mode === 'study' && <LessonStudy lesson={lesson} preferences={preferences} audio={audio} reviewIds={reviewIds}
      record={record} profile={profile} steps={steps} marks={assessment.marks} />}
    {mode === 'check' && <>
      <Checks lesson={lesson} preferences={preferences} audio={audio} record={record} kind={checkKind}
        run={workspace.draft.kana} changeKana={changeKana} recorded={draft.checks} marks={assessment.marks} linkTo={kind => lessonPath(lesson, 'check', kind)} />
      {results}
      <div className="actions">
        <a className="button" href={lessonPath(lesson, 'study', practiceSection[checkKind])} onClick={audio.stop}>Back to this activity</a>
        <a className="button primary" href={lessonPath(lesson, 'log')} onClick={audio.stop}>Open session log</a>
      </div>
    </>}
    {mode === 'log' && <SessionForm draft={draft} setDraft={patch => workspace.edit(current => ({
      ...current, resume, session: { ...current.session, ...patch },
    }))}
      lesson={lesson} record={record} save={save} busy={busy} revision={revision} synced={!!cloud} />}
    {mode === 'log' && results}
    {message && <p role="alert" className="error">{message}</p>}
  </>
}
