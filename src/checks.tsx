import { useState } from 'react'
import { kanaItems, type kanaRows } from '../content/kana.ts'
import { grammarId, type Lesson } from '../content/lessons.ts'
import { kanaSets, type CheckKind, type KanaRun, type KanaSet } from './draft.ts'
import { kanaFor, minimumKanaCorrect, quizId, reviewItems, shuffled, type DailyAssessment } from './learning.ts'
import { AudioButtons, Japanese, PhraseView, PronunciationButton, type Audio, type Preferences } from './japanese.tsx'
import type { Assistance, Check } from './progress.ts'
import type { LearnerProfile } from './profile.ts'

type Kana = typeof kanaRows[number]['hiragana'][number]
type RecordCheck = (check: Check) => void

type ChangeKana = (run: KanaRun | null, check?: Check) => void

function randomRun(set: KanaSet, items: Kana[]): KanaRun {
  const deck = shuffled(items).map(question => {
    const alternatives = kanaItems.filter(candidate => candidate.script === question.script && candidate.id !== question.id)
    return { id: question.id, choices: shuffled([question, ...shuffled(alternatives).slice(0, 4)]).map(choice => choice.reading) }
  })
  return { id: `kana-${crypto.randomUUID()}`, set, deck, cursor: 0, responses: [] }
}

const kanaById = new Map(kanaItems.map(item => [item.id, item]))

function KanaQuiz({ run, items, change, alreadyPassed }: { run: KanaRun; items: Kana[]; change: ChangeKana; alreadyPassed: boolean }) {
  const { deck, cursor, responses } = run
  const question = deck[cursor]
  const item = question && kanaById.get(question.id)
  const answer = responses[cursor]

  if (!item) {
    const missed = deck.flatMap(({ id }, index) => {
      const entry = kanaById.get(id)
      return entry && responses[index] !== entry.reading ? [entry] : []
    })
    const correct = deck.length - missed.length
    const taught = run.set === kanaSets[0]
    const passed = correct >= minimumKanaCorrect(deck.length)
    const needsRetake = taught && !passed && !alreadyPassed
    return <>
      <h3>{correct}/{deck.length} correct</h3>
      {taught && <p role="status"><strong>{passed ? 'Kana passed' : alreadyPassed ? 'Earlier kana pass kept' : 'Kana retake required'}</strong>
        {' '}· need {minimumKanaCorrect(deck.length)} of {deck.length} in one run</p>}
      <p>{missed.length ? <>Review: {missed.map(question => `${question.glyph} (${question.reading})`).join(' · ')}</> : 'All items recognized in this check.'}</p>
      <p className="muted">Save the study session to keep these attempts in progress.</p>
      <button className={needsRetake ? 'primary' : undefined} type="button" onClick={() => change(randomRun(run.set, items))}>Retake kana check</button>
    </>
  }

  return <>
    <p className="eyebrow">Question {cursor + 1} / {deck.length}</p>
    <p className="glyph quiz-glyph" lang="ja">{item.glyph}</p>
    <p>Which sound does this character represent?</p>
    {answer === undefined && <div className="actions">
      {question.choices.map(choice => <button type="button" key={choice} disabled={answer !== undefined} onClick={() => {
        change({ ...run, responses: [...responses, choice] }, {
          itemId: item.id, skill: 'kana', mode: 'recognition', assistance: 'none',
          correct: choice === item.reading, response: choice, source: 'browser-quiz',
          ...(run.id && { kanaRun: { id: run.id, scope: run.set === kanaSets[0] ? 'lesson' : 'reference' } }),
        })
      }}>{choice}</button>)}
    </div>}
    {answer !== undefined && <>
      <p className="course-feedback" role="status">{answer === item.reading ? `Correct: ${item.reading}.` : `The answer is ${item.reading}. You chose ${answer}.`}</p>
      <button className="primary course-primary" type="button" onClick={() => change({ ...run, cursor: cursor + 1 })}>
        {cursor + 1 === deck.length ? 'See results' : 'Next kana'}
      </button>
    </>}
  </>
}

function Comprehension({ lesson, skill, preferences, audio, record, previous, alreadyPassed }: {
  lesson: Lesson; skill: 'reading' | 'listening'; preferences: Preferences; audio: Audio; record: RecordCheck; previous?: Check; alreadyPassed: boolean
}) {
  const question = lesson[skill]
  const [choices, setChoices] = useState(() => shuffled(question.choices))
  const [answer, setAnswer] = useState<string | null>(previous?.response ?? null)
  const [plays, setPlays] = useState(0)
  const listening = skill === 'listening'
  const needsRetake = answer !== question.choices[0] && !alreadyPassed

  return <>
    <p>{listening ? 'Listen without the transcript. Choose the meaning you heard.' : 'Read the Japanese and choose its meaning.'}</p>
    {listening
      ? <AudioButtons audio={audio} text={question.japanese} naturalFirst onHeard={() => setPlays(count => count + 1)} />
      : <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>}
    {answer === null && <div className="answer-options">
      {choices.map(choice => <button key={choice} type="button" disabled={listening && (!plays || audio.active)} onClick={() => {
        setAnswer(choice)
        record({
          itemId: quizId(lesson, skill), skill, mode: 'recognition', assistance: listening && plays > 1 ? 'some' : 'none',
          correct: choice === question.choices[0], source: 'browser-quiz', response: choice,
          ...(listening ? { plays } : { furigana: preferences.furigana }),
        })
      }}>{choice}</button>)}
    </div>}
    {answer !== null && <div className="course-feedback" role="status">
      <p>{answer === question.choices[0] ? <strong>Passed.</strong> : <>
        <strong>{needsRetake ? 'Retake required.' : 'Earlier pass kept.'}</strong> Review the meaning: {question.choices[0]}
      </>}</p>
      {listening && <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>}
      <button className={needsRetake ? 'primary' : undefined} type="button" onClick={() => {
        audio.stop()
        setAnswer(null)
        setPlays(0)
        setChoices(shuffled(question.choices))
      }}>{needsRetake ? `Retake ${skill} check` : 'Practise again'}</button>
    </div>}
  </>
}

function RetrievalCard({ id, record, preferences, audio, transfer = false, onDone }: {
  id: string; record: RecordCheck; preferences: Preferences; audio: Audio; transfer?: boolean; onDone?: () => void
}) {
  const item = reviewItems.get(id)
  const [revealed, setRevealed] = useState(false)
  const [graded, setGraded] = useState(false)
  const [response, setResponse] = useState('')
  if (!item) return null
  const { prompt, answer, japanesePrompt, japaneseAnswer, skill } = item
  const modelAudio = japaneseAnswer ? answer : japanesePrompt ? prompt : null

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
      {modelAudio && <PronunciationButton audio={audio} text={modelAudio} />}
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

export function ReviewDeck({ ids, record, preferences, audio }: { ids: string[]; record: RecordCheck; preferences: Preferences; audio: Audio }) {
  const [index, setIndex] = useState(0)
  if (!ids.length) return <p>No items are due for review yet. On Day 1, try saying any Japanese greeting you already know; skipping is fine.</p>
  const id = ids[index]
  if (!id) return <p>Review finished. Save your session to update the schedule.</p>
  return <>
    <p className="muted">Item {index + 1} / {ids.length}</p>
    <RetrievalCard key={id} id={id} record={record} preferences={preferences} audio={audio} onDone={() => { audio.stop(); setIndex(index + 1) }} />
  </>
}

export function GuidedNamePractice({ lesson, preferences, audio, profile }: {
  lesson: Lesson; preferences: Preferences; audio: Audio; profile?: LearnerProfile
}) {
  const [selected, select] = useState<string | null>(null)
  const name = profile?.japaneseName || profile?.name
  return <div className="guided-grammar">
    <p>{lesson.grammar.explanation}</p>
    <p className="muted">This practice is separate from the four required checks.</p>
    <h3>1. Listen and copy</h3>
    <p>Tap Listen, then say the whole line while looking at it. It means “I’m Alex.”</p>
    <PhraseView phrase={lesson.grammar.answer} preferences={preferences} audio={audio} />
    <h3>2. Swap just the name</h3>
    <p className="jp name-frame" lang="ja">
      <Japanese text="私{わたし}は" furigana={preferences.furigana} /> <bdi className="name-slot" lang={profile?.japaneseName ? 'ja' : 'en'}>{name || '[your name]'}</bdi> です。
    </p>
    {preferences.romaji && <p className="muted">Watashi wa {profile?.name || '[your name]'} desu.</p>}
    <p>Say it aloud once with your name, using the line for help. You can say your name as you normally do. That’s enough to mark the grammar study step done.</p>
    <h3>3. Quick self-check <small>(optional)</small></h3>
    <p>Which part changes when a different person introduces themselves?</p>
    <div className="actions">
      {['私は', 'The name', 'です'].map(choice => <button key={choice} type="button" aria-pressed={selected === choice}
        onClick={() => select(choice)} lang={choice === 'The name' ? undefined : 'ja'}>{choice}</button>)}
    </div>
    {selected && <p role="status">{selected === 'The name'
      ? 'Exactly. Keep the beginning and ending, and swap the name.'
      : 'Keep that part. Look at the highlighted slot and try again.'}</p>}
  </div>
}

export function CheckExercise({ lesson, preferences, audio, record, kind, run, changeKana, recorded, marks }: {
  lesson: Lesson; preferences: Preferences; audio: Audio; record: RecordCheck; kind: CheckKind
  run: KanaRun | null; changeKana: ChangeKana; recorded: Check[]; marks: DailyAssessment['marks']
}) {
  const [selected, chooseSet] = useState<KanaSet>(kanaSets[0])
  const set = run?.set ?? selected
  const items = set === kanaSets[0] ? kanaFor(lesson) : kanaItems.filter(item => item.script === (set === kanaSets[1] ? 'hiragana' : 'katakana'))
  const priority = new Set(lesson.guide.priorityWords)
  const words = [...lesson.guide.priorityWords, ...lesson.vocabulary.flatMap(([id]) => priority.has(id) ? [] : [id])]
  const [vocabularyIndex, setVocabularyIndex] = useState(() => {
    const next = words.findIndex(id => !recorded.some(check => check.itemId === id && check.skill === 'vocabulary'))
    return next < 0 ? words.length : next
  })
  const word = words[vocabularyIndex]

  return <>
    {kind === 'kana' && <>
      <p>Use “Taught in this lesson” for today’s check. The full sets are optional practice. Changing sets starts a new run.</p>
      {run ? <KanaQuiz run={run} items={items} change={changeKana} alreadyPassed={marks.kana === 'met'} />
        : <button className="primary course-primary" type="button" onClick={() => changeKana(randomRun(set, items))}>Start randomized kana check</button>}
      <details className="course-support">
        <summary>Change kana set</summary>
        <label>Kana set
          <select value={set} onChange={event => { chooseSet(event.target.value as KanaSet); changeKana(null) }}>
            {kanaSets.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </details>
    </>}
    {(kind === 'reading' || kind === 'listening') &&
      <Comprehension key={kind} lesson={lesson} skill={kind} preferences={preferences} audio={audio} record={record}
        previous={recorded.findLast(check => check.itemId === quizId(lesson, kind) && check.source === 'browser-quiz')} alreadyPassed={marks[kind] === 'met'} />}
    {kind === 'vocabulary' && (word
      ? <>
        <span className="priority-tag">{priority.has(word) ? 'Focus word' : 'Extra practice'}</span>
        <RetrievalCard key={word} id={word} preferences={preferences} audio={audio} record={record} onDone={() => { audio.stop(); setVocabularyIndex(vocabularyIndex + 1) }} />
      </>
      : <><p>Vocabulary check finished. Save the session to keep your attempts.</p><button type="button" onClick={() => setVocabularyIndex(0)}>Retake vocabulary check</button></>)}
    {kind === 'grammar' && <RetrievalCard id={grammarId(lesson.day)} preferences={preferences} audio={audio} record={record} transfer />}
  </>
}
