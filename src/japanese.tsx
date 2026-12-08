import { useEffect, useRef, useState, type ReactNode } from 'react'
import { japaneseText, type Phrase } from '../content/lessons.ts'
import studyAudio from '../content/study-audio.json'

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

export function PhraseView({ phrase: [jp, romaji, english, cantonese], preferences, audio, priority = false }: {
  phrase: Phrase; preferences: Preferences; audio?: Audio; priority?: boolean
}) {
  return <div className={`phrase${priority ? ' phrase-priority' : ''}`}>
    {priority && <span className="priority-tag">Focus word</span>}
    <div className="jp"><Japanese text={jp} furigana={preferences.furigana} /></div>
    {preferences.romaji && <div className="muted">{romaji}</div>}
    {preferences.english && <div>{english}</div>}
    {preferences.cantonese && <div lang="zh-Hant">{cantonese}</div>}
    {audio && <PronunciationButton audio={audio} text={jp} />}
  </div>
}

type Pace = 'natural' | 'slow'
type Playback = { cancel: () => void }
const clips: Record<string, { natural: string; slow?: string }> = studyAudio
const clipFor = (text: string) => Object.hasOwn(clips, text) ? clips[text] : undefined

export function useJapaneseAudio() {
  const synth = window.speechSynthesis
  const japaneseVoices = () => (synth?.getVoices() ?? []).filter(voice => /^ja(?:-|_|$)/i.test(voice.lang))
  const [voices, setVoices] = useState(japaneseVoices)
  const [selected, selectVoice] = useState('')
  const [error, setError] = useState('')
  const voice = voices.find(entry => entry.voiceURI === selected) ?? voices.find(entry => entry.lang === 'ja-JP') ?? voices[0]
  const playing = useRef<Playback | null>(null)
  const [active, setActive] = useState(false)

  useEffect(() => {
    const update = () => setVoices(japaneseVoices())
    synth?.addEventListener('voiceschanged', update)
    return () => {
      synth?.removeEventListener('voiceschanged', update)
      const previous = playing.current
      playing.current = null
      previous?.cancel()
    }
  }, [synth])

  function canPlay(text: string) {
    return !!clipFor(japaneseText(text)) || (!!voice && typeof SpeechSynthesisUtterance === 'function')
  }

  function play(text: string, pace: Pace = 'natural', onHeard?: () => void) {
    stop()
    setError('')
    const japanese = japaneseText(text)
    const clip = clipFor(japanese)

    function complete(playback: Playback, problem?: string) {
      if (playing.current !== playback) return
      playing.current = null
      setActive(false)
      if (problem) setError(problem)
      else onHeard?.()
    }

    if (clip) {
      const name = (pace === 'slow' && clip.slow) || clip.natural
      const player = new window.Audio(new URL(`audio/${name}`, document.baseURI).href)
      if (pace === 'slow' && !clip.slow) player.playbackRate = 0.82
      const playback = { cancel: () => {
        player.onended = null
        player.onerror = null
        player.pause()
        player.removeAttribute('src')
        player.load()
      } }
      const failed = () => complete(playback, 'This audio clip couldn’t play. Check your connection and try again.')
      player.onended = () => complete(playback)
      player.onerror = failed
      playing.current = playback
      setActive(true)
      void player.play().catch(failed)
      return
    }
    if (!synth || !voice || typeof SpeechSynthesisUtterance !== 'function') return
    const utterance = new SpeechSynthesisUtterance(japanese)
    const playback = { cancel: () => synth.cancel() }
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = pace === 'slow' ? 0.82 : 1
    utterance.onend = () => complete(playback)
    utterance.onerror = () => complete(playback, 'The device’s Japanese voice couldn’t play. You can retry or use a friend for this check.')
    playing.current = playback
    setActive(true)
    synth.speak(utterance)
  }

  function stop() {
    const previous = playing.current
    playing.current = null
    previous?.cancel()
    setActive(false)
  }

  return { voices, voice, selectVoice, canPlay, play, stop, active, error }
}

export type Audio = ReturnType<typeof useJapaneseAudio>

export function PronunciationButton({ audio, text }: { audio: Audio; text: string }) {
  if (!audio.canPlay(text)) return null
  return <button className="phrase-pronunciation" type="button" aria-label={`Listen to ${japaneseText(text)}`} onClick={() => audio.play(text)}>Listen</button>
}

export function AudioButtons({ audio, text, onHeard }: { audio: Audio; text: string; onHeard?: () => void }) {
  if (!audio.canPlay(text)) return <p className="muted">Audio is unavailable. Ask a friend to read this prompt, or enable a Japanese system voice.</p>
  return <>
    <div className="actions">
      <button type="button" onClick={() => audio.play(text, 'slow', onHeard)}>Play slow</button>
      <button type="button" onClick={() => audio.play(text, 'natural', onHeard)}>Play natural speed</button>
      {audio.active && <button type="button" onClick={audio.stop}>Stop audio</button>}
    </div>
    {audio.error && <p role="status">{audio.error}</p>}
  </>
}
