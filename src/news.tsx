import { useEffect, useRef, useState } from 'react'
import firstEdition from '../content/news-first-edition.json'
import { mergeNewsReads, readNewsEdition, validateNewsReads, type NewsEdition, type NewsReads, type NewsStory } from './news-data.ts'
import { formatStudyDate, validDate } from './progress.ts'
import { supabase } from './sync.ts'

const preview = readNewsEdition(firstEdition)
const emptyReads: NewsReads = {}
const newsPath = (date: string, story?: string) => `#news/${date}${story ? `/${story}` : ''}`

function useEdition(today: string, routeDate?: string) {
  const previewDate = preview.date <= today ? preview.date : undefined
  const [archive, setArchive] = useState<{ today: string; dates: string[] }>()
  const [remote, setRemote] = useState<{ date: string; edition: NewsEdition | null }>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const latest = archive?.today === today ? archive.dates : []
  const dates = [...new Set([...latest, ...(previewDate ? [previewDate] : [])])].sort().reverse()
  const requested = routeDate && validDate(routeDate) && routeDate <= today ? routeDate : undefined
  const date = requested ?? dates[0]
  const edition = date === previewDate && previewDate ? preview : date && remote?.date === date ? remote.edition : undefined

  useEffect(() => {
    if (!supabase) return
    const refresh = () => { if (document.visibilityState === 'visible') retry(value => value + 1) }
    const clock = window.setInterval(refresh, 15 * 60_000)
    window.addEventListener('online', refresh)
    return () => {
      window.clearInterval(clock)
      window.removeEventListener('online', refresh)
    }
  }, [])

  useEffect(() => {
    if (!supabase) return
    const request = new AbortController()
    setError('')
    void supabase.from('news_editions').select('edition_date')
      .lte('edition_date', today).order('edition_date', { ascending: false }).limit(30).abortSignal(request.signal)
      .then(({ data, error }) => {
        if (request.signal.aborted) return
        if (error) setError('The latest editions could not be loaded.')
        else setArchive({ today, dates: data.map(row => row.edition_date).filter(validDate) })
      })
    return () => request.abort()
  }, [today, attempt])

  useEffect(() => {
    if (!supabase || !date || date === previewDate) return
    const request = new AbortController()
    void supabase.from('news_editions').select('edition').eq('edition_date', date).abortSignal(request.signal).maybeSingle()
      .then(({ data, error }) => {
        if (request.signal.aborted) return
        try {
          if (error) throw error
          const edition = data ? readNewsEdition(data.edition, today) : null
          if (edition && edition.date !== date) throw new Error('Edition date does not match.')
          setRemote({ date, edition })
        } catch {
          setRemote({ date, edition: null })
          setError('This edition could not be loaded.')
        }
      })
    return () => request.abort()
  }, [date, today, previewDate, attempt])

  const unavailable = Boolean(routeDate && !requested) || edition === null || Boolean(date && !supabase && !edition)
  return { edition, dates, unavailable, error, retry: () => {
    setRemote(undefined)
    retry(value => value + 1)
  } }
}

const readQueuePrefix = (userId: string) => `nihongo-news-pending:${userId}:`

function savedQueue(userId: string): NewsReads {
  const prefix = readQueuePrefix(userId)
  const entries: NewsReads = {}
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      const story = key.slice(prefix.length)
      const entry = { [story]: localStorage.getItem(key) }
      try {
        validateNewsReads(entry)
        entries[story] = entry[story]
      } catch { /* Ignore unrecognised entries. */ }
    }
  } catch { /* A browser that blocks storage can still sync the open page. */ }
  return entries
}

function useReadQueue(userId: string | null, reads: NewsReads, save: (entries: NewsReads) => Promise<unknown>) {
  const [waiting, setWaiting] = useState(() => userId ? savedQueue(userId) : emptyReads)
  const [error, setError] = useState(false)
  const queue = useRef(waiting)
  const syncing = useRef(false)
  const saveLatest = useRef(save)

  useEffect(() => { saveLatest.current = save }, [save])

  async function flush() {
    if (!userId || syncing.current || !Object.keys(queue.current).length) return
    syncing.current = true
    try {
      while (Object.keys(queue.current).length) {
        const entries = queue.current
        await saveLatest.current(entries)
        const remaining = { ...savedQueue(userId), ...queue.current }
        for (const key of Object.keys(entries)) {
          delete remaining[key]
          try { localStorage.removeItem(readQueuePrefix(userId) + key) } catch { /* Retrying a saved read is safe. */ }
        }
        queue.current = remaining
        setWaiting(remaining)
      }
      setError(false)
    } catch { setError(true) }
    finally { syncing.current = false }
  }

  useEffect(() => {
    const online = () => void flush()
    online()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [userId])

  function record(key: string) {
    if (!userId || Object.hasOwn(reads, key) || Object.hasOwn(queue.current, key)) return
    const timestamp = new Date().toISOString()
    try { localStorage.setItem(readQueuePrefix(userId) + key, timestamp) } catch { /* Keep the pending entry in this tab. */ }
    queue.current = { ...queue.current, [key]: timestamp }
    setWaiting(queue.current)
    void flush()
  }

  return { record, error, retry: () => void flush(), waiting }
}

export function News({ today, date, storyId, userId, reads = emptyReads, save }: {
  today: string; date?: string; storyId?: string; userId: string | null; reads?: NewsReads; save: (entries: NewsReads) => Promise<unknown>
}) {
  const { edition, dates, unavailable, error, retry } = useEdition(today, date)
  const queue = useReadQueue(userId, reads, save)
  const readingHistory = mergeNewsReads(reads, queue.waiting)
  const story = unavailable ? undefined : edition?.stories.find(item => item.id === storyId)
  const readCount = edition?.stories.filter(item => Object.hasOwn(readingHistory, `${edition.date}/${item.id}`)).length ?? 0

  return <div className="news-layout">
    {error && <p role="status">{error} <button type="button" className="course-link" onClick={retry}>Retry</button></p>}
    {queue.error && <p role="status">Some reading is waiting to sync. <button type="button" className="course-link" onClick={queue.retry}>Retry sync</button></p>}
    {story && edition ? <NewsReader key={`${edition.date}/${story.id}`} story={story} edition={edition} userId={userId}
      read={Object.hasOwn(reads, `${edition.date}/${story.id}`)} waiting={Object.hasOwn(queue.waiting, `${edition.date}/${story.id}`)}
      onRead={() => queue.record(`${edition.date}/${story.id}`)} /> : <>
      <section className="lesson-cover course-cover news-cover">
        <div>
          <p className="eyebrow">Daily edition</p>
          <h1>World News</h1>
          <p className="cover-summary">Ten stories to help you understand what changed around the world and why it matters.</p>
        </div>
      </section>
      {unavailable || (storyId && edition) ? <section className="panel">
        <h2>{unavailable ? 'Edition unavailable' : 'Story unavailable'}</h2>
        <a href="#news">Open the latest available edition</a>
      </section> : edition ? <section aria-labelledby="news-edition-title">
        <div className="news-edition-heading">
          <div>
            <h2 id="news-edition-title">{formatStudyDate(edition.date)}</h2>
            {edition.date !== today && !date && <p>No edition dated today yet. Showing the latest available.</p>}
            <p>{userId ? `${readCount} of ${edition.stories.length} read` : 'Sign in to save what you read across devices.'}</p>
          </div>
          {dates.length > 1 && <label>Recent editions
            <select value={edition.date} onChange={event => { window.location.hash = newsPath(event.target.value) }}>
              {[...new Set([edition.date, ...dates])].sort().reverse().map(day => <option key={day} value={day}>{formatStudyDate(day)}</option>)}
            </select>
          </label>}
        </div>
        <ol className="news-grid">
          {edition.stories.map((item, index) => {
            const key = `${edition.date}/${item.id}`
            return <li className="panel news-card" key={item.id}>
              <p className="eyebrow">{index + 1} · {item.category}</p>
              <h3><a href={newsPath(edition.date, item.id)}>{item.title}</a></h3>
              <p>{item.brief}</p>
              {Object.hasOwn(reads, key) ? <span className="news-read-label">Read</span>
                : Object.hasOwn(queue.waiting, key) ? <span className="muted">Waiting to sync</span> : null}
            </li>
          })}
        </ol>
      </section> : <p role="status">{supabase && !error ? 'Loading the latest edition…' : 'No edition is available yet.'}</p>}
    </>}
  </div>
}

function NewsReader({ story, edition, userId, read, waiting, onRead }: {
  story: NewsStory; edition: NewsEdition; userId: string | null; read: boolean; waiting: boolean; onRead: () => void
}) {
  const body = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLSpanElement>(null)
  const [eligible, setEligible] = useState(false)
  const [brokenImage, setBrokenImage] = useState(false)
  const words = story.paragraphs.join(' ').split(/\s+/).length
  const minimumMs = Math.max(12_000, Math.min(60_000, Math.ceil(words / 500 * 60_000)))
  const track = Boolean(userId && !read && !waiting)

  useEffect(() => {
    if (!track || eligible || !body.current || !end.current || !('IntersectionObserver' in window)) return
    let inView = false
    let reachedEnd = false
    let elapsed = 0
    let lastCheck = performance.now()
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === body.current) inView = entry.isIntersecting
        else if (entry.isIntersecting && document.visibilityState === 'visible') reachedEnd = true
      }
    })
    observer.observe(body.current)
    observer.observe(end.current)
    const resetClock = () => { lastCheck = performance.now() }
    const ticker = window.setInterval(() => {
      const now = performance.now()
      if (inView && document.visibilityState === 'visible') elapsed += Math.min(now - lastCheck, 1000)
      lastCheck = now
      if (elapsed >= minimumMs && reachedEnd) setEligible(true)
    }, 500)
    document.addEventListener('visibilitychange', resetClock)
    return () => {
      observer.disconnect()
      window.clearInterval(ticker)
      document.removeEventListener('visibilitychange', resetClock)
    }
  }, [track, eligible, minimumMs])

  useEffect(() => { if (track && eligible) onRead() }, [track, eligible, onRead])

  const index = edition.stories.indexOf(story)
  const next = edition.stories[index + 1]
  return <>
    <a className="button course-link" href={newsPath(edition.date)}>Back to this edition</a>
    <article className="panel news-reader">
      <p className="eyebrow">{story.category} · {formatStudyDate(edition.date)}</p>
      <h1>{story.title}</h1>
      <p className="news-lede">{story.brief}</p>
      {story.image && <figure>
        {!brokenImage && <img src={story.image.url} alt={story.image.alt} loading="lazy" referrerPolicy="no-referrer"
          onError={() => setBrokenImage(true)} />}
        <figcaption>{story.image.caption} <a href={story.image.source} target="_blank" rel="noreferrer">
          {story.image.credit} · {story.image.license}</a></figcaption>
      </figure>}
      <div ref={body}>
        <h2>What happened?</h2>
        {story.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        <h2>Why it matters</h2>
        <p>{story.why}</p>
        <details className="course-support"><summary>Key words</summary>
          <dl>{story.words.map(({ term, meaning }) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>
        </details>
        <p className="inset"><strong>Think about it:</strong> {story.question}</p>
        <span ref={end} className="news-reading-end" aria-hidden="true" />
      </div>
      <p role="status">{read ? 'Read · saved to your account' : waiting ? 'Read · waiting to sync'
        : userId ? 'Reading is saved automatically after you spend time on the main article and reach its end.' : 'Sign in to track this article.'}</p>
      <details className="course-support">
        <summary>Go deeper</summary>
        <p>{story.deeper.context}</p>
        <p><strong>Discuss:</strong> {story.deeper.question}</p>
      </details>
      <h2>Sources</h2>
      <ul>{story.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a></li>)}</ul>
      {next && <a className="button primary" href={newsPath(edition.date, next.id)}>Next story: {next.title}</a>}
    </article>
  </>
}
