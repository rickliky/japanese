import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { baselineClues, coachClues, coachPartnerSheet, coachPhrases, coachTutorPrompt, kanaClues, type ConversationClue, type ConversationFocus } from '../content/conversation.ts'
import { conversationFocuses, encounterDays, encounterHelp, encounterRoles, independentConversation, latestConversationReview,
  recordConversationAttempt, recordConversationReflection, setConversationPlan, studyLengths,
  type ConversationAnswer, type ConversationAttempt, type ConversationReflection, type ConversationStudy } from './conversation-progress.ts'
import { minuteMs } from './draft.ts'
import { AudioButtons, Japanese, PhraseView, type Audio, type Preferences } from './japanese.tsx'
import { shuffled } from './learning.ts'
import { addDays, formatStudyDate, jstDate } from './progress.ts'
import { errorMessage } from './storage.ts'
import { useConversationTiming } from './use-conversation-timing.ts'

type SaveStudy = (update: (study: ConversationStudy) => ConversationStudy) => Promise<unknown>
type LearnerAudio = { audio: Audio; preferences: Preferences }
const focusLabels: Record<ConversationFocus, string> = {
  listening: 'Hear the main message and the detail that changed.',
  speaking: 'Start an exchange and ask for one improvement.',
  clarification: 'Ask for repetition or check the important detail back.',
}
const speakingLabels = ['Tried but could not reply yet', 'Needed the model', 'Partly answered or needed a hint', 'Answered without a model', 'Adapted independently']
const studyActivities = { checkIn: 'listening', coach: 'speaking', review: 'vocabulary', kana: 'kana', fieldNotes: 'speaking' } as const
type Screen = 'today' | 'reflection' | keyof typeof studyActivities
type Review = NonNullable<ReturnType<typeof latestConversationReview>>

function attemptedCount(clues: ConversationClue[], study: ConversationStudy) {
  return clues.filter(clue => study.attempts.some(attempt => attempt.clueId === clue.id)).length
}

export function ConversationStudyView({ id, name, study, today, save, audio, preferences, readCurrent }: LearnerAudio & {
  id: string; name: string; study: ConversationStudy; today: string; save: SaveStudy; readCurrent: () => Promise<ConversationStudy>
}) {
  const [screen, setScreen] = useState<Screen>('today')
  const [reviewRun, setReviewRun] = useState<Review>()
  const [notice, setNotice] = useState('')
  const [exportError, setExportError] = useState('')
  const screenHeading = useRef<HTMLHeadingElement>(null)
  const playback = { audio, preferences }
  const review = latestConversationReview(study)
  const baseline = attemptedCount(baselineClues, study)
  const coached = attemptedCount(coachClues, study)
  const baselineDone = baseline === baselineClues.length
  const coachDone = coached === coachClues.length
  const coachEncounters = study.reflections.filter(reflection => reflection.role === 'coach').length
  const due = !!review && review.date <= today
  const next = due ? 'review' : !baselineDone ? 'checkIn' : !coachDone ? 'coach' : 'fieldNotes'
  const nextLabel = {
    checkIn: baseline ? 'Continue check-in' : 'Start check-in',
    coach: coached ? 'Continue coach rehearsal' : 'Start coach rehearsal',
    review: 'Start today’s review',
    fieldNotes: 'Open coach phrase card',
  }[next]
  const activity = screen === 'today' || screen === 'reflection' ? null : studyActivities[screen]
  const timer = useConversationTiming(id, today, study, save, activity)
  const timingText = !activity ? 'Starts during practice' : timer.status === 'running' ? 'Tracking' : timer.status === 'away' ? 'Off-page practice'
    : timer.status === 'idle' ? 'Inactive · tap to resume' : timer.status === 'paused' ? 'Paused'
    : timer.status === 'different-date' ? 'Updating study date' : 'Waiting for this tab'
  const moved = useRef(false)

  useLayoutEffect(() => {
    if (moved.current && document.activeElement?.id !== 'course-question-title') {
      screenHeading.current?.focus({ preventScroll: true })
      screenHeading.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [screen])

  function open(nextScreen: Screen) {
    if (nextScreen === 'review') {
      if (!review || !due) return
      setReviewRun(review)
    }
    audio.stop()
    setNotice('')
    moved.current = true
    setScreen(nextScreen)
  }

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

  const titles: Record<Screen, string> = {
    today: 'Your next practice', checkIn: 'Communication check-in', coach: 'Coach rehearsal', review: 'Phrase review',
    kana: 'Optional kana check', fieldNotes: 'Take it to practice', reflection: 'Reflect on a real conversation',
  }
  const descriptions: Record<Screen, string> = {
    today: due ? focusLabels[review.focus] : !baselineDone ? 'Find your starting point before rehearsing a real conversation.'
      : !coachDone ? 'Listen to feedback, then ask what to work on.' : 'Use one question and one clarification phrase with a coach.',
    checkIn: 'Find out what you can understand or say on your own. Listen once at natural speed before using help.',
    coach: 'Listen for one suggestion. Ask a short question, then check the important detail back.',
    review: reviewRun ? focusLabels[reviewRun.focus] : '',
    kana: 'Two quick reading clues. These don’t affect speaking or listening practice.',
    fieldNotes: 'Pick one question and one way to ask for clarification. One useful exchange is enough.',
    reflection: 'Save one thing you heard or wanted to say. That will guide the next review.',
  }

  return <div className="conversation-course">
    {screen === 'today' && <section className="lesson-cover course-cover">
      <div><p className="eyebrow">Practical Japanese · Table tennis</p>
        <h1>Today’s Conversation Practice</h1>
        <p className="cover-summary">Welcome, <bdi>{name}</bdi>. This lesson: ask a coach what to improve and check that you understood the answer.</p>
      </div>
      <span className="cover-kana" aria-hidden="true">話</span>
    </section>}
    <section className="course-timer" aria-label="Conversation study timer">
      {screen !== 'today' && <button type="button" className="course-link" onClick={() => open('today')}>Back to today</button>}
      <div><strong className="course-clock">{Math.floor(timer.tracked / minuteMs)}:{String(Math.floor(timer.tracked / 1000) % 60).padStart(2, '0')}</strong>
        <span className="course-time-label"> today{study.settings.minutes ? ` · ${study.settings.minutes} min plan` : ''}</span>
        <small className="course-time-status">{timingText}{timer.waiting && !timer.error ? ' · syncing' : ''}</small></div>
      {activity && (timer.status === 'away'
        ? <button type="button" onClick={timer.toggleAway}>Stop off-page timer</button>
        : <button type="button" onClick={timer.togglePause}>{timer.status === 'paused' ? 'Resume timer' : 'Pause timer'}</button>)}
      {timer.error && <div className="course-time-error" role="status">{timer.error} <button type="button" onClick={timer.retry}>Retry</button></div>}
    </section>
    <section className="panel course-stage" aria-labelledby="course-stage-title">
      <p className="eyebrow">{screen === 'today' ? 'Today’s lesson' : 'Communication practice'}</p>
      {screen === 'today'
        ? <h2 id="course-stage-title" ref={screenHeading} tabIndex={-1}>{titles[screen]}</h2>
        : <h1 id="course-stage-title" ref={screenHeading} tabIndex={-1}>{titles[screen]}</h1>}
      <p className="course-lead">{descriptions[screen]}</p>
      {screen === 'today' && <>
        {notice && <p className="course-feedback" role="status">{notice}</p>}
        <ol className="course-path" aria-label="Learning sequence">
          <li aria-current={next === 'checkIn' ? 'step' : undefined}><strong>1. Check in</strong><small>{baselineDone ? 'Complete' : `${baseline}/${baselineClues.length} questions`}</small></li>
          <li aria-current={next === 'coach' ? 'step' : undefined}><strong>2. Rehearse</strong><small>{coachDone ? 'Complete' : `${coached}/${coachClues.length} steps`}</small></li>
          <li aria-current={next === 'fieldNotes' ? 'step' : undefined}>
            <strong>3. Try it live</strong>
            <small>{coachEncounters ? `${coachEncounters} logged` : study.settings.missionDate && study.settings.missionDate >= today
              ? formatStudyDate(study.settings.missionDate) : 'At your next practice'}</small>
          </li>
        </ol>
        <button type="button" className="primary course-primary" onClick={() => open(next)}>{nextLabel}</button>
        <div className="actions course-secondary">
          {next !== 'fieldNotes' && <button type="button" className="course-link" onClick={() => open('fieldNotes')}>Coach phrase card</button>}
          <button type="button" className="course-link" onClick={() => open('reflection')}>Log an encounter</button>
        </div>
        {review && !due && <p className="muted">Review scheduled for {formatStudyDate(review.date)} JST.</p>}
      </>}
      {screen === 'checkIn' && <ClueSeries clues={baselineClues} study={study} save={save} {...playback}
        finishLabel="Continue to coach practice" finish={() => open(coachDone ? 'fieldNotes' : 'coach')} />}
      {screen === 'coach' && <ClueSeries clues={coachClues} study={study} save={save} {...playback}
        finishLabel="Open my phrase card" finish={() => open('fieldNotes')} />}
      {screen === 'kana' && <ClueSeries clues={kanaClues} study={study} save={save} {...playback}
        finishLabel="Back to practice" finish={() => open('today')} />}
      {screen === 'review' && reviewRun && <ClueSeries clues={[reviewRun.clue]} study={study} save={save} {...playback}
        reviewOf={reviewRun.trigger} finishLabel="Finish review" finish={() => open('today')} />}
      {screen === 'fieldNotes' && <>
        <div className="phrase-grid course-phrases">{coachPhrases.map(phrase => <PhraseView key={phrase[0]} phrase={phrase}
          preferences={preferences} audio={audio} audioSubject={phrase[2]} />)}</div>
        <PracticePartners timer={timer} />
        <button type="button" className="primary course-primary" onClick={() => open('reflection')}>Log an encounter</button>
      </>}
      {screen === 'reflection' && <ReflectionForm today={today} save={save} finish={() => {
        open('today')
        setNotice('Encounter saved. Your next review uses what you found difficult.')
      }} />}
    </section>
    {screen === 'today' && <section className="course-extra" aria-label="Study settings and progress">
      <details className="panel"><summary>Study plan</summary><PracticePlan study={study} save={save} today={today} /></details>
      <details className="panel"><summary>Progress and review</summary>
        <p className="muted">The timer starts automatically during practice. It pauses when you switch tabs or after three minutes without activity.</p>
        <EvidenceSummary study={study} today={today} />
        <button type="button" onClick={() => void exportProgress()}>Export conversation records</button>
        {exportError && <p role="alert">{exportError}</p>}
      </details>
      {attemptedCount(kanaClues, study) < kanaClues.length && <button type="button" className="course-link" onClick={() => open('kana')}>Optional kana check</button>}
    </section>}
  </div>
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

function ClueSeries({ clues, study, save, reviewOf, finishLabel, finish, ...playback }: LearnerAudio & {
  clues: ConversationClue[]; study: ConversationStudy; save: SaveStudy; reviewOf?: string; finishLabel: string; finish: () => void
}) {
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

  if (!clue) return <>
    <p>All attempts in this activity are saved.</p>
    <button type="button" className="primary" onClick={finish}>{finishLabel}</button>
  </>
  const complete = !!feedback && (!!reviewOf || !next)
  return <>
    <ClueCard key={clue.id} clue={clue} busy={busy} feedback={feedback} record={record} position={`${clues.indexOf(clue) + 1} of ${clues.length}`}
      nextLabel={complete ? finishLabel : 'Next question'}
      advance={() => { playback.audio.stop(); setFeedback(undefined); if (complete) finish() }} {...playback} />
    {error && <p className="error" role="alert">{error}</p>}
  </>
}

function ClueCard({ clue, busy, feedback, record, advance, audio, preferences, position, nextLabel }: LearnerAudio & {
  clue: ConversationClue; busy: boolean; feedback?: ConversationAttempt; advance: () => void; position: string; nextLabel: string
  record: (response: Pick<ConversationAttempt, 'answer' | 'help' | 'natural' | 'slow'>) => Promise<void>
}) {
  const [hint, setHint] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const [source, setSource] = useState<'self' | 'partner'>('self')
  const [natural, setNatural] = useState(0)
  const [slow, setSlow] = useState(0)
  const [choices] = useState(() => clue.kind === 'speaking' ? [] : shuffled([0, 1, 2]))
  const heading = useRef<HTMLHeadingElement>(null)
  const feedbackPanel = useRef<HTMLDivElement>(null)
  const heard = natural + slow > 0 || !clue.japanese || clue.kind === 'kana'
  const help = showModel ? 'model' : hint ? 'hint' : 'none'
  const canAnswer = heard && !busy && (clue.kind === 'kana' || !audio.active)

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  useLayoutEffect(() => {
    if (feedback) feedbackPanel.current?.focus()
  }, [feedback])

  function submit(answer: ConversationAnswer) {
    void record({ answer, help: answer.kind === 'speaking' && answer.score === 1 ? 'model' : help, natural, slow })
  }

  return <section className="course-question" aria-labelledby="course-question-title">
    <p className="eyebrow">{clue.kind === 'listening' ? 'Listen' : clue.kind === 'speaking' ? 'Respond' : 'Read'} · {position}</p>
    <h2 id="course-question-title" ref={heading} tabIndex={-1}>{clue.prompt}</h2>
    {clue.kind !== 'kana' && clue.japanese && <AudioButtons audio={audio} text={clue.japanese} subject="the speaker" naturalFirst
      onHeard={pace => pace === 'slow' ? setSlow(count => Math.min(count + 1, 100)) : setNatural(count => Math.min(count + 1, 100))} />}
    {(clue.kind === 'kana' || feedback) && clue.japanese && <p className="jp"><Japanese text={clue.japanese} furigana={preferences.furigana} /></p>}
    {feedback ? <>
      <div className="course-feedback" ref={feedbackPanel} tabIndex={-1}>
        <p role="status">{feedback.answer.kind === 'choice'
          ? feedback.answer.option === null ? 'Skipped. This question wasn’t scored.' : feedback.answer.option === 0 ? 'Correct. Attempt saved.' : 'Attempt saved. Here’s the correct answer.'
          : feedback.answer.score === null ? 'Skipped. This response wasn’t scored.' : 'Response saved. Compare it with the example.'}</p>
        {clue.kind === 'speaking'
        ? <><p>{clue.meaning}</p><PhraseView phrase={clue.model} audio={audio} preferences={preferences} audioSubject="an example answer" /></>
        : <p>Meaning or reading: <strong>{clue.choices[0]}</strong></p>}
      </div>
      <button className="primary course-primary" type="button" onClick={advance}>{nextLabel}</button>
    </> : <>
      {!heard && <p className="muted">Listen to the full clip. Then choose or say your response.</p>}
      {heard && (clue.kind === 'speaking' ? <>
        <p>Say one short reply aloud. Then record how it went. Your voice isn’t recorded.</p>
        <div className="answer-options">{([3, 2, 1, 0] as const).map(score =>
          <button key={score} type="button" disabled={!canAnswer || (score === 3 && help !== 'none')}
            onClick={() => submit({ kind: 'speaking', score, source })}>{speakingLabels[score]}</button>)}</div>
      </> : <div className="answer-options">{choices.map(index =>
        <button key={index} type="button" disabled={!canAnswer}
          onClick={() => submit({ kind: 'choice', option: index })}>{clue.choices[index]}</button>)}</div>)}
      {heard && <details className="course-support"><summary>{clue.kind === 'speaking' ? 'Help and partner feedback' : 'Need a hint?'}</summary>
        {clue.kind === 'speaking' && <label>Who heard it?
          <select value={source} onChange={event => setSource(event.target.value === 'partner' ? 'partner' : 'self')}>
            <option value="self">Just me</option><option value="partner">A speaking partner</option>
          </select>
        </label>}
        {hint ? <p>{clue.hint}</p> : <button type="button" className="course-link" disabled={busy} onClick={() => setHint(true)}>Show a hint</button>}
        {clue.kind === 'speaking' && (showModel
          ? <PhraseView phrase={clue.model} audio={audio} preferences={preferences} audioSubject="an example answer" />
          : <button type="button" className="course-link" disabled={busy} onClick={() => setShowModel(true)}>Show a model</button>)}
      </details>}
      <button type="button" className="course-link" disabled={busy} onClick={() => submit(clue.kind === 'speaking'
        ? { kind: 'speaking', score: null, source } : { kind: 'choice', option: null })}>Skip for now</button>
      {busy && <p role="status">Saving…</p>}
    </>}
  </section>
}

function PracticePartners({ timer }: { timer: ReturnType<typeof useConversationTiming> }) {
  const [message, setMessage] = useState('')
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setMessage('Copied.') }
    catch { setMessage('Select and copy the text instead.') }
  }
  return <>
    <details className="course-support">
      <summary>Japanese instructions for a practice partner</summary>
      <p className="sheet" lang="ja">{coachPartnerSheet}</p>
      <button type="button" onClick={() => void copy(coachPartnerSheet)}>Copy partner instructions</button>
    </details>
    <details className="course-support">
      <summary>Practise with ChatGPT Voice</summary>
      <p>Copy this prompt into ChatGPT Voice. The site does not receive that conversation or score your pronunciation.</p>
      <p className="inset">{coachTutorPrompt}</p>
      <button type="button" onClick={() => void copy(coachTutorPrompt)}>Copy voice tutor prompt</button>
    </details>
    {message && <p role="status">{message}</p>}
    <p className="muted">Practising away from this page? Leave it open to track up to 10 minutes.</p>
    {timer.status !== 'away' && <button type="button" className="course-link" onClick={timer.toggleAway}>Start off-page timer</button>}
  </>
}

function ReflectionForm({ today, save, finish }: { today: string; save: SaveStudy; finish: () => void }) {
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
      finish()
    } catch (error) {
      setMessage(errorMessage(error))
    } finally { setBusy(false) }
  }
  return <form className="stack" onSubmit={submit}>
    <label>What was hard to understand or say?<textarea maxLength={600} value={fields.gap} onChange={event => setFields({ ...fields, gap: event.target.value })} /></label>
    <div className="form-grid">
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
    <details className="course-support">
      <summary>Optional details · {fields.role}, {fields.date ? `${formatStudyDate(fields.date)} JST` : 'date needed'}</summary>
      <div className="form-grid">
        <label>Encounter date (JST)<input type="date" required max={today} value={fields.date} onChange={event => setFields({ ...fields, date: event.target.value })} /></label>
        <label>Who did you talk with?
          <select value={fields.role} onChange={event => setFields({ ...fields, role: encounterRoles.find(role => role === event.target.value)! })}>
            {encounterRoles.map(role => <option key={role}>{role}</option>)}
          </select>
        </label>
      </div>
      <label>What went well?<textarea maxLength={600} value={fields.understood} onChange={event => setFields({ ...fields, understood: event.target.value })} /></label>
    </details>
    <button className="primary" type="submit" disabled={busy || !fields.support || (!fields.understood.trim() && !fields.gap.trim())}>Save encounter reflection</button>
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
