import { useEffect, useState, type ReactNode } from 'react'
import { japaneseText, type Phrase } from '../content/lessons.ts'

export type Preferences = { furigana: boolean; romaji: boolean; english: boolean; cantonese: boolean }
export const defaultPreferences: Preferences = { furigana: true, romaji: true, english: true, cantonese: false }

export function Japanese({ text, furigana = true }: { text: string; furigana?: boolean }) {
  const parts: ReactNode[] = []
  let cursor = 0
  for (const match of text.matchAll(/([\p{Script=Han}々]+)\{([^}]+)\}/gu)) {
    parts.push(text.slice(cursor, match.index))
    parts.push(furigana ? <ruby key={match.index}>{match[1]}<rp>（</rp><rt>{match[2]}</rt><rp>）</rp></ruby> : match[1])
    cursor = match.index + match[0].length
  }
  return <span lang="ja">{parts}{text.slice(cursor)}</span>
}

export function PhraseView({ phrase: [jp, romaji, english, cantonese], preferences }: { phrase: Phrase; preferences: Preferences }) {
  return <div className="phrase">
    <div className="jp"><Japanese text={jp} furigana={preferences.furigana} /></div>
    {preferences.romaji && <div className="muted">{romaji}</div>}
    {preferences.english && <div>{english}</div>}
    {preferences.cantonese && <div lang="zh-Hant">{cantonese}</div>}
  </div>
}

export function useJapaneseAudio() {
  const synth = window.speechSynthesis
  const japaneseVoices = () => (synth?.getVoices() ?? []).filter(voice => /^ja(?:-|_|$)/i.test(voice.lang))
  const [voices, setVoices] = useState(japaneseVoices)
  const [selected, selectVoice] = useState('')
  const [error, setError] = useState('')
  const voice = voices.find(entry => entry.voiceURI === selected) ?? voices.find(entry => entry.lang === 'ja-JP') ?? voices[0]
  const [active, setActive] = useState<SpeechSynthesisUtterance | null>(null)

  useEffect(() => {
    const update = () => setVoices(japaneseVoices())
    synth?.addEventListener('voiceschanged', update)
    return () => {
      synth?.removeEventListener('voiceschanged', update)
      synth?.cancel()
    }
  }, [synth])

  function play(text: string, rate: number, onHeard?: () => void) {
    if (!synth || !voice) return
    if (typeof SpeechSynthesisUtterance !== 'function') {
      setError('This browser cannot play Japanese speech. Ask a friend to read the prompt.')
      return
    }
    synth.cancel()
    setError('')
    const utterance = new SpeechSynthesisUtterance(japaneseText(text))
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = rate
    utterance.onend = () => {
      onHeard?.()
      setActive(current => current === utterance ? null : current)
    }
    utterance.onerror = event => {
      if (!['canceled', 'interrupted'].includes(event.error)) setError('The Japanese voice could not play. You can retry or use a friend for this check.')
      setActive(current => current === utterance ? null : current)
    }
    setActive(utterance)
    synth.speak(utterance)
  }

  function stop() {
    synth?.cancel()
    setActive(null)
  }

  return { voices, voice, selectVoice, play, stop, active: active !== null, error }
}

export type Audio = ReturnType<typeof useJapaneseAudio>

export function AudioButtons({ audio, text, onHeard }: { audio: Audio; text: string; onHeard?: () => void }) {
  if (!audio.voice) return <p className="muted">No Japanese browser voice is available. Enable a Japanese system voice or ask a friend to read the prompt.</p>
  return <>
    <div className="actions">
      <button type="button" onClick={() => audio.play(text, 0.72, onHeard)}>Play slow</button>
      <button type="button" onClick={() => audio.play(text, 1, onHeard)}>Play natural speed</button>
      {audio.active && <button type="button" onClick={audio.stop}>Stop audio</button>}
    </div>
    {audio.error && <p role="status">{audio.error}</p>}
  </>
}
