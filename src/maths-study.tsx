import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { mathsMissions, mathsProblems, wordProblemsSource, type MathsMission, type MathsProblem } from '../content/maths.ts'
import { CourseTimer } from './course-timer.tsx'
import { latestMathsAttempts, recordMathsAttempt, recordMathsTime, type MathsAttempt, type MathsProgress } from './maths-progress.ts'
import { errorMessage } from './storage.ts'
import { useSyncedStudyTime } from './use-synced-study-time.ts'

type MathsSave = (update: (progress: MathsProgress) => MathsProgress) => Promise<unknown>
type Run = { mission: MathsMission; deck: MathsProblem[] }

function MathsCover() {
  return <section className="lesson-cover course-cover">
    <div>
      <p className="eyebrow">Maths Lab · Word problems</p>
      <h1>From stories to equations</h1>
      <p className="cover-summary">Read the story, connect its quantities, and check that your equation makes sense.</p>
    </div>
    <span className="cover-kana" aria-hidden="true">𝑥</span>
  </section>
}

export function MathsPreview({ canSignIn }: { canSignIn: boolean }) {
  const [sample, setSample] = useState(0)
  const firstMission = mathsMissions[0]
  return <div className="course-layout maths-course">
    <MathsCover />
    <section className="panel course-stage">
      <h2>Start with a worked example</h2>
      <WorkedExample example={firstMission.example} />
      <details className="course-support">
        <summary>Try a sample problem</summary>
        <ProblemCard key={sample} problem={firstMission.problems[0]} example={firstMission.example}
          save={async () => {}} advance={() => setSample(sample + 1)} nextLabel="Try the sample again" />
      </details>
      {canSignIn && <p>Sign in with your study account to start all five missions and save your progress.</p>}
      <SourceNote />
    </section>
  </div>
}

export function MathsStudy({ id, today, progress, save }: { id: string; today: string; progress: MathsProgress; save: MathsSave }) {
  const [run, setRun] = useState<Run>()
  const [responses, setResponses] = useState<MathsAttempt[]>([])
  const [cursor, setCursor] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigated = useRef(false)
  const problem = run?.deck[cursor]
  const latest = latestMathsAttempts(progress.attempts)
  const needsPractice = (entry: MathsProblem) => {
    const attempt = latest.get(entry.id)
    return attempt?.response !== entry.answer || attempt.usedHint
  }
  const next = mathsMissions.find(mission => mission.problems.some(entry => !latest.has(entry.id)))
    ?? mathsMissions.find(mission => mission.problems.some(needsPractice))
  const timer = useSyncedStudyTime(id, 'maths', today, progress.time, entries => save(current => recordMathsTime(current, entries)),
    !!problem)

  useLayoutEffect(() => {
    if (!navigated.current) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [run, cursor])

  function start(mission: MathsMission) {
    const untried = mission.problems.filter(entry => !latest.has(entry.id))
    const gaps = mission.problems.filter(needsPractice)
    navigated.current = true
    setResponses([])
    setCursor(0)
    setRun({ mission, deck: untried.length ? untried : gaps.length ? gaps : mission.problems })
  }

  function advance(attempt: MathsAttempt) {
    setResponses(current => [...current, attempt])
    setCursor(current => current + 1)
  }

  return <div className="course-layout maths-course">
    {!run && <MathsCover />}
    <CourseTimer timer={timer} ms={timer.tracked} active={!!problem} label="Maths study timer" context="today"
      waiting={timer.waiting} retry={timer.retry} error={timer.error}>
      {run && <button type="button" className="course-link" onClick={() => setRun(undefined)}>Back to Maths</button>}
    </CourseTimer>
    {run ? <section className="panel course-stage" aria-labelledby="maths-mission-title">
      <p className="eyebrow">{problem ? `Maths Lab · ${cursor + 1} of ${run.deck.length}` : 'Maths Lab · Practice saved'}</p>
      <h1 id="maths-mission-title" ref={heading} tabIndex={-1}>{problem ? run.mission.title : 'Mission complete'}</h1>
      {problem ? <ProblemCard key={problem.id} problem={problem} save={save} advance={advance}
        nextLabel={cursor === run.deck.length - 1 ? 'See mission results' : 'Next problem'}
        example={run.mission.example} /> : <>
        <RunResults attempts={responses} />
        {run.mission.id === 'story-lab' && <StoryChallenge />}
        <button type="button" className="primary course-primary" onClick={() => next ? start(next) : setRun(undefined)}>
          {next ? missionAction(next, latest) : 'Back to Maths missions'}
        </button>
      </>}
    </section> : <section className="panel course-stage" aria-labelledby="maths-overview">
      <p className="eyebrow">Five short missions · about 5–10 minutes each</p>
      <h2 id="maths-overview" ref={heading} tabIndex={-1}>{next ? 'Your next mission' : 'Choose a mission to practise again'}</h2>
      {next && <>
        <p className="course-lead">{next.goal}</p>
        <button type="button" className="primary course-primary" onClick={() => start(next)}>{missionAction(next, latest)}</button>
        <details className="course-support"><summary>See a worked example</summary><WorkedExample example={next.example} /></details>
      </>}
      <ol className="course-path maths-method" aria-label="Word problem method">
        <li><strong>1. Name</strong><small>What do you know? What are you finding?</small></li>
        <li><strong>2. Connect</strong><small>Write how the quantities relate, then use numbers and a letter.</small></li>
        <li><strong>3. Check</strong><small>Put the answer back in the story. Do the value and units fit?</small></li>
      </ol>
      <h3>Mission map</h3>
      <ol className="maths-missions">
        {mathsMissions.map((mission, index) => {
          const saved = mission.problems.filter(entry => latest.has(entry.id)).length
          return <li key={mission.id} aria-current={mission.id === next?.id ? 'step' : undefined}>
            <div>
              <strong>{index + 1}. {mission.title}</strong>
              <small>{saved}/{mission.problems.length} reached · {mission.goal}</small>
            </div>
            {mission !== next && <button type="button" className="course-link" onClick={() => start(mission)}>{missionAction(mission, latest)}</button>}
          </li>
        })}
      </ol>
      <StoryChallenge />
      <SourceNote />
    </section>}
  </div>
}

function missionAction(mission: MathsMission, latest: Map<string, MathsAttempt>) {
  const count = mission.problems.filter(problem => latest.has(problem.id)).length
  const action = count === 0 ? 'Start' : count < mission.problems.length ? 'Continue' : 'Review'
  return `${action}: ${mission.title}`
}

function QuantityMap({ problem }: { problem: MathsMission['example'] }) {
  return <div className="maths-map">
    <p><strong>{problem.relationship}</strong></p>
    <dl>{problem.quantities.map(quantity => <div key={quantity.label}>
      <dt>{quantity.label}</dt><dd>{quantity.value}</dd>
    </div>)}</dl>
  </div>
}

function WorkedExample({ example }: { example: MathsMission['example'] }) {
  return <div className="inset">
    <h3>{example.title}</h3>
    <p>{example.story}</p>
    <p>{example.task}</p>
    <QuantityMap problem={example} />
    <p>{example.solution}</p>
  </div>
}

function ProblemCard({ problem, example, save, nextLabel, advance }: {
  problem: MathsProblem; example: MathsMission['example']; save: MathsSave; nextLabel: string; advance: (attempt: MathsAttempt) => void
}) {
  const [feedback, setFeedback] = useState<MathsAttempt>()
  const [usedHint, setUsedHint] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<MathsAttempt | undefined>(undefined)
  const feedbackHeading = useRef<HTMLHeadingElement>(null)
  const correct = feedback?.response === problem.answer

  useLayoutEffect(() => {
    feedbackHeading.current?.focus({ preventScroll: true })
    feedbackHeading.current?.scrollIntoView({ block: 'nearest' })
  }, [feedback])

  async function submit(response: number | null) {
    if (busy || feedback) return
    const previous = request.current
    const attempt = previous && previous.response === response && previous.usedHint === usedHint ? previous : {
      id: crypto.randomUUID(), problemId: problem.id, version: 1, at: new Date().toISOString(), response, usedHint,
    } satisfies MathsAttempt
    request.current = attempt
    setBusy(true)
    setError('')
    try {
      await save(current => recordMathsAttempt(current, attempt))
      setFeedback(attempt)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  function checkNumber(event: FormEvent) {
    event.preventDefault()
    const entered = value.normalize('NFKC').trim()
    if (!/^(?:\d{1,6}|\d{1,3},\d{3})$/.test(entered)) {
      setError('Enter a whole number, without the unit.')
      return
    }
    void submit(Number(entered.replace(',', '')))
  }

  return <section className="course-question" aria-labelledby="maths-problem-title">
    <h2 id="maths-problem-title">{problem.title}</h2>
    <p className="maths-story">{problem.story}</p>
    {feedback ? <>
      <div className="course-feedback">
        <h3 ref={feedbackHeading} tabIndex={-1}>{feedback.response === null ? 'Skipped · try the model' : correct ? 'That fits!' : 'Here’s how the quantities fit'}</h3>
        {!correct && feedback.response !== null && <p>{problem.kind === 'choice'
          ? problem.choices[feedback.response].feedback ?? `You chose “${problem.choices[feedback.response].text}”.`
          : `You entered ${feedback.response.toLocaleString()} ${problem.unit}.`}</p>}
        <QuantityMap problem={problem} />
        <p>{problem.solution}</p>
      </div>
      <button type="button" className="primary course-primary" onClick={() => advance(feedback)}>{nextLabel}</button>
    </> : <>
      <p><strong>{problem.task}</strong></p>
      {problem.kind === 'choice' ? <div className="answer-options">{problem.choices.map(({ text }, index) =>
        <button key={text} type="button" disabled={busy} onClick={() => void submit(index)}>{text}</button>)}</div>
        : <form onSubmit={checkNumber} className="maths-number">
          <label>Your answer ({problem.unit})<input type="text" inputMode="numeric" autoComplete="off" maxLength={12}
            value={value} disabled={busy} onChange={event => setValue(event.target.value)} required /></label>
          <button type="submit" className="primary" disabled={busy}>Check answer</button>
        </form>}
      <details className="course-support" onToggle={event => { if (event.currentTarget.open) setUsedHint(true) }}>
        <summary>Need a hint?</summary>
        <p>{problem.hint}</p>
        <details><summary>Show the quantity map</summary><QuantityMap problem={problem} /></details>
        <details><summary>Review a different example</summary><WorkedExample example={example} /></details>
      </details>
      <button type="button" className="course-link" disabled={busy} onClick={() => void submit(null)}>Skip for now</button>
      {busy && <p role="status">Saving…</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </>}
  </section>
}

function RunResults({ attempts }: { attempts: MathsAttempt[] }) {
  const correct = attempts.filter(attempt => attempt.response === mathsProblems.get(attempt.problemId)?.answer)
  const withHelp = correct.filter(attempt => attempt.usedHint).length
  const skipped = attempts.filter(attempt => attempt.response === null).length
  return <>
    <p>{correct.length - withHelp} solved without a hint · {withHelp} solved with a hint · {attempts.length - correct.length - skipped} to revisit · {skipped} skipped</p>
    <p className="muted">These results describe this mission only. Explain an equation in your own words to check that the method sticks.</p>
  </>
}

function StoryChallenge() {
  const [source, setSource] = useState('34 − 8 − 6 = r')
  const prompts = ['34 − 8 − 6 = r', '5x + 2 = 37', 'b + 9 = 24']
  return <details className="course-support">
    <summary>Family challenge: invent three stories</summary>
    <p>Pick an equation. Invent three different stories for it, say what the letter stands for, then let someone else reconstruct the equation.</p>
    <label>Choose an equation<select value={source} onChange={event => setSource(event.target.value)}>
      {prompts.map(prompt => <option key={prompt}>{prompt}</option>)}
    </select></label>
    <p>Try changing the setting: a shop, a game, or a journey.</p>
    <ul>
      <li>Does every number in the equation have a job in each story?</li>
      <li>Does the letter stand for the amount you’re asking about?</li>
      <li>When you put your answer back in, does it still fit the story and its units?</li>
    </ul>
  </details>
}

function SourceNote() {
  return <p className="muted">Teaching approach inspired by <a href={wordProblemsSource}>Homeschool Math: How to set up algebraic equations to match word problems</a>.</p>
}
