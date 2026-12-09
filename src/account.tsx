import { useEffect, useRef, useState, type FormEvent } from 'react'
import { profileFieldLimit } from './profile.ts'
import { errorMessage } from './storage.ts'
import { emptyWorkspace, fetchWorkspace, saveWorkspace, supabase, type ChangeWorkspace, type Workspace } from './sync.ts'

export function useAccountSync() {
  const [identity, setIdentity] = useState<{ id: string; email: string | null; festivalName: string | null; conversationOnly: boolean } | null>(null)
  const userId = identity?.id ?? null
  const [checking, setChecking] = useState(!!supabase)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(0)
  const active = useRef<string | null>(null)
  const revision = useRef(-1)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function apply(user: string, row: Awaited<ReturnType<typeof fetchWorkspace>>) {
    if (active.current !== user || row.revision < revision.current) return
    revision.current = row.revision
    setWorkspace(row.workspace)
  }

  async function refresh(user = active.current) {
    if (!user) return
    try {
      apply(user, await fetchWorkspace(user))
      if (active.current === user) setStatus('')
    } catch (error) {
      if (active.current === user) setStatus(errorMessage(error))
    }
  }

  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setChecking(false)
      const user = session?.user
      const id = user?.id ?? null
      const email = user?.email ?? null
      // Access is set by an Auth administrator, never by editable user metadata.
      const name = user?.app_metadata?.festival_name
      const festivalName = user?.app_metadata?.study_access === 'festival'
        ? (typeof name === 'string' && !/[\r\n]/.test(name) ? name.trim().slice(0, profileFieldLimit) : '') || 'Festival player'
        : null
      const conversationOnly = user?.app_metadata?.study_access === 'conversation'
      setIdentity(current => {
        if (!id) return null
        if (current?.id === id && current.email === email && current.festivalName === festivalName && current.conversationOnly === conversationOnly) return current
        return { id, email, festivalName, conversationOnly }
      })
      if (active.current === id) return
      active.current = id
      revision.current = -1
      setWorkspace(null)
      setStatus('')
      setPending(0)
    })
    const update = () => { void refresh() }
    window.addEventListener('focus', update)
    window.addEventListener('online', update)
    return () => {
      subscription.unsubscribe()
      window.removeEventListener('focus', update)
      window.removeEventListener('online', update)
    }
  }, [])

  useEffect(() => {
    if (userId) void refresh(userId)
  }, [userId])

  function change(update: ChangeWorkspace) {
    const user = userId
    if (!user || active.current !== user) return Promise.reject(new Error('Sign in to sync your study records.'))
    setPending(count => count + 1)
    const operation = queue.current.then(async () => {
      if (active.current !== user) throw new Error('This account is no longer signed in.')
      const row = await saveWorkspace(user, update)
      apply(user, row)
      if (active.current === user) setStatus('')
      return row.workspace
    }).catch(error => {
      if (active.current === user) setStatus(errorMessage(error))
      throw error
    }).finally(() => {
      if (active.current === user) setPending(count => Math.max(0, count - 1))
    })
    queue.current = operation.catch(() => {})
    return operation
  }

  async function readCurrent() {
    const user = userId
    if (!user) return emptyWorkspace
    if (active.current !== user) throw new Error('This account is no longer signed in.')
    await queue.current
    const row = await fetchWorkspace(user)
    if (active.current !== user) throw new Error('This account is no longer signed in.')
    apply(user, row)
    return row.workspace
  }

  return { userId, email: identity?.email ?? null, festivalName: identity?.festivalName ?? null,
    conversationOnly: identity?.conversationOnly ?? false, checking, workspace, status, pending, change, refresh, readCurrent }
}

type Account = ReturnType<typeof useAccountSync>
const emailCodeEnabled = import.meta.env.NIHONGO_PUBLIC_EMAIL_CODE_ENABLED === 'true'
const mathsSignIn = 'nihongo-maths-sign-in'

export function consumeMathsSignIn() {
  try {
    const expires = Number(localStorage.getItem(mathsSignIn))
    localStorage.removeItem(mathsSignIn)
    return expires > Date.now()
  } catch { return false }
}

function copiedSignInLink(value: string, redirectTo: string) {
  const message = 'Copy the link directly from the newest sign-in email and paste it here without opening it first.'
  let link: URL
  try {
    link = new URL(value.trim())
  } catch {
    throw new Error(message)
  }
  if (link.origin !== new URL(import.meta.env.NIHONGO_PUBLIC_SUPABASE_URL).origin || link.pathname !== '/auth/v1/verify' ||
    link.username || link.password || link.hash || link.searchParams.get('type') !== 'magiclink' ||
    !link.searchParams.get('token') || link.searchParams.get('redirect_to') !== redirectTo) throw new Error(message)
  return link.href
}

export function AccountPanel({ account, practiceSignIn }: { account: Account; practiceSignIn?: 'Festival' | 'Conversation Practice' | 'Maths' }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [method, setMethod] = useState<'link' | 'code' | null>(null)
  const [signInValue, setSignInValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [fromLink] = useState(() => {
    const url = new URL(window.location.href)
    return url.searchParams.has('code') || url.searchParams.has('error_code') || /(?:^|[#&])error_code=/.test(url.hash)
  })
  const [message, setMessage] = useState('')
  if (!supabase) return null
  const client = supabase
  const redirectTo = `${window.location.origin}${window.location.pathname}`

  function backToEmail() {
    consumeMathsSignIn()
    setSent(false)
    setMethod(null)
    setSignInValue('')
    setMessage('')
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (busy || (sent && !method)) return
    setBusy(true)
    setMessage('')
    try {
      if (sent && method === 'link') {
        window.location.assign(copiedSignInLink(signInValue, redirectTo))
        setSignInValue('')
      } else if (sent && method === 'code') {
        const { error } = await client.auth.verifyOtp({ email: email.trim(), token: signInValue, type: 'email' })
        if (error) throw error
        setSignInValue('')
      } else {
        consumeMathsSignIn()
        if (practiceSignIn === 'Maths') {
          try { localStorage.setItem(mathsSignIn, String(Date.now() + 60 * 60_000)) }
          catch { /* The learner can still open Maths after signing in. */ }
        }
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
        })
        if (error) throw error
        setSent(true)
      }
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) setMessage(error.message)
    else backToEmail()
  }

  if (account.checking) return <p role="status">Checking your study sign-in…</p>
  if (account.userId) return <section className="account-bar" aria-label="Study account">
    <div className="account-identity">
      {account.email && <p>Signed in as <strong dir="auto">{account.email}</strong></p>}
      <strong role="status">{account.pending ? 'Syncing…' : account.status ? 'Sync needs attention' : account.workspace ? 'Synced' : 'Loading your study account…'}</strong>
      {account.status && <p className="error">{account.status}</p>}
      {message && <p role="alert" className="error">{message}</p>}
    </div>
    <div className="actions">
      {account.festivalName === null && !account.conversationOnly && <a className="button" href="#profile">Study profile</a>}
      {account.status && <button type="button" onClick={() => void account.refresh()}>Check connection</button>}
      <button type="button" disabled={account.pending > 0} onClick={signOut}>Sign out</button>
    </div>
  </section>

  return <details className="account-bar" open={fromLink || !!practiceSignIn || undefined}>
    <summary>Sign in to sync your progress</summary>
    <form className="stack" onSubmit={signIn}>
      <p>{practiceSignIn
        ? `Enter your email to get a sign-in link. Use the same email on each device to continue your own ${practiceSignIn}.`
        : 'Use the same email on your phone and computers. Your study dates, saved results, and unfinished sessions will be in the same account.'}</p>
      {sent ? <p role="status">Check your email. Open the newest link in this same browser. If your mail app opens another browser, copy the link without opening it and paste it here.</p> : <label>Email address
        <input type="email" autoComplete="email" value={email} required onChange={event => setEmail(event.target.value)} />
      </label>}
      {sent && method === 'code' && <label>Email sign-in code
        <input type="text" inputMode="numeric" autoComplete="one-time-code" value={signInValue} pattern="[0-9]{6,10}" maxLength={10} required
          onChange={event => setSignInValue(event.target.value.replace(/\D/g, ''))} />
      </label>}
      {sent && method === 'link' && <label>Sign-in link from your email
        <input type="password" inputMode="url" autoComplete="off" value={signInValue} required onChange={event => setSignInValue(event.target.value)} />
      </label>}
      <div className="actions">
        {!sent ? <button className="primary" type="submit" disabled={busy}>Email me a sign-in link</button> : <>
          {method === 'code' && <button className="primary" type="submit" disabled={busy}>{busy ? 'Checking code…' : 'Sign in with code'}</button>}
          {method === 'link' && <button className="primary" type="submit" disabled={busy}>Open sign-in link</button>}
          {!method && <>
            <button type="button" onClick={() => setMethod('link')}>Paste email link instead</button>
            {emailCodeEnabled && <button type="button" onClick={() => setMethod('code')}>Enter email code instead</button>}
          </>}
          <button type="button" disabled={busy} onClick={backToEmail}>Back to email</button>
        </>}
      </div>
      {(message || (fromLink && !sent)) && <p role="alert" className="error">
        {message || 'This link didn’t complete sign-in. Request a fresh email and open or paste its link in this browser. A link can only be used once.'}
      </p>}
    </form>
  </details>
}
