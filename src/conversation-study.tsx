import { useRef, useState, type FormEvent } from 'react'
import { baselineClues, coachClues, coachPhrases, coachTutorPrompt, kanaClues, type ConversationClue, type ConversationFocus } from '../content/conversation.ts'
import { conversationFocuses, encounterDays, encounterHelp, encounterRoles, independentConversation, latestConversationReview,
  recordConversationAttempt, recordConversationReflection, recordConversationTime, setConversationPlan, studyLengths,
  type ConversationAnswer, type ConversationAttempt, type ConversationReflection, type ConversationStudy, type ConversationTime } from './conversation-progress.ts'
import { minuteMs, sumStudyTime } from './draft.ts'
import { AudioButtons, Japanese, PhraseView, type Audio, type Preferences } from './japanese.tsx'
import { shuffled } from './learning.ts'
import { goToActivity } from './lesson.tsx'
import { addDays, formatStudyDate, jstDate } from './progress.ts'
import { errorMessage } from './storage.ts'
import { useStudyTimer } from './use-study-timer.ts'

type SaveStudy = (update: (study: ConversationStudy) => ConversationStudy) => Promise<unknown>
type LearnerAudio = { audio: Audio; preferences: Preferences }
const focusLabels: Record<ConversationFocus, string> = {
  listening: 'Hear the main message and the detail that changed.',
  speaking: 'Start an exchange and ask for one improvement.',
  clarification: 'Ask for repetition or check the important detail back.',
}
const speakingLabels = ['Tried but could not reply yet', 'Needed the model', 'Partly answered or needed a hint', 'Answered without a model', 'Adapted independently']

export function ConversationStudyView({ id, name, study, today, save, audio, preferences, readCurrent }: LearnerAudio & {
  id: string; name: string; study: ConversationStudy; today: string; save: SaveStudy; readCurrent: () => Promise<ConversationStudy>
}) {
  const queued = useRef<ConversationTime[]>([])
  const [timeError, setTimeError] = useState('')
  const [exportError, setExportError] = useState('')
  const playback = { audio, preferences }
  const review = latestConversationReview(study)
  const baselineDone = baselineClues.every(clue => study.attempts.some(attempt => attempt.clueId === clue.id))
  const nextTask = !baselineDone ? 'Start or finish the short check-in to see which clues you handle independently.'
    : review && review.date <= today ? `Review due: ${focusLabels[review.focus]}`
    : 'Rehearse asking a coach for one thing to improve.'

  function syncTime() {
    const entries = queued.current
    if (!entries.length) return
    void save(current => recordConversationTime(current, entries)).then(() => {
      const synced = new Set(entries.map(entry => entry.id))
      queued.current = queued.current.filter(entry => !synced.has(entry.id))
      setTimeError('')
    }, () => setTimeError('Some study time has not synced. Retry before leaving this tab.'))
  }

  const timer = useStudyTimer(id, today, true, (time, _, date) => {
    queued.current = [...queued.current, { id: crypto.randomUUID(), date, ms: sumStudyTime(time) }]
    syncTime()
  })
  const tracked = study.time.filter(entry => entry.date === today).reduce((total, entry) => total + entry.ms, timer.pendingMs)
  async function exportProgress() {
    setExportError('')
    try {
      const data = await readCurrent()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `conversation-study-${today}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setExportError(errorMessage(error))
    }
  }

  return <>
    <section className="lesson-cover">
      <div><p className="eyebrow">Conversation first · Week 1</p>
        <h1>Today’s Conversation Practice</h1>
        <p className="cover-summary">Welcome, <bdi>{name}</bdi>. Listen for what matters, say one useful reply, and take it into your next conversation.</p>
      </div>
      <span className="cover-kana" aria-hidden="true">話</span>
    </section>
    <section className="panel study-timer" aria-label="Conversation study timer">
      <div><strong>{Math.floor(tracked / minuteMs)} min {String(Math.floor(tracked / 1000) % 60).padStart(2, '0')} sec</strong> today{study.settings.minutes ? ` · ${study.settings.minutes} min plan` : ''}
        <div className="muted">Practice time syncs automatically. It pauses when you leave the tab or stop interacting.</div></div>
      <button type="button" onClick={timer.togglePause}>{timer.status === 'paused' ? 'Resume timer' : 'Pause timer'}</button>
      {timeError && <><p role="alert">{timeError}</p><button type="button" onClick={syncTime}>Retry timing sync</button></>}
    </section>
    <section className="panel finish-target">
      <h2>What to do today</h2>
      <p>{nextTask} One understandable reply or a clarification request is enough to try in a real conversation.</p>
      {study.settings.minutes && <p>For your {study.settings.minutes}-minute plan, try about {study.settings.minutes * .4} minutes
        each of listening and speaking. Use the rest for review and brief grammar help when it’s useful.</p>}
      <p>Keep study time and real encounters separate. Writing, perfect particles, and catching every word can wait.</p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => goToActivity(!baselineDone ? 'conversation-check-in'
          : review && review.date <= today ? 'conversation-review' : 'conversation-coach')}>Go to next practice</button>
        <button type="button" onClick={() => goToActivity('conversation-reflection')}>Log a real encounter</button>
      </div>
      <details><summary>Plan my week</summary><PracticePlan study={study} save={save} today={today} /></details>
    </section>
    <section className="panel study-activity" id="activity-conversation-check-in" tabIndex={-1} aria-labelledby="conversation-check-in-title">
      <h2 id="conversation-check-in-title">Short communication check-in</h2>
      <p>Start with natural-speed audio, before looking at the coach examples below. A skip is fine; it leaves that clue unassessed.</p>
      <ClueSeries clues={baselineClues} study={study} save={save} label="Start check-in" resumeLabel="Continue check-in" {...playback} />
      <details><summary>Optional kana check</summary><ClueSeries clues={kanaClues} study={study} save={save}
        label="Try two kana clues" resumeLabel="Continue kana check" {...playback} /></details>
    </section>
    <section className="panel study-activity" id="activity-conversation-coach" tabIndex={-1} aria-labelledby="conversation-coach-title">
      <h2 id="conversation-coach-title">Coach mission: ask what to work on</h2>
      <p>{study.settings.missionDate ? <>Planned encounter: {formatStudyDate(study.settings.missionDate)} JST.</> : 'Pick the next practice when you have a willing partner.'} Ask one question, then listen for the main suggestion. If it’s unclear, ask again or repeat what you think you heard.</p>
      <ClueSeries clues={coachClues} study={study} save={save} label="Rehearse with the coach" resumeLabel="Continue coach rehearsal" {...playback} />
      <details>
        <summary>Take a phrase card to practice</summary>
        <p>Pick one question and one way to ask for clarification. Listen and copy before you go.</p>
        <div className="phrase-grid">{coachPhrases.map(phrase => <PhraseView key={phrase[0]} phrase={phrase}
          preferences={preferences} audio={audio} audioSubject={phrase[2]} />)}</div>
      </details>
      <TutorPrompt timer={timer} />
    </section>
    <section className="panel study-activity" id="activity-conversation-reflection" tabIndex={-1} aria-labelledby="conversation-reflection-title">
      <h2 id="conversation-reflection-title">After practice: capture one gap</h2>
      <p>Take a minute to note what you understood and what you struggled to say or hear. Use partner roles instead of names.</p>
      <ReflectionForm today={today} save={save} />
    </section>
    <section className="panel study-activity" id="activity-conversation-review" tabIndex={-1} aria-labelledby="conversation-review-title">
      <h2 id="conversation-review-title">Next practice and phrase review</h2>
      <ReviewPractice review={review} today={today} study={study} save={save} {...playback} />
    </section>
    <section className="panel">
      <h2>Weekly review</h2>
      <EvidenceSummary study={study} today={today} />
      <button type="button" onClick={() => void exportProgress()}>Export conversation records</button>
      {exportError && <p role="alert">{exportError}</p>}
    </section>
  </>
}

function PracticePlan({ study, today, save }: { study: ConversationStudy; today: string; save: SaveStudy }) {
  const [plan, setPlan] = useState(study.settings)
  const [lastSaved, setLastSaved] = useState(study.settings)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await save(current => {
        const remote = current.settings
        if (remote.minutes !== lastSaved.minutes || remote.missionDate !== lastSaved.missionDate || remote.days.join() !== lastSaved.days.join()) {
          throw new Error('The plan changed on another device. Reload before editing it.')
        }
        return setConversationPlan(current, plan)
      })
      setLastSaved(plan)
      setMessage('Plan synced.')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally { setBusy(false) }
  }
  return <form className="stack" onSubmit={submit}>
    <label>Study length (optional)
      <select value={plan.minutes ?? ''} onChange={event => setPlan({ ...plan, minutes: studyLengths.find(value => String(value) === event.target.value) ?? null })}>
        <option value="">Decide later</option>
        {studyLengths.map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
      </select>
    </label>
    <fieldset><legend>Usual encounter days (optional)</legend>
      <div className="actions">{encounterDays.map(day => <label key={day} className="toggle">
        <input type="checkbox" checked={plan.days.includes(day)} onChange={event => setPlan({ ...plan,
          days: event.target.checked ? [...plan.days, day] : plan.days.filter(value => value !== day) })} />{day}
      </label>)}</div>
      <p>Choose the days that suit you. Three or four encounters is a planning option.</p>
    </fieldset>
    <label>Next coach mission date (JST)
      <input type="date" min={today} value={plan.missionDate ?? ''} onChange={event => setPlan({ ...plan, missionDate: event.target.value || null })} />
    </label>
    <button type="submit" disabled={busy}>Save my plan</button>
    {message && <p role="status">{message}</p>}
  </form>
}

function ReviewPractice({ review, today, study, save, ...playback }: LearnerAudio & {
  review: ReturnType<typeof latestConversationReview>; today: string; study: ConversationStudy; save: SaveStudy
}) {
  const [active, setActive] = useState<NonNullable<typeof review>>()
  if (active) return <>
    <p>{focusLabels[active.focus]}</p>
    <ClueSeries clues={[active.clue]} study={study} save={save} label="Try today’s review" reviewOf={active.trigger}
      finish={() => setActive(undefined)} {...playback} />
    <button type="button" onClick={() => { playback.audio.stop(); setActive(undefined) }}>Close review</button>
  </>
  if (!review) return <p>Finish the check-in or save a reflection to get a targeted review.</p>
  return <>
    <p>{focusLabels[review.focus]}</p>
    {review.date <= today ? <button type="button" onClick={() => setActive(review)}>Try today’s review</button>
      : <p>Next review: <time dateTime={review.date}>{formatStudyDate(review.date)}</time> JST. Use the phrase card for practice today.</p>}
  </>
}

function ClueSeries({ clues, study, save, label, resumeLabel, reviewOf, finish, ...playback }: LearnerAudio & {
  clues: ConversationClue[]; study: ConversationStudy; save: SaveStudy; label: string; resumeLabel?: string; reviewOf?: string; finish?: () => void
}) {
  const [started, setStarted] = useState(!!reviewOf)
  const [feedback, setFeedback] = useState<ConversationAttempt>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const next = reviewOf ? clues[0] : clues.find(clue => !study.attempts.some(attempt => attempt.clueId === clue.id))
  const clue = feedback ? clues.find(entry => entry.id === feedback.clueId) : next

  async function record(response: Pick<ConversationAttempt, 'answer' | 'help' | 'natural' | 'slow'>) {
    if (!clue || busy) return
    const attempt: ConversationAttempt = {
      ...response, id: crypto.randomUUID(), clueId: clue.id, version: 1, at: new Date().toISOString(),
      ...(reviewOf && { reviewOf }),
    }
    setError('')
    setBusy(true)
    playback.audio.stop()
    try {
      await save(current => recordConversationAttempt(current, attempt))
      setFeedback(attempt)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally { setBusy(false) }
  }

  if (!clue) return <p>All attempts in this activity are saved.</p>
  if (!started) return <button type="button" className="primary" onClick={() => setStarted(true)}>
    {resumeLabel && clues.some(entry => study.attempts.some(attempt => attempt.clueId === entry.id)) ? resumeLabel : label}
  </button>
  return <>
    <ClueCard key={clue.id} clue={clue} busy={busy} feedback={feedback} record={record}
      advance={() => { playback.audio.stop(); setFeedback(undefined); finish?.() }} {...playback} />
    {error && <p className="error" role="alert">{error}</p>}
  </>
}

function ClueCard({ clue, busy, feedback, record, advance, audio, preferences }: LearnerAudio & {
  clue: ConversationClue; busy: boolean; feedback?: ConversationAttempt; advance: () => void
  record: (response: Pick<ConversationAttempt, 'answer' | 'help' | 'natural' | 'slow'>) => Promise<void>
}) {
  const [hint, setHint] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const [source, setSource] = useState<'self' | 'partner'>('self')
  const [natural, setNatural] = useState(0)
  const [slow, setSlow] = useState(0)
  const [choices] = useState(() => clue.kind === 'speaking' ? [] : shuffled([0, 1, 2]))
  const heard = natural + slow > 0 || !clue.japanese || clue.kind === 'kana'
  const help = showModel ? 'model' : hint ? 'hint' : 'none'

  function submit(answer: ConversationAnswer) {
    void record({ answer, help: answer.kind === 'speaking' && answer.score === 1 ? 'model' : help, natural, slow })
  }

  return <section className="inset" data-study-activity={clue.kind}>
    <h3>{clue.prompt}</h3>
    {clue.kind !== 'kana' && clue.japanese && <AudioButtons audio={audio} text={clue.japanese} subject="the speaker"
      onHeard={pace => pace === 'slow' ? setSlow(count => Math.min(count + 1, 100)) : setNatural(count => Math.min(count + 1, 100))} />}
    {(clue.kind === 'kana' || feedback) && clue.japanese && <p className="jp"><Japanese text={clue.japanese} furigana={preferences.furigana} /></p>}
    {feedback ? <>
      {clue.kind === 'speaking'
        ? <><p>{clue.meaning}</p><PhraseView phrase={clue.model} audio={audio} preferences={preferences} audioSubject="an example answer" /></>
        : <p>Meaning or reading: <strong>{clue.choices[0]}</strong></p>}
      <p role="status">{feedback.answer.kind === 'choice' && feedback.answer.option === 0 ? 'Correct. ' : ''}Attempt saved.</p>
      <button type="button" onClick={advance}>Continue</button>
    </> : <>
      <div className="actions"><button type="button" disabled={busy || hint || !heard} onClick={() => setHint(true)}>Give me a hint</button>
        <button type="button" disabled={busy} onClick={() => submit(clue.kind === 'speaking'
          ? { kind: 'speaking', score: null, source } : { kind: 'choice', option: null })}>Skip for now</button></div>
      {hint && <p>{clue.hint}</p>}
      {clue.kind === 'speaking' ? <>
        <p>Say a short answer aloud. Choose how it went after you try. The site saves your report and does not record your voice.</p>
        <label>Who heard it?
          <select value={source} onChange={event => setSource(event.target.value === 'partner' ? 'partner' : 'self')}>
            <option value="self">Just me</option><option value="partner">A speaking partner</option>
          </select>
        </label>
        <button type="button" disabled={!heard || showModel || busy} onClick={() => setShowModel(true)}>Show a model for help</button>
        {showModel && <PhraseView phrase={clue.model} audio={audio} preferences={preferences} audioSubject="an example answer" />}
        <div className="answer-options">{([3, 2, 1, 0] as const).map(score =>
          <button key={score} type="button" disabled={busy || !heard || (score === 3 && help !== 'none')}
            onClick={() => submit({ kind: 'speaking', score, source })}>{speakingLabels[score]}</button>)}</div>
      </> : <div className="answer-options">{choices.map(index =>
        <button key={index} type="button" disabled={busy || !heard || audio.active}
          onClick={() => submit({ kind: 'choice', option: index })}>{clue.choices[index]}</button>)}</div>}
      {busy && <p role="status">Saving…</p>}
    </>}
  </section>
}

function TutorPrompt({ timer }: { timer: ReturnType<typeof useStudyTimer> }) {
  const [message, setMessage] = useState('')
  return <details><summary>Practise with ChatGPT Voice</summary>
    <p>Copy this prompt into ChatGPT Voice. The site does not receive that conversation or score your pronunciation.</p>
    <p className="inset">{coachTutorPrompt}</p>
    <button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(coachTutorPrompt); setMessage('Prompt copied.') }
      catch { setMessage('Select and copy the prompt above.') }
    }}>Copy voice tutor prompt</button>
    <p>You can track up to 10 minutes while practising in another app. Keep this lesson open and stop the timer when you finish.</p>
    <button type="button" onClick={timer.toggleAway}>{timer.status === 'away' ? 'Stop off-page timer' : 'Start off-page timer'}</button>
    {message && <p role="status">{message}</p>}
  </details>
}

function ReflectionForm({ today, save }: { today: string; save: SaveStudy }) {
  const [fields, setFields] = useState<Omit<ConversationReflection, 'id' | 'at' | 'support'> & { support: ConversationReflection['support'] | '' }>({
    date: today, role: 'coach', support: '', understood: '', gap: '', focus: 'listening',
  })
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!fields.support) return
    setBusy(true)
    const entry = { ...fields, support: fields.support, id: crypto.randomUUID(), at: new Date().toISOString() }
    try {
      await save(current => recordConversationReflection(current, entry))
      setFields({ ...fields, support: '', understood: '', gap: '' })
      setMessage('Reflection synced. Open Next practice and phrase review for your follow-up.')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally { setBusy(false) }
  }
  return <form className="stack" onSubmit={submit}>
    <div className="form-grid">
      <label>Encounter date (JST)<input type="date" required max={today} value={fields.date} onChange={event => setFields({ ...fields, date: event.target.value })} /></label>
      <label>Who did you talk with?
        <select value={fields.role} onChange={event => setFields({ ...fields, role: encounterRoles.find(role => role === event.target.value)! })}>
          {encounterRoles.map(role => <option key={role}>{role}</option>)}
        </select>
      </label>
      <label>What help did you need?
        <select required value={fields.support} onChange={event => setFields({ ...fields, support: encounterHelp.find(help => help === event.target.value) ?? '' })}>
          <option value="">Choose what happened</option>
          {encounterHelp.map(help => <option key={help}>{help}</option>)}
        </select>
      </label>
      <label>What should we practise next?
        <select value={fields.focus} onChange={event => setFields({ ...fields, focus: conversationFocuses.find(focus => focus === event.target.value)! })}>
          {conversationFocuses.map(focus => <option key={focus}>{focus}</option>)}
        </select>
      </label>
    </div>
    <label>What did you understand or say?<textarea maxLength={600} value={fields.understood} onChange={event => setFields({ ...fields, understood: event.target.value })} /></label>
    <label>What was hard to understand or say?<textarea maxLength={600} value={fields.gap} onChange={event => setFields({ ...fields, gap: event.target.value })} /></label>
    <button type="submit" disabled={busy || !fields.support || (!fields.understood.trim() && !fields.gap.trim())}>Save encounter reflection</button>
    {message && <p role="status">{message}</p>}
  </form>
}

function EvidenceSummary({ study, today }: { study: ConversationStudy; today: string }) {
  const since = addDays(today, -6)
  const attempts = study.attempts.filter(attempt => {
    const date = jstDate(new Date(attempt.at))
    return date >= since && date <= today
  })
  const listening = attempts.filter(attempt => attempt.answer.kind === 'choice' && attempt.answer.option !== null &&
    !kanaClues.some(clue => clue.id === attempt.clueId))
  const speaking = attempts.filter(attempt => attempt.answer.kind === 'speaking' && attempt.answer.score !== null)
  const kana = attempts.filter(attempt => attempt.answer.kind === 'choice' && attempt.answer.option !== null &&
    kanaClues.some(clue => clue.id === attempt.clueId))
  const encounters = study.reflections.filter(entry => entry.date >= since && entry.date <= today)
  return <>
    <p>Last seven JST days. Results describe these attempts, not a proficiency level.</p>
    <ul>
      <li><strong>Listening:</strong> {listening.length ? `${listening.filter(independentConversation).length} of ${listening.length} correct on a first natural-speed listen without hints` : 'Not assessed'}</li>
      <li><strong>Speaking:</strong> {speaking.length
        ? speaking.map(attempt => attempt.answer.kind === 'speaking' && `${attempt.answer.source === 'partner' ? 'Partner observed' : 'Self-reported'}: ${speakingLabels[attempt.answer.score!]}`).join('; ')
        : 'Not assessed'}</li>
      <li><strong>Kana (optional):</strong> {kana.length ? `${kana.filter(independentConversation).length} of ${kana.length} read independently` : 'Not assessed'}</li>
      <li><strong>Real encounters:</strong> {encounters.length} self-reported reflections</li>
    </ul>
    {encounters.length > 0 && <details><summary>Read recent reflections</summary>
      <ul>{encounters.map(entry => <li key={entry.id}><strong>{entry.date} JST · {entry.role}</strong> · {entry.support}
        {entry.understood && <p>{entry.understood}</p>}{entry.gap && <p>Gap: {entry.gap}</p>}</li>)}</ul>
    </details>}
  </>
}
