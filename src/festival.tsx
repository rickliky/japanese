import { useEffect, useRef, useState, type FormEvent } from 'react'
import { festivalClues, festivalMissions, festivalSkills, type FestivalClue, type FestivalSkill } from '../content/festival.ts'
import { addFestivalPlayer, attemptsFor, independentlySolved, nextFestivalDate, recordFestivalAttempt, roundFinished, startFestivalRound,
  type FestivalAttempt, type FestivalPlayer, type FestivalProgress, type FestivalResponse, type FestivalRound } from './festival-progress.ts'
import { AudioButtons, Japanese, type Audio } from './japanese.tsx'
import { shuffled } from './learning.ts'
import { profileFieldLimit } from './profile.ts'
import { formatStudyDate, jstDate } from './progress.ts'
import { errorMessage } from './storage.ts'

type SaveFestival = (update: (progress: FestivalProgress) => FestivalProgress) => Promise<unknown>
const skillName: Record<FestivalSkill, string> = {
  kana: 'Kana sounds', reading: 'Reading for meaning', listening: 'Listening', speaking: 'Speaking',
}

export function FamilyFestival({ progress, save, today, audio, suggestions, solo }: {
  progress: FestivalProgress; save: SaveFestival; today: string; audio: Audio; suggestions: string[]
  solo?: { id: string; name: string }
}) {
  const [playerId, selectPlayer] = useState<string>()
  const [nickname, setNickname] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const player = progress.players.find(entry => entry.id === (solo?.id ?? playerId))

  async function addPlayer() {
    const id = solo?.id ?? crypto.randomUUID()
    if (solo) selectPlayer(id)
    setSaving(true)
    setError('')
    try {
      const date = jstDate()
      await save(current => {
        const next = addFestivalPlayer(current, id, solo?.name ?? nickname)
        return solo ? startFestivalRound(next, id, 0, date) : next
      })
      setNickname('')
      selectPlayer(id)
    } catch (cause) {
      if (solo) selectPlayer(undefined)
      setError(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  function submitPlayer(event: FormEvent) {
    event.preventDefault()
    void addPlayer()
  }

  return <>
    <section className="lesson-cover festival-cover">
      <div>
        <p className="eyebrow">Three short games · about 10 minutes each</p>
        <h1>Family Festival</h1>
        <p className="cover-summary">Try clues, collect stamps and light a lantern. Each new day uses what we learned about how you read, listen and speak.</p>
      </div>
      <span className="cover-kana" aria-hidden="true">🏮</span>
    </section>
    {player ? <PlayerTrail key={player.id} player={player} today={today} audio={audio} save={save} startPlaying={!!solo && playerId === player.id} back={solo ? undefined : () => {
      audio.stop()
      selectPlayer(undefined)
    }} /> : solo ? <section className="panel">
      <h2>Welcome, <bdi>{solo.name}</bdi></h2>
      <p>Your answers are saved to this account. Hints, replays and skips are welcome.</p>
      <button className="primary" type="button" disabled={saving} onClick={() => void addPlayer()}>{saving ? 'Opening…' : 'Start Day 1'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section> : <section className="panel">
      <h2>Who’s playing?</h2>
      <p>Take turns and make sure each person chooses her own answers. Hints and replay are welcome. Anyone can skip a clue and still get a stamp.</p>
      {progress.players.length > 0 && <div className="tiles">
        {progress.players.map(entry => <article key={entry.id} className="inset">
          <h3><bdi>{entry.name}</bdi></h3>
          <p>{entry.rounds.filter(roundFinished).length} of {festivalMissions.length} stamps</p>
          <button type="button" onClick={() => selectPlayer(entry.id)}>Play as <bdi>{entry.name}</bdi></button>
        </article>)}
      </div>}
      {progress.players.length === 2 && progress.players.every(entry => entry.rounds.filter(roundFinished).length === festivalMissions.length) &&
        <p><strong>🏮 You lit the team lantern!</strong> Both players completed the festival.</p>}
      {progress.players.length < 2 && <form className="stack" onSubmit={submitPlayer}>
        <label>Player nickname<input value={nickname} onChange={event => setNickname(event.target.value)} required maxLength={profileFieldLimit} autoComplete="off" /></label>
        <div className="actions">
          {suggestions.filter(name => !progress.players.some(entry => entry.name.toLowerCase() === name.toLowerCase())).map(name =>
            <button key={name} type="button" onClick={() => setNickname(name)}>Use <bdi>{name}</bdi></button>)}
          <button type="submit" className="primary" disabled={saving || !nickname.trim()}>{saving ? 'Saving…' : 'Add player'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>}
    </section>}
  </>
}

function PlayerTrail({ player, today, save, audio, back, startPlaying }: {
  player: FestivalPlayer; today: string; save: SaveFestival; audio: Audio; back?: () => void; startPlaying: boolean
}) {
  const [playing, setPlaying] = useState(startPlaying)
  const [feedbackId, showFeedback] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const last = player.rounds.at(-1)
  const missionDone = last ? roundFinished(last) : false
  const missionIndex = player.rounds.length - (last && !missionDone ? 1 : 0)
  const openingDate = nextFestivalDate(last)
  const canPlay = missionIndex < festivalMissions.length && (!openingDate || today >= openingDate)
  const feedback = last?.attempts.find(attempt => attempt.id === feedbackId)
  const clueId = feedback?.clueId ?? last?.deck[last.attempts.length]
  const clue = clueId ? festivalClues.get(clueId) : undefined

  async function start() {
    setError('')
    setSaving(true)
    try {
      await save(current => startFestivalRound(current, player.id, missionIndex, jstDate()))
      setPlaying(true)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  async function record(answer: Omit<FestivalAttempt, 'id' | 'clueId' | 'at'>) {
    if (!clue || saving) return
    const attempt = { ...answer, id: crypto.randomUUID(), clueId: clue.id, at: new Date().toISOString() }
    setError('')
    setSaving(true)
    audio.stop()
    try {
      await save(current => recordFestivalAttempt(current, player.id, player.rounds.length - 1, attempt))
      showFeedback(attempt.id)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  return <section className="panel festival-trail">
    <div className="actions festival-trail-heading">
      <h2><bdi>{player.name}</bdi>’s festival trail</h2>
      {back && <button type="button" onClick={back} disabled={saving}>Switch player</button>}
    </div>
    <ol className="festival-stamps">
      {festivalMissions.map((mission, index) => {
        const round = player.rounds[index]
        return <li key={mission.title} data-stamped={round && roundFinished(round) ? 'true' : undefined}>
          <strong>Day {index + 1}</strong>
          <span>{mission.title}</span>
          <small>{round ? roundFinished(round) ? 'Stamp earned' : `${round.attempts.length}/${round.deck.length} clues saved` : 'Unplayed'}</small>
        </li>
      })}
    </ol>
    {playing && last && clue ? <>
      <Puzzle key={clue.id} clue={clue} audio={audio} busy={saving} record={record} feedback={feedback}
        position={`${feedback ? last.attempts.length : last.attempts.length + 1} of ${last.deck.length}`}
        next={() => { audio.stop(); showFeedback(undefined); if (missionDone) setPlaying(false) }} final={missionDone} />
      <button type="button" onClick={() => { audio.stop(); setPlaying(false); showFeedback(undefined) }} disabled={saving}>Pause mission</button>
    </> : missionIndex === festivalMissions.length ? <p><strong>🏮 Trail complete!</strong> Your stamps are saved. Open the notes to see what to try next.</p>
      : <>
        <h3>{festivalMissions[missionIndex].title}</h3>
        <p>{festivalMissions[missionIndex].story}</p>
        {!canPlay && openingDate
          ? <p>Next mission opens {formatStudyDate(openingDate)} JST. The gap lets us check what sticks.</p>
          : <button type="button" className="primary" onClick={() => void start()} disabled={saving || !canPlay}>{saving ? 'Opening…' : last && !missionDone ? 'Continue mission' : `Start Day ${missionIndex + 1}`}</button>}
      </>}
    {error && <p className="error" role="alert">{error}</p>}
    {player.rounds.some(round => round.attempts.length > 0) && <details>
      <summary>Placement notes for a parent</summary>
      <p>These are small samples for choosing the next activities. They don’t give a fluency level. Reading means finding the meaning, not reading aloud.</p>
      {player.rounds.map((round, index) => round.attempts.length > 0 && <PlacementNotes key={index} round={round} day={index + 1} />)}
      {last && missionDone && <NextPractice round={last} />}
    </details>}
  </section>
}

function Puzzle({ clue, audio, busy, record, feedback, position, next, final }: {
  clue: FestivalClue; audio: Audio; busy: boolean; record: (answer: Omit<FestivalAttempt, 'id' | 'clueId' | 'at'>) => Promise<void>
  feedback?: FestivalAttempt; position: string; next: () => void; final: boolean
}) {
  const [hint, showHint] = useState(false)
  const [model, showModel] = useState(false)
  const [plays, setPlays] = useState(0)
  const [slow, setSlow] = useState(false)
  const [source, setSource] = useState<'self' | 'partner'>('self')
  const [order] = useState(() => clue.skill === 'speaking' ? [] : shuffled(clue.choices.map((_, index) => index)))
  const region = useRef<HTMLElement>(null)
  useEffect(() => { region.current?.focus() }, [feedback?.id])

  function submit(response: FestivalResponse) {
    const help = model || (response.type === 'speaking' && response.score === 1) ? 'model' : hint ? 'hint' : 'none'
    void record({ response, help, plays, slow })
  }

  return <section className="inset festival-puzzle" ref={region} tabIndex={-1} aria-labelledby="festival-clue-title">
    <p className="eyebrow">Clue {position} · {skillName[clue.skill]}</p>
    <h3 id="festival-clue-title">{clue.task}</h3>
    {feedback ? <>
      <ClueFeedback clue={clue} attempt={feedback} audio={audio} />
      <button type="button" className="primary" onClick={next}>{final ? 'Collect my stamp' : 'Next clue'}</button>
    </> : <>
      {(clue.skill === 'listening' || clue.skill === 'speaking')
        ? <AudioButtons audio={audio} text={clue.japanese} subject="the host’s clue" onHeard={pace => {
          setPlays(count => Math.min(100, count + 1))
          if (pace === 'slow') setSlow(true)
        }} />
        : <p className={`jp festival-japanese${clue.skill === 'kana' ? ' glyph' : ''}`}><Japanese text={clue.japanese} furigana={false} /></p>}
      <div className="actions">
        <button type="button" onClick={() => showHint(true)} disabled={hint || busy}>I’d like a hint</button>
        <button type="button" disabled={busy} onClick={() => submit(clue.skill === 'speaking'
          ? { type: 'speaking', score: null, source } : { type: 'choice', option: null })}>Skip this clue</button>
      </div>
      {hint && <p role="status">{clue.hint}</p>}
      {clue.skill === 'speaking' ? <>
        <p>Say your answer aloud. Then choose how it went. The portal doesn’t record or score your voice.</p>
        <label>Who heard the answer?
          <select value={source} onChange={event => setSource(event.target.value === 'partner' ? 'partner' : 'self')} disabled={busy}>
            <option value="self">Just me</option><option value="partner">A parent or speaking partner</option>
          </select>
        </label>
        <button type="button" disabled={model || busy} onClick={() => { audio.stop(); showModel(true) }}>Use a model for help</button>
        {model && <SpeakingModel clue={clue} audio={audio} />}
        <div className="answer-options">
          <button type="button" disabled={busy || hint || model} onClick={() => submit({ type: 'speaking', score: 3, source })}>I said it on my own</button>
          <button type="button" disabled={busy} onClick={() => submit({ type: 'speaking', score: 2, source })}>I said part of it or needed a little help</button>
          <button type="button" disabled={busy} onClick={() => submit({ type: 'speaking', score: 1, source })}>I needed a model to say it</button>
          <button type="button" disabled={busy} onClick={() => submit({ type: 'speaking', score: 0, source })}>I tried and couldn’t say it yet</button>
        </div>
      </> : <div className="answer-options">
        {order.map(index => <button key={index} type="button" disabled={busy || (clue.skill === 'listening' && (!plays || audio.active))}
          onClick={() => submit({ type: 'choice', option: index })}>{clue.choices[index]}</button>)}
      </div>}
      {busy && <p role="status">Saving your clue…</p>}
    </>}
  </section>
}

function SpeakingModel({ clue, audio }: { clue: Extract<FestivalClue, { skill: 'speaking' }>; audio: Audio }) {
  return <div className="phrase">
    <strong>Example to say aloud</strong>
    <div className="jp"><Japanese text={clue.model} /></div>
    <AudioButtons audio={audio} text={clue.model} subject="the example answer" />
  </div>
}

function ClueFeedback({ clue, attempt, audio }: { clue: FestivalClue; attempt: FestivalAttempt; audio: Audio }) {
  if (clue.skill === 'speaking') return <>
    <p>Your turn is saved. Listen to one way to answer and try it once more if you’d like.</p>
    <SpeakingModel clue={clue} audio={audio} />
  </>
  const answer = attempt.response.type === 'choice' ? attempt.response.option : null
  return <>
    <p>{answer === 0 ? 'You found the clue!' : answer === null ? 'Here’s the clue for next time.' : 'Tricky one! Here’s the clue.'}{' '}
      <strong>{clue.choices[0]}</strong></p>
    {clue.skill === 'listening' && <>
      <p className="jp"><Japanese text={clue.japanese} /></p>
      <AudioButtons audio={audio} text={clue.japanese} subject="the clue again" />
    </>}
  </>
}

function PlacementNotes({ round, day }: { round: FestivalRound; day: number }) {
  return <>
    <h3>Day {day} · {round.date} JST</h3>
    <dl className="assessment-list">
      {festivalSkills.map(skill => {
        const attempts = attemptsFor(round, skill)
        const target = round.deck.filter(id => festivalClues.get(id)?.skill === skill).length
        const tried = attempts.filter(attempt => attempt.response.type === 'choice' ? attempt.response.option !== null : attempt.response.score !== null)
        const independent = tried.filter(independentlySolved).length
        return <div key={skill}><dt>{skillName[skill]}</dt><dd>{!tried.length ? `Not yet assessed · ${target} planned` : skill === 'speaking'
          ? tried.map(({ response, help, plays, slow }) => response.type === 'speaking' &&
            `${response.source === 'partner' ? 'Partner observed' : 'Self-report'}: ${response.score}/4 · ${help === 'none' ? 'no answer hint' : `used ${help === 'model' ? 'a model' : 'a hint'}`}${plays ? ` · ${plays} ${plays === 1 ? 'play' : 'plays'}${slow ? ', slow' : ''}` : ''}`)
          : `${independent}/${tried.length} independent · ${tried.filter(attempt => attempt.response.type === 'choice' && attempt.response.option === 0).length}/${tried.length} correct including help · ${target} planned`}</dd></div>
      })}
    </dl>
  </>
}

const practiceSuggestions: Record<FestivalSkill, { more: string; support: string }> = {
  kana: { more: 'Read mixed hiragana and katakana in short words.', support: 'Practise the missed sounds in small groups, then try them in a short word.' },
  reading: { more: 'Try a longer sign with two instructions and work out what to do.', support: 'Work on short written clues, using familiar words or kanji as anchors.' },
  listening: { more: 'Try a new everyday dialogue at natural speed with an unfamiliar speaker.', support: 'Use short clips, with a slow play or repeat, then listen for one key detail.' },
  speaking: { more: 'Try a follow-up question with a partner and answer without a model.', support: 'Practise one short answer aloud with a model, then try it again with less help.' },
}

function NextPractice({ round }: { round: FestivalRound }) {
  return <>
    <h3>What to try next</h3>
    <ul>{festivalSkills.map(skill => {
      const attempts = attemptsFor(round, skill)
      const tried = attempts.filter(({ response }) => response.type === 'choice' ? response.option !== null : response.score !== null)
      const suggestion = !tried.length ? 'Try a short clue first; there’s no result for this skill yet.'
        : skill === 'speaking' && tried.every(({ response }) => response.type === 'speaking' && response.source === 'self')
          ? 'Have a parent or speaking partner listen to a short answer. So far we have self-report only.'
          : attempts.every(independentlySolved) ? practiceSuggestions[skill].more : practiceSuggestions[skill].support
      return <li key={skill}><strong>{skillName[skill]}:</strong> {suggestion}</li>
    })}</ul>
  </>
}
