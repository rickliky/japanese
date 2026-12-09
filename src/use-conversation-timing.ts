import { useEffect, useRef, useState } from 'react'
import type { Activity } from '../content/curriculum.ts'
import { recordConversationTime, type ConversationStudy, type ConversationTime } from './conversation-progress.ts'
import { maxStudyMs, sumStudyTime } from './draft.ts'
import { validDate } from './progress.ts'
import { useStudyTimer } from './use-study-timer.ts'

function restoreTiming(prefix: string) {
  const entries: ConversationTime[] = []
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      let entry: ConversationTime | null
      try { entry = JSON.parse(localStorage.getItem(key) ?? 'null') }
      catch { continue }
      if (entry && key === prefix + entry.id && /^[a-f0-9-]{36}$/.test(entry.id) && validDate(entry.date) &&
        Number.isSafeInteger(entry.ms) && entry.ms > 0 && entry.ms <= maxStudyMs) entries.push(entry)
    }
  } catch { /* A browser that blocks storage can still sync live. */ }
  return entries
}

export function useConversationTiming(id: string, today: string, study: ConversationStudy,
  save: (update: (study: ConversationStudy) => ConversationStudy) => Promise<unknown>, activity: Activity | null) {
  const prefix = `nihongo-conversation-time:${id}:`
  const [pending, setPending] = useState(() => restoreTiming(prefix))
  const [error, setError] = useState('')
  const queue = useRef(pending)
  const syncing = useRef(false)

  async function flush() {
    if (syncing.current || !queue.current.length) return
    syncing.current = true
    try {
      while (queue.current.length) {
        const entries = queue.current
        await save(current => recordConversationTime(current, entries))
        const ids = new Set(entries.map(entry => entry.id))
        queue.current = queue.current.filter(entry => !ids.has(entry.id))
        setPending(queue.current)
        try {
          for (const entry of entries) localStorage.removeItem(prefix + entry.id)
        } catch { /* Restoring an already synced entry is safe. */ }
      }
      setError('')
    } catch {
      setError('Some time is still waiting to sync. You can retry when you’re online.')
    } finally { syncing.current = false }
  }

  useEffect(() => {
    const retry = () => void flush()
    retry()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [id])

  const timer = useStudyTimer(id, today, true, (time, _, date) => {
    const entry = { id: crypto.randomUUID(), date, ms: sumStudyTime(time) }
    try { localStorage.setItem(prefix + entry.id, JSON.stringify(entry)) }
    catch { /* Keep unsynced time in this tab if browser storage is unavailable. */ }
    queue.current = [...queue.current, entry]
    setPending(queue.current)
    void flush()
  }, activity)
  const synced = new Set(study.time.map(entry => entry.id))
  const waiting = pending.filter(entry => !synced.has(entry.id))
  const tracked = study.time.reduce((total, entry) => total + (entry.date === today ? entry.ms : 0), timer.pendingMs)
    + waiting.reduce((total, entry) => total + (entry.date === today ? entry.ms : 0), 0)
  return { ...timer, tracked, waiting: waiting.length > 0, error, retry: () => void flush() }
}
