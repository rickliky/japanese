import { useLayoutEffect, useRef, useState } from 'react'
import { sentencePatterns, type SentencePattern } from '../content/sentence-practice.ts'
import { AudioButtons, Japanese, PhraseView, type Audio, type Preferences } from './japanese.tsx'

type PracticeDisplay = { preferences: Preferences; audio: Audio }
type Step = 'model' | 'swap' | 'reply'

export function SentencePractice({ preferences, audio }: PracticeDisplay) {
  const [patternIndex, setPatternIndex] = useState(0)
  const pattern = sentencePatterns[patternIndex]

  return <>
    <p>Pick one pattern for this five-minute practice: hear it, change the action, then answer a question aloud.</p>
    <label>Pick a sentence pattern
      <select value={patternIndex} onChange={event => {
        audio.stop()
        setPatternIndex(Number(event.target.value))
      }}>
        {sentencePatterns.map((entry, index) => <option key={entry.id} value={index}>{entry.title}</option>)}
      </select>
    </label>
    <SentenceRound key={pattern.id} pattern={pattern} preferences={preferences} audio={audio} />
  </>
}

const stepTitles: Record<Step, string> = {
  model: '1. Hear and copy',
  swap: '2. Change the action',
  reply: '3. Answer a question',
}

function SentenceRound({ pattern, preferences, audio }: PracticeDisplay & { pattern: SentencePattern }) {
  const [step, setStep] = useState<Step>('model')
  const [exampleIndex, setExampleIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const [model, ...alternatives] = pattern.examples
  const example = alternatives[exampleIndex]

  useLayoutEffect(() => {
    if (moved.current) heading.current?.focus()
  }, [step])

  function moveTo(next: Step) {
    audio.stop()
    setRevealed(false)
    moved.current = true
    setStep(next)
  }

  return <div className="course-question">
    <h3 tabIndex={-1} ref={heading}>{stepTitles[step]}</h3>
    {step !== 'reply' && <p className="jp"><Japanese text={pattern.frame} furigana={preferences.furigana} /></p>}
    {step === 'model' && <>
      <p>{pattern.explanation}</p>
      <p>Play the example slowly, copy it once, then say it at natural speed.</p>
      <PhraseView phrase={model.sentence} preferences={preferences} audio={audio} audioSubject="model sentence" />
      <p className="muted">{pattern.casual}</p>
      <button type="button" className="primary" onClick={() => moveTo('swap')}>Next: change the action</button>
    </>}
    {step === 'swap' && <>
      <p>Keep the ending. Pick a different action below and try saying the whole sentence before revealing the model.</p>
      <label>Action to swap in
        <select value={exampleIndex} onChange={event => {
          audio.stop()
          setRevealed(false)
          setExampleIndex(Number(event.target.value))
        }}>
          {alternatives.map(({ action }, index) => <option key={action[0]} value={index}>{action[2]}</option>)}
        </select>
      </label>
      <details key={example.action[0]}>
        <summary>Hint: show the action in Japanese</summary>
        <PhraseView phrase={example.action} preferences={preferences} />
      </details>
      {revealed
        ? <PhraseView phrase={example.sentence} preferences={preferences} audio={audio} audioSubject="sentence with your chosen action" />
        : <button type="button" onClick={() => setRevealed(true)}>Reveal the sentence</button>}
      <div className="actions"><button type="button" className="primary" onClick={() => moveTo('reply')}>Next: answer a question</button></div>
    </>}
    {step === 'reply' && <>
      <p>Listen first with the words hidden. Answer aloud using the pattern and an activity that’s true for you.</p>
      <AudioButtons audio={audio} text={pattern.question[0]} subject="conversation question" naturalFirst />
      <details>
        <summary>Show the question and an example reply</summary>
        <PhraseView phrase={pattern.question} preferences={preferences} />
        <p>One possible answer:</p>
        <PhraseView phrase={example.sentence} preferences={preferences} audio={audio} audioSubject="example reply" />
      </details>
      <p className="muted">Try the question with a partner, or come back tomorrow and answer again without the model. This practice does not score your speaking.</p>
      <button type="button" onClick={() => moveTo('model')}>Practise again</button>
    </>}
  </div>
}
