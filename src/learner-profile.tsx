import { useRef, useState, type FormEvent } from 'react'
import type { Lesson } from '../content/lessons.ts'
import { Japanese, type Preferences } from './japanese.tsx'
import { blankPerson, emptyProfile, maxFamiliarPeople, profileFieldLimit, relationships, validateProfile, type LearnerProfile, type Relationship } from './profile.ts'
import { errorMessage } from './storage.ts'

export function ProfileForm({ profile, save }: { profile?: LearnerProfile; save: (profile: LearnerProfile, expected: LearnerProfile) => Promise<void> }) {
  const [draft, setDraft] = useState(profile ?? emptyProfile)
  const baseline = useRef(profile ?? emptyProfile)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const next = validateProfile(draft)
      await save(next, baseline.current)
      baseline.current = next
      setDraft(next)
      setMessage('Profile saved and synced.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const labels = {
    name: 'What should we call you?',
    japaneseName: 'Your name in Japanese (optional)',
    origin: 'Where you’re from, in Japanese (optional)',
    residence: 'Where you live, in Japanese (optional)',
  } as const
  return <section className="panel">
    <h1>Your study profile</h1>
    <p>Use first names or nicknames. These details sync privately and are used in your practice examples. Leave fields blank to use the standard lesson.</p>
    <form className="stack" onSubmit={submit}>
      <fieldset>
        <legend>About you</legend>
        <div className="form-grid">
          {(Object.keys(labels) as (keyof typeof labels)[]).map(key => <label key={key}>{labels[key]}
            <input type="text" maxLength={profileFieldLimit} lang={key === 'name' ? undefined : 'ja'} value={draft[key]} disabled={busy}
              onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>Names to practise with (optional)</legend>
        <p>Choose up to three people you know. Add Japanese spellings only if you know how they prefer to write their names.</p>
        {Array.from({ length: maxFamiliarPeople }, (_, index) => {
          const person = draft.people[index] ?? blankPerson
          const edit = (patch: Partial<typeof person>) => setDraft(current => ({
            ...current,
            people: Array.from({ length: Math.max(current.people.length, index + 1) }, (_, item) =>
              item === index ? { ...(current.people[item] ?? blankPerson), ...patch } : current.people[item] ?? blankPerson),
          }))
          return <div className="form-grid profile-person" key={index}>
            <label>Person {index + 1} name
              <input type="text" maxLength={profileFieldLimit} value={person.name} disabled={busy} onChange={event => edit({ name: event.target.value })} />
            </label>
            <label>Relationship
              <select aria-label={`Person ${index + 1} relationship`} value={person.relationship} disabled={busy}
                onChange={event => edit({ relationship: event.target.value as Relationship })}>
                {Object.entries(relationships).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>Name in Japanese (optional)
              <input type="text" lang="ja" maxLength={profileFieldLimit} value={person.japaneseName} disabled={busy}
                onChange={event => edit({ japaneseName: event.target.value })} />
            </label>
          </div>
        })}
      </fieldset>
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Syncing…' : 'Save study profile'}</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  </section>
}

export function PersonalPractice({ day, profile, preferences }: { day: Lesson['day']; profile?: LearnerProfile; preferences: Preferences }) {
  if (!profile) return null
  const name = profile.japaneseName || profile.name
  if (day === 1 && (name || profile.origin)) return <details className="inset">
    <summary>Your introduction</summary>
    <p>Try saying it once before reading the model. Start with just your name and where you’re from.</p>
    {name && <p className="jp" lang="ja"><Japanese text="私{わたし}は" furigana={preferences.furigana} /><span dir="auto">{name}</span>です。</p>}
    {profile.origin && <p className="jp" lang="ja"><span dir="auto">{profile.origin}</span><Japanese text="出身{しゅっしん}です。" furigana={preferences.furigana} /></p>}
  </details>
  if (day === 2 && profile.residence) return <details className="inset">
    <summary>Practise with your city</summary>
    <p>Say where you live, then answer the work question with a place that’s true for you.</p>
    <p className="jp" lang="ja"><span dir="auto">{profile.residence}</span><Japanese text="に住{す}んでいます。" furigana={preferences.furigana} /></p>
  </details>
  if (day === 3 && profile.people.length) return <details className="inset">
    <summary>Practise with familiar names</summary>
    <p>Pick someone to introduce using の. Then make up a sentence with も using a fictional detail.</p>
    <ul>{profile.people.map((person, index) => {
      const [label, japanese] = relationships[person.relationship]
      return <li key={index}>
        <strong>{person.name || person.japaneseName}</strong> · {label}
        {japanese && <div lang="ja">{japanese}の<span dir="auto">{person.japaneseName || person.name}</span>です。</div>}
      </li>
    })}</ul>
  </details>
  return null
}
