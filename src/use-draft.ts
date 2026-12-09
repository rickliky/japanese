import { useEffect, useRef, useState } from 'react'
import { localDraftKey, readLocalDraft, type StudyDraft } from './draft.ts'
import type { Session } from './progress.ts'
import { errorMessage } from './storage.ts'
import { studyConflict, type SyncedDraft } from './sync.ts'

export type DraftConnection = {
  current: SyncedDraft | undefined
  reload: () => Promise<SyncedDraft | undefined>
  write: (draft: SyncedDraft, previous: string | null) => Promise<void>
  finish: (session: Session, previous: string | null) => Promise<void>
}

type DraftUpdate = (draft: StudyDraft) => StudyDraft

export function useStudyDraft(key: string, make: () => StudyDraft, cloud?: DraftConnection) {
  const [initial] = useState(() => {
    if (cloud) return { raw: null, draft: cloud.current?.draft ?? make(), status: '' }
    try {
      const raw = localStorage.getItem(localDraftKey(key))
      return { raw, draft: readLocalDraft(key) ?? make(), status: raw ? 'Draft restored on this browser.' : '' }
    } catch {
      return { raw: null, draft: make(), status: 'The local draft could not be read.' }
    }
  })
  const [draft, setDraft] = useState(initial.draft)
  const [status, setStatus] = useState(initial.status)
  const [needsSync, setNeedsSync] = useState(false)
  const latest = useRef(initial.draft)
  const acknowledged = useRef(initial.draft)
  const previous = useRef(cloud?.current?.stamp ?? null)
  const local = useRef(initial.raw)
  const pending = useRef<Promise<void> | null>(null)
  const unconfirmed = useRef<SyncedDraft | null>(null)

  function adoptOnline(entry: SyncedDraft | undefined) {
    previous.current = entry?.stamp ?? null
    unconfirmed.current = null
    const online = entry?.draft ?? make()
    latest.current = online
    acknowledged.current = online
    setDraft(online)
    setStatus('')
    setNeedsSync(false)
  }

  useEffect(() => {
    if (!cloud || pending.current || latest.current !== acknowledged.current) return
    if ((cloud.current?.stamp ?? null) !== previous.current) adoptOnline(cloud.current)
  }, [cloud?.current])

  useEffect(() => {
    if (!cloud) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (latest.current !== acknowledged.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    const reconnect = () => {
      if (latest.current !== acknowledged.current) void flush().catch(() => {})
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('online', reconnect)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('online', reconnect)
    }
  }, [Boolean(cloud)])

  function flush() {
    if (!cloud) return Promise.resolve()
    if (pending.current) return pending.current
    const run = async () => {
      while (latest.current !== acknowledged.current) {
        const request = unconfirmed.current ?? { draft: latest.current, stamp: crypto.randomUUID(), updatedAt: new Date().toISOString() }
        unconfirmed.current = request
        await cloud.write(request, previous.current)
        previous.current = request.stamp
        acknowledged.current = request.draft
        unconfirmed.current = null
      }
      setStatus('Draft synced. You can continue on another device.')
      setNeedsSync(false)
    }
    pending.current = run().catch(error => {
      setStatus(errorMessage(error) === studyConflict ? studyConflict : 'Draft not synced yet. Keep this tab open and retry when the connection returns.')
      setNeedsSync(true)
      throw error
    }).finally(() => { pending.current = null })
    return pending.current
  }

  function edit(update: DraftUpdate) {
    const next = update(latest.current)
    if (next === latest.current) return
    latest.current = next
    setDraft(next)
    if (cloud) {
      setStatus('Syncing draft…')
      void flush().catch(() => {})
      return
    }
    try {
      const storageKey = localDraftKey(key)
      if (localStorage.getItem(storageKey) !== local.current) {
        setStatus('Another tab changed this draft. Your edits are still here.')
        return
      }
      const raw = JSON.stringify(next)
      localStorage.setItem(storageKey, raw)
      local.current = raw
      setStatus('Draft autosaved in this browser.')
    } catch {
      setStatus('Draft storage is unavailable. Keep this tab open until you save the session.')
    }
  }

  async function finish(saveLocal: (session: Session) => Promise<void>) {
    if (cloud) {
      await flush()
      await cloud.finish(latest.current.session, previous.current)
      return
    }
    const storageKey = localDraftKey(key)
    let conflict = false
    try { conflict = localStorage.getItem(storageKey) !== local.current } catch { /* IndexedDB may still work. */ }
    if (conflict) throw new Error('Another tab edited this draft. Reload to restore the current browser draft.')
    await saveLocal(latest.current.session)
    try { if (localStorage.getItem(storageKey) === local.current) localStorage.removeItem(storageKey) } catch { /* Session was saved. */ }
  }

  async function reload() {
    if (cloud && !pending.current) adoptOnline(await cloud.reload())
  }

  return { draft, edit, finish, status, needsSync, flush, reload, hasDraft: draft !== initial.draft || initial.raw !== null || !!cloud?.current }
}
