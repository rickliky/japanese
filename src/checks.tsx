import { useState } from 'react'
import { kanaItems, type kanaRows } from '../content/kana.ts'
import { grammarId, type Lesson } from '../content/lessons.ts'
import { kanaFor, quizId, reviewItems, shuffled } from './learning.ts'
import { AudioButtons, Japanese, type Audio, type Preferences } from './japanese.tsx'
import type { Assistance, Check } from './progress.ts'

type Kana = typeof kanaRows[number]['hiragana'][number]
type RecordCheck = (check: Check) => void

function KanaQuiz({ items, record }: { items: Kana[]; record: RecordCheck }) {
  const [deck, setDeck] = useState(() => shuffled(items))
  const [answers, setAnswers] = useState<string[]>([])
  const [advanced, setAdvanced] = useState(0)
  const item = deck[advanced]
  const [choices, setChoices] = useState(() => options(deck[0]))
  const answer = answers[advanced]

  function options(question: Kana) {
    const alternatives = kanaItems.filter(candidate => candidate.script === question.script && candidate.id !== question.id)
    return shuffled([question, ...shuffled(alternatives).slice(0, 4)])
  }

  function respond(reading: string) {
    setAnswers(current => [...current, reading])
    record({ itemId: item.id, skill: 'kana', mode: 'recognition', assistance: 'none', correct: reading === item.reading, response: reading, source: 'browser-quiz' })
  }

  if (!item) {
    const missed = deck.filter((question, index) => answers[index] !== question.reading)
    return <>
      <h3>{deck.length - missed.length}/{deck.length} correct</h3>
      <p>{missed.length ? <>Review: {missed.map(question => `${question.glyph} (${question.reading})`).join(' · ')}</> : 'All items recognized in this check.'}</p>
      <p className="muted">Save the study session to keep these attempts in progress.</p>
      <button type="button" onClick={() => {
        const next = shuffled(items)
        setDeck(next)
        setAnswers([])
        setAdvanced(0)
        setChoices(options(next[0]))
      }}>Retake kana check</button>
    </>
  }

  return <>
    <p className="eyebrow">Question {advanced + 1} / {deck.length}</p>
    <p className="glyph quiz-glyph" lang="ja">{item.glyph}</p>
    <p>Which sound does this character represent?</p>
    <div className="actions">
      {choices.map(choice => <button type="button" key={choice.id} disabled={answer !== undefined} onClick={() => respond(choice.reading)}>{choice.reading}</button>)}
    </div>
    {answer !== undefined && <>
      <p role="status">{answer === item.reading ? 'Correct.' : `The answer is ${item.reading}. You chose ${answer}.`}</p>
      <button type="button" onClick={() => {
        setAdvanced(advanced + 1)
        if (deck[advanced + 1]) setChoices(options(deck[advanced + 1]))
      }}>{advanced + 1 === deck.length ? 'See results' : 'Next kana'}</button>
    </>}
  </>
}

function Comprehension({ lesson, skill, preferences, audio, record }: {
  lesson: Lesson; skill: 'reading' | 'listening'; preferences: Preferences; audio: Audio; record: RecordCheck
}) {
  const question = lesson[skill]
  const [choices] = useState(() => shuffled(question.choices))
  const [answer, setAnswer] = useState<string | null>(null)
  const [plays, setPlays] = useState(0)
  const listening = skill === 'listening'

  return <>
    <p>{listening ? 'Listen without the transcript. Choose the meaning you heard.' : 'Read the Japanese and choose its meaning.'}</p>
    {listening
      ? <AudioButtons audio={audio} text={question.japanese} onHeard={() => setPlays(count => count + 1)} />
      : <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>}
    <div className="answer-options">
      {choices.map(choice => <button key={choice} type="button" disabled={answer !== null || (listening && (!plays || audio.active))} onClick={() => {
        setAnswer(choice)
        record({
          itemId: quizId(lesson, skill), skill, mode: 'recognition', assistance: listening && plays > 1 ? 'some' : 'none',
          correct: choice === question.choices[0], source: 'browser-quiz', response: choice,
          ...(listening ? { plays } : { furigana: preferences.furigana }),
        })
      }}>{choice}</button>)}
    </div>
    {answer !== null && <div role="status">
      <p>{answer === question.choices[0] ? 'Correct.' : `Answer: ${question.choices[0]}`}</p>
      {listening && <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>}
    </div>}
  </>
}

export function RetrievalCard({ id, record, preferences, transfer = false, onDone }: {
  id: string; record: RecordCheck; preferences: Preferences; transfer?: boolean; onDone?: () => void
}) {
  const item = reviewItems.get(id)
  const [revealed, setRevealed] = useState(false)
  const [graded, setGraded] = useState(false)
  const [response, setResponse] = useState('')
  if (!item) return null
  const { prompt, answer, japanesePrompt, japaneseAnswer, skill } = item

  function grade(correct: boolean, assistance: Assistance = 'none', transferred = false) {
    const mode = transferred || (transfer && skill === 'grammar') ? 'application' : 'recall'
    record({
      itemId: id, skill, mode, assistance, source: 'self-report', response,
      ...(transferred ? { score: 4 } : { correct }),
    })
    setGraded(true)
  }

  return <div className="retrieval">
    <p>{skill === 'vocabulary' ? 'Recall the Japanese for:' : skill === 'kana' ? 'Recall the reading:' : 'Build the sentence:'}</p>
    <p className={japanesePrompt ? 'jp' : undefined}>{japanesePrompt ? <Japanese text={prompt} /> : prompt}</p>
    {!revealed ? <>
      <label>Type a response (optional if you speak aloud)
        <input maxLength={300} value={response} onChange={event => setResponse(event.target.value)} />
      </label>
      <div className="actions">
        <button type="button" onClick={() => setRevealed(true)}>I attempted it — reveal</button>
        <button type="button" onClick={() => { setRevealed(true); grade(false, 'revealed') }}>Skip and reveal</button>
      </div>
    </> : <>
      <p role="status">Model: {japaneseAnswer ? <Japanese text={answer} furigana={preferences.furigana} /> : answer}</p>
      {!graded && <div className="actions">
        <button type="button" onClick={() => grade(true)}>Recalled independently</button>
        <button type="button" onClick={() => grade(true, 'some')}>Recalled with help</button>
        <button type="button" onClick={() => grade(false)}>Missed</button>
        {skill !== 'kana' && <button type="button" onClick={() => grade(true, 'none', true)}>Also used it independently in a new example</button>}
      </div>}
      {graded && (onDone
        ? <button type="button" onClick={onDone}>Continue</button>
        : <p className="muted">Attempt added to the draft session.</p>)}
    </>}
  </div>
}

export function ReviewDeck({ ids, record, preferences }: { ids: string[]; record: RecordCheck; preferences: Preferences }) {
  const [index, setIndex] = useState(0)
  if (!ids.length) return <p>No items are due for review yet. On Day 1, try saying any Japanese greeting you already know; skipping is fine.</p>
  const id = ids[index]
  if (!id) return <p>Review finished. Save your session to update the schedule.</p>
  return <>
    <p className="muted">Item {index + 1} / {ids.length}</p>
    <RetrievalCard key={id} id={id} record={record} preferences={preferences} onDone={() => setIndex(index + 1)} />
  </>
}

export const checkKinds = ['kana', 'reading', 'listening', 'vocabulary', 'grammar'] as const
export type CheckKind = typeof checkKinds[number]
const sets = ['Taught in this lesson', 'Full hiragana (46)', 'Full katakana (46)'] as const

export function Checks({ lesson, preferences, audio, record, kind, linkTo }: {
  lesson: Lesson; preferences: Preferences; audio: Audio; record: RecordCheck; kind: CheckKind; linkTo: (kind: CheckKind) => string
}) {
  const [set, chooseSet] = useState<typeof sets[number]>(sets[0])
  const items = set === sets[0] ? kanaFor(lesson) : kanaItems.filter(item => item.script === (set === sets[1] ? 'hiragana' : 'katakana'))
  const [started, setStarted] = useState(false)
  const vocabulary = lesson.vocabulary.map(([id]) => id)
  const [vocabularyIndex, setVocabularyIndex] = useState(0)

  return <section className="panel">
    <h2>Daily check</h2>
    <p>Try each prompt once before revealing a model. You can skip a check and keep the result unassessed. Log oral and interview evidence separately below.</p>
    <nav className="actions" aria-label="Check type">
      {checkKinds.map(name => <a key={name} className="button capitalize" href={linkTo(name)} aria-current={kind === name ? 'page' : undefined} onClick={audio.stop}>{name}</a>)}
    </nav>
    <h3 className="capitalize-first">{kind} check</h3>
    {kind === 'kana' && <>
      <label>Kana set
        <select value={set} onChange={event => { chooseSet(event.target.value as typeof set); setStarted(false) }}>
          {sets.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {started ? <KanaQuiz key={set} items={items} record={record} /> : <button type="button" onClick={() => setStarted(true)}>Start randomized kana check</button>}
    </>}
    {(kind === 'reading' || kind === 'listening') &&
      <Comprehension key={kind} lesson={lesson} skill={kind} preferences={preferences} audio={audio} record={record} />}
    {kind === 'vocabulary' && (vocabulary[vocabularyIndex]
      ? <RetrievalCard key={vocabulary[vocabularyIndex]} id={vocabulary[vocabularyIndex]} preferences={preferences} record={record} onDone={() => setVocabularyIndex(vocabularyIndex + 1)} />
      : <p>Vocabulary check finished. Save the session to keep your attempts.</p>)}
    {kind === 'grammar' && <RetrievalCard id={grammarId(lesson.day)} preferences={preferences} record={record} transfer />}
  </section>
}
