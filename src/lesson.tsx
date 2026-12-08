import { useEffect, useRef, useState, type FormEvent } from 'react'
import { blocks, rubric, skillLabels, sourceLabels } from '../content/curriculum.ts'
import { friendSheet, interviewBank, lessonId, lessons, type Lesson } from '../content/lessons.ts'
import { Checks, ReviewDeck } from './checks.tsx'
import { AudioButtons, Japanese, PhraseView, type Audio, type Preferences } from './japanese.tsx'
import { introducedBy, kanaFor, quizId } from './learning.ts'
import { jstDate, totalMinutes, zeroMinutes, type Assistance, type Check, type Score, type Session, type Source } from './progress.ts'
import { errorMessage, recordId } from './storage.ts'

export const lessonPath = (lesson: Lesson, mode: 'study' | 'check' | 'log' = 'study') => `#lesson/${lessonId(lesson.day)}/${mode}`

function LessonStudy({ lesson, preferences, audio, reviewIds, record }: {
  lesson: Lesson; preferences: Preferences; audio: Audio; reviewIds: string[]; record: (check: Check) => void
}) {
  return <>
    <section className="panel">
      <h2>Begin with retrieval</h2>
      <p>Use the first few minutes of the vocabulary block. Try each item before looking at the model.</p>
      <ReviewDeck ids={reviewIds} record={record} preferences={preferences} />
    </section>
    <section className="panel">
      <p className="eyebrow">01 · 15 minutes</p>
      <h2>Kana and reading</h2>
      <div className="kana-grid">
        {kanaFor(lesson).map(item => <button className="kana-tile" type="button" key={item.id}
          disabled={!audio.voice} aria-label={`Play ${item.glyph}`} onClick={() => audio.play(item.glyph, 0.75)}>
          <span className="glyph" lang="ja">{item.glyph}</span>
          {preferences.romaji && <span>{item.reading}</span>}
        </button>)}
      </div>
      <p>{lesson.readingTip}</p>
      {!audio.voice && <p className="muted">No Japanese browser voice is available. Use the readings as a guide and ask a friend to model the sounds.</p>}
      <p>Use the last few minutes of this block for the randomized kana check.</p>
    </section>
    <section className="panel">
      <p className="eyebrow">02 · 10 minutes</p>
      <h2>Vocabulary and useful phrases</h2>
      <div className="phrase-grid">{lesson.vocabulary.map(([id, ...phrase]) => <PhraseView key={id} phrase={phrase} preferences={preferences} />)}</div>
      <h3>Put the words together</h3>
      <div className="phrase-grid">{lesson.phrases.map(phrase => <PhraseView key={phrase[0]} phrase={phrase} preferences={preferences} />)}</div>
    </section>
    <section className="panel">
      <p className="eyebrow">03 · 10 minutes</p>
      <h2>{lesson.grammar.title}</h2>
      <p>{lesson.grammar.explanation}</p>
      <p><strong>Try it:</strong> {lesson.grammar.prompt}</p>
      <a href={lessonPath(lesson, 'check')}>Open the checks for feedback</a>
    </section>
    <section className="panel">
      <p className="eyebrow">04 · 10 minutes</p>
      <h2>Listening and shadowing</h2>
      <p>Start with the audio-only check before reading the transcript. Then listen to a model sentence slowly and at natural speed. Pause and echo aloud, then try saying it along with the voice.</p>
      <AudioButtons audio={audio} text={(lesson.phrases[0] ?? lesson.interviewModel)[0]} />
      <details><summary>Show shadowing text</summary>
        <PhraseView phrase={lesson.phrases[0] ?? lesson.interviewModel} preferences={preferences} />
      </details>
      <p className="muted">Browser audio is a listening aid. A partner or reviewed audio is needed for pronunciation feedback.</p>
    </section>
    <section className="panel">
      <p className="eyebrow">05 · 10 minutes</p>
      <h2>Speaking practice</h2>
      <p>{lesson.speaking}</p>
      <p>Take 5–10 minutes with a Japanese-speaking friend. If no one is available, use a voice tutor or record yourself and label that practice accordingly.</p>
      <FriendSheet lesson={lesson} />
    </section>
    <section className="panel">
      <p className="eyebrow">06 · 5 minutes</p>
      <h2>Interview practice and wrap-up</h2>
      <InterviewPrompt lesson={lesson} preferences={preferences} />
      <p>Try a short answer aloud, then log actual time, errors and support. Move on after at least 80% of the taught kana, a correct reading check, and listening and speaking evidence. Missing evidence can be added in a later session.</p>
      <a className="button primary" href={lessonPath(lesson, 'check')}>Open daily check</a>
    </section>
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

export function InterviewPrompt({ lesson, preferences }: { lesson: Lesson; preferences: Preferences }) {
  const question = interviewBank[lesson.interviewId]
  return <>
    <p className="jp"><Japanese text={question.japanese} furigana={preferences.furigana} /></p>
    {preferences.english && <p>{question.english}</p>}
    <p>Answer in 10–15 seconds using only true facts. If the prompt is a repair phrase, practise saying it politely after an unclear question.</p>
    <details><summary>Show a short model after your attempt</summary><PhraseView phrase={lesson.interviewModel} preferences={preferences} /></details>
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
    <p>Only add a score after an observed or self-reported attempt. Use the notes for prompts, hesitation, assistance and corrections.</p>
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
      <label>Rubric v1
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

function SessionForm({ draft, setDraft, lesson, record, save, busy, revision }: {
  draft: Session; setDraft: (patch: Partial<Session>) => void; lesson: Lesson; record: (check: Check) => void;
  save: (event: FormEvent) => void; busy: boolean; revision?: Session
}) {
  const itemIds = introducedBy(lesson)
  const oral = oralSkills.map(skill => ({
    skill, check: draft.checks.findLast(check => check.skill === skill),
  }))
  return <section className="panel">
    <h2>{revision ? 'Correct a saved session' : 'Study session log'}</h2>
    <p>{revision ? 'This correction will supersede the original in totals. Both versions stay in history.' : 'Enter the minutes you actually studied. The suggested 60-minute schedule is never logged automatically.'}</p>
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
      <button className="primary" disabled={busy} type="submit">{busy ? 'Saving…' : revision ? 'Save correction locally' : 'Save study session locally'}</button>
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

export function LessonView({ lesson, mode, preferences, audio, reviewIds, onSave, revision }: {
  lesson: Lesson; mode: 'study' | 'check' | 'log'; preferences: Preferences; audio: Audio;
  reviewIds: string[]; onSave: (session: Session) => Promise<void>; revision?: Session
}) {
  const key = `nihongo-draft:${lessonId(lesson.day)}:${lesson.version}:${revision?.id ?? 'new'}`
  const [initial] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return { saved, draft: saved ? JSON.parse(saved) as Session : newDraft(lesson, revision), status: saved ? 'Draft restored on this browser.' : '' }
    } catch {
      return { saved: null, draft: newDraft(lesson, revision), status: 'The local draft could not be read.' }
    }
  })
  const [draft, setDraft] = useState(initial.draft)
  const [draftStatus, setDraftStatus] = useState(initial.status)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const expected = useRef(initial.saved)

  useEffect(() => {
    if (draft === initial.draft) return
    try {
      if (localStorage.getItem(key) !== expected.current) {
        setDraftStatus('Another tab changed this draft. Your edits are still here; close the other tab before continuing.')
        return
      }
      const next = JSON.stringify(draft)
      localStorage.setItem(key, next)
      expected.current = next
      setDraftStatus('Draft autosaved in this browser. Save the session to include it in an export.')
    } catch {
      setDraftStatus('Draft storage is unavailable. Keep this tab open until you save the session.')
    }
  }, [draft, initial.draft, key])

  async function save(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    if (!totalMinutes(draft.minutes) && !draft.checks.length && !draft.notes.trim() && !draft.introduced.length) {
      setMessage('Add actual study minutes, a check, or notes before saving.')
      return
    }
    setBusy(true)
    try {
      let changedInAnotherTab = false
      try { changedInAnotherTab = localStorage.getItem(key) !== expected.current } catch { /* IndexedDB may still be available. */ }
      if (changedInAnotherTab) throw new Error('Another tab edited this draft. Copy any unsaved notes, then reload to restore the current draft.')
      await onSave(draft)
      try {
        if (localStorage.getItem(key) === expected.current) localStorage.removeItem(key)
      } catch {
        // The validated session is already saved.
      }
      window.location.hash = 'progress'
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const record = (check: Check) => setDraft(current => ({ ...current, checks: [...current.checks, check] }))
  return <>
    <div className="section-heading">
      <p className="eyebrow">Week 1 · Day {lesson.day} · v{lesson.version} · 60 minutes</p>
      <h1>{lesson.title}</h1>
      <p>Prerequisite: {lesson.day === 1 ? 'none — start here.' : <a href={lessonPath(lessons[lesson.day - 2])}>Day {lesson.day - 1} practice</a>}</p>
      <ul>{lesson.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul>
    </div>
    {!revision && <nav className="actions subnav" aria-label="Lesson modes">
      {(['study', 'check', 'log'] as const).map((entry, index) => <a className="button" key={entry}
        aria-current={mode === entry ? 'page' : undefined} href={lessonPath(lesson, entry)} onClick={audio.stop}>
        {['Study', 'Daily check', 'Session log'][index]}
      </a>)}
    </nav>}
    {draftStatus && <p role="status" className="draft-status">{draftStatus}</p>}
    {mode === 'study' && <LessonStudy lesson={lesson} preferences={preferences} audio={audio} reviewIds={reviewIds} record={record} />}
    {mode === 'check' && <>
      <Checks lesson={lesson} preferences={preferences} audio={audio} record={record} />
      <a className="button primary" href={lessonPath(lesson, 'log')} onClick={audio.stop}>Open session log</a>
    </>}
    {mode === 'log' && <SessionForm draft={draft} setDraft={patch => setDraft(current => ({ ...current, ...patch }))}
      lesson={lesson} record={record} save={save} busy={busy} revision={revision} />}
    {message && <p role="alert" className="error">{message}</p>}
  </>
}
