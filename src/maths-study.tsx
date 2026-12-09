import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { linearEquationTopic, mathsMissions, mathsProblems, mathsTopics, mathsWritingPrompts, wordProblemsSource,
  type MathsMission, type MathsProblem, type MathsWritingPrompt } from '../content/maths.ts'
import { CourseTimer } from './course-timer.tsx'
import { checkMathsEquation } from './maths-equations.ts'
import { correctMathsAnswer, latestMathsAttempts, mathsStoryLimit, recordMathsAttempt, recordMathsTime,
  saveMathsStorySet, validMathsStories, type MathsAttempt, type MathsProgress, type MathsStorySet } from './maths-progress.ts'
import { errorMessage } from './storage.ts'
import { useSyncedStudyTime } from './use-synced-study-time.ts'

type MathsSave = (update: (progress: MathsProgress) => MathsProgress) => Promise<unknown>
type Run = { mission: MathsMission; deck: MathsProblem[] }

function MathsCover({ topic }: { topic?: typeof linearEquationTopic }) {
  return <section className="lesson-cover course-cover">
    <div>
      <p className="eyebrow">Maths Lab</p>
      <h1>{topic?.title ?? 'Maths'}</h1>
      <p className="cover-summary">{topic?.description ?? 'Choose a topic to start practising or pick up where you left off.'}</p>
    </div>
    <span className="cover-kana" aria-hidden="true">{topic ? '𝑥' : '×'}</span>
  </section>
}

export function MathsIndex({ progress }: { progress?: MathsProgress }) {
  const latest = latestMathsAttempts(progress?.attempts ?? [])
  return <div className="course-layout maths-course">
    <MathsCover />
    <section aria-labelledby="maths-topics-title">
      <h2 id="maths-topics-title">Maths topics</h2>
      <div className="dashboard-areas">
        {mathsTopics.map(topic => {
          const reached = [...topic.problems.keys()].filter(id => latest.has(id)).length
          return <article className="dashboard-card" aria-labelledby={`maths-topic-${topic.id}`} key={topic.id}>
            <div className="dashboard-card-heading"><h3 id={`maths-topic-${topic.id}`}>{topic.title}</h3></div>
            <p>{topic.description}</p>
            <p>{topic.missions.length} missions · {topic.problems.size} problems</p>
            {reached > 0 && <p className="dashboard-card-progress">{reached} of {topic.problems.size} problems reached</p>}
            <div className="actions">
              <a className="button primary" href={`#maths/${topic.id}`}>{reached ? 'Continue' : 'Open'} {topic.title}</a>
            </div>
          </article>
        })}
      </div>
    </section>
  </div>
}

export function MathsPreview({ canSignIn }: { canSignIn: boolean }) {
  const [sample, setSample] = useState(0)
  const firstMission = mathsMissions[0]
  return <div className="course-layout maths-course">
    <a className="button course-link" href="#maths">All Maths topics</a>
    <MathsCover topic={linearEquationTopic} />
    <section className="panel course-stage">
      <h2>Start with a worked example</h2>
      <WorkedExample example={firstMission.example} />
      <details className="course-support">
        <summary>Try a sample problem</summary>
        <ProblemCard key={sample} problem={firstMission.problems[0]} example={firstMission.example}
          save={async () => {}} advance={() => setSample(sample + 1)} nextLabel="Try the sample again" />
      </details>
      {canSignIn && <p>Sign in with your study account to start all {mathsMissions.length} missions and save your progress.</p>}
      <SourceNote />
    </section>
  </div>
}

export function MathsStudy({ id, today, progress, save }: { id: string; today: string; progress: MathsProgress; save: MathsSave }) {
  const [run, setRun] = useState<Run>()
  const [writing, setWriting] = useState(false)
  const [responses, setResponses] = useState<MathsAttempt[]>([])
  const [cursor, setCursor] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigated = useRef(false)
  const problem = run?.deck[cursor]
  const latest = latestMathsAttempts(progress.attempts)
  const written = new Set(progress.storySets?.map(set => set.promptId))
  const needsPractice = (entry: MathsProblem) => {
    const attempt = latest.get(entry.id)
    return !attempt || !correctMathsAnswer(entry, attempt.response) || attempt.usedHint
  }
  const unstarted = mathsMissions.find(mission => mission.problems.some(entry => !latest.has(entry.id)))
  const nextWorkshop = !unstarted && written.size < mathsWritingPrompts.length
  const next = unstarted ?? (nextWorkshop ? undefined : mathsMissions.find(mission => mission.problems.some(needsPractice)))
  const timer = useSyncedStudyTime(id, 'maths', today, progress.time, entries => save(current => recordMathsTime(current, entries)),
    !!problem || writing)

  useLayoutEffect(() => {
    if (!navigated.current) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [run, cursor, writing])

  function start(mission: MathsMission) {
    const untried = mission.problems.filter(entry => !latest.has(entry.id))
    const gaps = mission.problems.filter(needsPractice)
    navigated.current = true
    setWriting(false)
    setResponses([])
    setCursor(0)
    setRun({ mission, deck: untried.length ? untried : gaps.length ? gaps : mission.problems })
  }

  function advance(attempt: MathsAttempt) {
    setResponses(current => [...current, attempt])
    setCursor(current => current + 1)
  }

  function openWorkshop() {
    navigated.current = true
    setRun(undefined)
    setWriting(true)
  }

  return <div className="course-layout maths-course">
    {!run && !writing && <>
      <a className="button course-link" href="#maths">All Maths topics</a>
      <MathsCover topic={linearEquationTopic} />
    </>}
    <CourseTimer timer={timer} ms={timer.tracked} active={!!problem || writing} label="Maths study timer" context="today"
      waiting={timer.waiting} retry={timer.retry} error={timer.error}>
      {(run || writing) && <button type="button" className="course-link" onClick={() => {
        setWriting(false)
        setRun(undefined)
      }}>Back to missions</button>}
    </CourseTimer>
    {writing ? <section className="panel course-stage" aria-labelledby="maths-writing-title">
      <p className="eyebrow">Maths Lab · Family practice</p>
      <h1 id="maths-writing-title" ref={heading} tabIndex={-1}>Story-writing workshop</h1>
      <StoryWorkshop saved={progress.storySets ?? []} save={save} />
    </section> : run ? <section className="panel course-stage" aria-labelledby="maths-mission-title">
      <p className="eyebrow">{problem ? `Maths Lab · ${cursor + 1} of ${run.deck.length}` : 'Maths Lab · Practice saved'}</p>
      <h1 id="maths-mission-title" ref={heading} tabIndex={-1}>{problem ? run.mission.title : 'Mission complete'}</h1>
      {problem ? <ProblemCard key={problem.id} problem={problem} save={save} advance={advance}
        nextLabel={cursor === run.deck.length - 1 ? 'See mission results' : 'Next problem'}
        example={run.mission.example} /> : <>
        <RunResults attempts={responses} />
        {run.mission.id === 'story-lab' || nextWorkshop
          ? <button type="button" className="primary course-primary" onClick={openWorkshop}>Open the story-writing workshop</button>
          : <button type="button" className="primary course-primary" onClick={() => next ? start(next) : setRun(undefined)}>
            {next ? missionAction(next, latest) : 'Back to missions'}
          </button>}
      </>}
    </section> : <section className="panel course-stage" aria-labelledby="maths-overview">
      <p className="eyebrow">{mathsMissions.length} short missions · about 5–10 minutes each</p>
      <h2 id="maths-overview" ref={heading} tabIndex={-1}>{next ? 'Your next mission' : nextWorkshop ? 'Your next challenge' : 'Choose a mission to practise again'}</h2>
      {next && <>
        <p className="course-lead">{next.goal}</p>
        <button type="button" className="primary course-primary" onClick={() => start(next)}>{missionAction(next, latest)}</button>
        <details className="course-support"><summary>See a worked example</summary><WorkedExample example={next.example} /></details>
      </>}
      {nextWorkshop && <button type="button" className="primary course-primary" onClick={openWorkshop}>Open the story-writing workshop</button>}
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
      <section className="maths-writing-entry">
        <h3>Invent your own word problems</h3>
        <p>{written.size} of {mathsWritingPrompts.length} story sets saved. In each set, write three different stories for one mathematical relationship.</p>
        {!nextWorkshop && <button type="button" className="course-link" onClick={openWorkshop}>Open the story-writing workshop</button>}
      </section>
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
  const correct = !!feedback && correctMathsAnswer(problem, feedback.response)

  useLayoutEffect(() => {
    feedbackHeading.current?.focus({ preventScroll: true })
    feedbackHeading.current?.scrollIntoView({ block: 'nearest' })
  }, [feedback])

  async function submit(response: MathsAttempt['response']) {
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

  function checkTypedAnswer(event: FormEvent) {
    event.preventDefault()
    if (problem.kind === 'equation') {
      const equation = value.trim()
      const outcome = checkMathsEquation(equation, problem.answer, problem.variables)
      if (outcome === 'invalid' || outcome === 'solved') {
        setError(outcome === 'solved'
          ? 'Write the relationship before you calculate the answer. Include the operations.'
          : 'Enter one equation with an equals sign. Use the letters named in the problem.')
        return
      }
      void submit(equation)
      return
    }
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
        {!correct && feedback.response !== null && <p>{problem.kind === 'choice' && typeof feedback.response === 'number'
          ? problem.choices[feedback.response].feedback ?? `You chose “${problem.choices[feedback.response].text}”.`
          : `You entered ${feedback.response.toLocaleString()}${problem.kind === 'number' ? ` ${problem.unit}` : ''}.`}</p>}
        <QuantityMap problem={problem} />
        <p>{problem.solution}</p>
      </div>
      <button type="button" className="primary course-primary" onClick={() => advance(feedback)}>{nextLabel}</button>
    </> : <>
      <p><strong>{problem.task}</strong></p>
      {problem.kind === 'choice' ? <div className="answer-options">{problem.choices.map(({ text }, index) =>
        <button key={text} type="button" disabled={busy} onClick={() => void submit(index)}>{text}</button>)}</div>
        : <form onSubmit={checkTypedAnswer} className={problem.kind === 'equation' ? 'stack maths-equation' : 'maths-number'}>
          {problem.kind === 'equation' ? <label>Your equation
            <input type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={100}
              value={value} disabled={busy} onChange={event => setValue(event.target.value)} required aria-describedby="maths-equation-help" />
            <small id="maths-equation-help">Use +, −, *, / and parentheses. For example, 2x means 2 × x. Equivalent equations are accepted.</small>
          </label> : <label>Your answer ({problem.unit})
            <input type="text" inputMode="numeric" autoComplete="off" maxLength={12}
              value={value} disabled={busy} onChange={event => setValue(event.target.value)} required />
          </label>}
          <button type="submit" className="primary" disabled={busy}>{problem.kind === 'equation' ? 'Check equation' : 'Check answer'}</button>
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
  const correct = attempts.filter(attempt => {
    const problem = mathsProblems.get(attempt.problemId)
    return problem && correctMathsAnswer(problem, attempt.response)
  })
  const withHelp = correct.filter(attempt => attempt.usedHint).length
  const skipped = attempts.filter(attempt => attempt.response === null).length
  return <>
    <p>{correct.length - withHelp} solved without a hint · {withHelp} solved with a hint · {attempts.length - correct.length - skipped} to revisit · {skipped} skipped</p>
    <p className="muted">These results describe this mission only. Explain an equation in your own words to check that the method sticks.</p>
  </>
}

type Stories = MathsStorySet['stories']
const blankStories: Stories = ['', '', '']

function StoryWorkshop({ saved, save }: { saved: MathsStorySet[]; save: MathsSave }) {
  const last = new Map<MathsWritingPrompt, MathsStorySet>()
  for (const set of saved) {
    const previous = last.get(set.promptId)
    if (!previous || set.at >= previous.at) last.set(set.promptId, set)
  }
  const [choice, setChoice] = useState<MathsWritingPrompt>(() =>
    mathsWritingPrompts.find(prompt => !last.has(prompt.id))?.id ?? mathsWritingPrompts[0].id)
  const [drafts, setDrafts] = useState<Partial<Record<MathsWritingPrompt, Stories>>>({})
  const prompt = mathsWritingPrompts.find(entry => entry.id === choice)!
  return <>
    <p>Choose a relationship and write three different word problems that use it. Give each story a clear question. Ask someone else to write the equation back without seeing yours.</p>
    <label>Choose a writing challenge<select value={choice} onChange={event => {
      const next = mathsWritingPrompts.find(entry => entry.id === event.target.value)
      if (next) setChoice(next.id)
    }}>
      {mathsWritingPrompts.map(entry => <option key={entry.id} value={entry.id}>{entry.title}{last.has(entry.id) ? ' · saved' : ''}</option>)}
    </select></label>
    <div className="inset maths-writing-model">
      <p><strong>{prompt.relationship}</strong></p>
      <p>{prompt.check}</p>
    </div>
    <details className="course-support"><summary>Checklist for a family review</summary><ul>
      <li>Does every number in the equation have a job in each story?</li>
      <li>Can someone else tell which amount is unknown and how it relates to the others?</li>
      <li>When you put your answer back in, does it still fit the story and its units?</li>
    </ul></details>
    <StoryForm key={choice} choice={choice} stories={drafts[choice] ?? last.get(choice)?.stories ?? blankStories}
      saved={last.get(choice)} edit={stories => setDrafts(current => ({ ...current, [choice]: stories }))} save={save} />
  </>
}

function StoryForm({ choice, stories, saved, edit, save }: {
  choice: MathsWritingPrompt; stories: Stories; saved?: MathsStorySet; edit: (stories: Stories) => void; save: MathsSave
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<MathsStorySet | undefined>(undefined)
  const unchanged = !!saved && stories.every((story, index) => story.trim() === saved.stories[index])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || unchanged || !validMathsStories(stories)) return
    const cleaned = stories.map(story => story.trim()) as Stories
    const previous = request.current
    const set = previous && cleaned.every((story, index) => story === previous.stories[index]) ? previous :
      { id: crypto.randomUUID(), promptId: choice, at: new Date().toISOString(), stories: cleaned }
    request.current = set
    setBusy(true)
    setError('')
    try { await save(current => saveMathsStorySet(current, set)) }
    catch (cause) { setError(errorMessage(cause)) }
    finally { setBusy(false) }
  }

  return <form className="stack" onSubmit={submit}>
    {stories.map((story, index) => <label key={index}>Story {index + 1}
      <textarea value={story} maxLength={mathsStoryLimit} disabled={busy} required onChange={event => {
        const next = [...stories] as Stories
        next[index] = event.target.value
        edit(next)
      }} />
    </label>)}
    <p className="muted">Save three different stories. Use the checklist to review them together; the lab doesn’t grade the writing.</p>
    <button className="primary course-primary" type="submit" disabled={busy || unchanged || !validMathsStories(stories)}>
      {busy ? 'Saving…' : 'Save three stories'}
    </button>
    {unchanged && <p role="status">Stories saved privately.</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>
}

function SourceNote() {
  return <details className="course-support">
    <summary>What this covers from the Homeschool Math article</summary>
    <ul>
      <li><strong>Addition situations:</strong> find a total or a missing part; write two unknown parts with one letter, including a fraction of another part.</li>
      <li><strong>Subtraction and comparisons:</strong> tell “how many more?” apart from a given difference, then link several clues in order.</li>
      <li><strong>Before and after:</strong> name both quantities and translate a relationship in words into an equation with letters.</li>
      <li><strong>Write problems in reverse:</strong> three stories each about two payments, a percentage discount, a monthly budget, and a two-leg journey.</li>
    </ul>
    <p>Based on <a href={wordProblemsSource}>Homeschool Math: {linearEquationTopic.description}</a>, with worked examples and new practice stories.</p>
  </details>
}
