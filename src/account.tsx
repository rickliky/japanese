import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { profileFieldLimit } from './profile.ts'
import { errorMessage } from './storage.ts'
import { emptyWorkspace, fetchWorkspace, saveWorkspace, supabase, type ChangeWorkspace, type Workspace } from './sync.ts'

const recoveryKey = 'nihongo-password-recovery'
const mathsSignIn = 'nihongo-maths-sign-in'
const resetLinkError = 'This email link didn’t open. Request a fresh password link and use it in the same browser.'

function savedAuthValue(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function saveAuthValue(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch { /* Storage may be unavailable in this browser. */ }
}

export function consumeMathsSignIn() {
  const [expires, destination] = (savedAuthValue(mathsSignIn) ?? '').split(':')
  saveAuthValue(mathsSignIn, null)
  const expiry = Number(expires)
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return null
  return destination && /^#maths(?:\/[a-z0-9-]+)?$/.test(destination) ? destination : '#maths'
}

export function useAccountSync() {
  const [identity, setIdentity] = useState<{ id: string; email: string | null; festivalName: string | null; conversationOnly: boolean } | null>(null)
  const [recovering, setRecovering] = useState(false)
  const [callbackError, setCallbackError] = useState('')
  const userId = recovering ? null : identity?.id ?? null
  const [checking, setChecking] = useState(!!supabase)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(0)
  const active = useRef<string | null>(null)
  const recoveryUser = useRef<string | null>(null)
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
    const client = supabase
    const url = new URL(window.location.href)
    const code = url.searchParams.get('code')
    let exchanging = !!code
    let mounted = true

    function applySession(session: Session | null) {
      const user = session?.user
      const id = user?.id ?? null
      const inRecovery = !!id && (recoveryUser.current === id || savedAuthValue(recoveryKey) === id)
      recoveryUser.current = inRecovery ? id : null
      setRecovering(inRecovery)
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
      const usableId = inRecovery ? null : id
      if (active.current === usableId) return
      active.current = usableId
      revision.current = -1
      setWorkspace(null)
      setStatus('')
      setPending(0)
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' && exchanging) return
      if (event === 'PASSWORD_RECOVERY' && session) {
        recoveryUser.current = session.user.id
        saveAuthValue(recoveryKey, session.user.id)
      } else if (event === 'SIGNED_OUT') {
        recoveryUser.current = null
        saveAuthValue(recoveryKey, null)
      }
      applySession(session)
      if (!exchanging) setChecking(false)
    })

    async function finishCallback(authCode: string) {
      try {
        const { error } = await client.auth.exchangeCodeForSession(authCode)
        if (error) throw error
      } catch {
        const { data } = await client.auth.getSession().catch(() => ({ data: { session: null } }))
        if (mounted) {
          applySession(data.session)
          setCallbackError(resetLinkError)
        }
      } finally {
        exchanging = false
        if (mounted) {
          const current = new URL(window.location.href)
          if (current.searchParams.get('code') === code) {
            current.searchParams.delete('code')
            history.replaceState(history.state, '', current)
          }
          setChecking(false)
        }
      }
    }
    if (code) void finishCallback(code)
    else if (url.searchParams.has('error_code') || new URLSearchParams(url.hash.slice(1)).has('error_code')) setCallbackError(resetLinkError)

    const update = () => { void refresh() }
    const recoveryFinishedInAnotherTab = (event: StorageEvent) => {
      if (event.key !== recoveryKey || event.newValue !== null || !recoveryUser.current || event.oldValue !== recoveryUser.current) return
      void client.auth.getSession().then(({ data, error }) => {
        if (!mounted || error || recoveryUser.current !== event.oldValue) return
        recoveryUser.current = null
        applySession(data.session)
      }).catch(() => {})
    }
    window.addEventListener('focus', update)
    window.addEventListener('online', update)
    window.addEventListener('storage', recoveryFinishedInAnotherTab)
    return () => {
      mounted = false
      subscription.unsubscribe()
      window.removeEventListener('focus', update)
      window.removeEventListener('online', update)
      window.removeEventListener('storage', recoveryFinishedInAnotherTab)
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

  function completeRecovery() {
    const id = recoveryUser.current
    if (!id) return
    recoveryUser.current = null
    saveAuthValue(recoveryKey, null)
    active.current = id
    setRecovering(false)
    setCallbackError('')
  }

  return { userId, email: identity?.email ?? null, festivalName: identity?.festivalName ?? null,
    conversationOnly: identity?.conversationOnly ?? false, checking, recovering, completeRecovery, callbackError,
    workspace, status, pending, change, refresh, readCurrent }
}

type Account = ReturnType<typeof useAccountSync>
const minimumPasswordLength = 12

function copiedRecoveryLink(value: string, redirectTo: string) {
  const message = 'Copy the link from the newest password email and paste it here without opening it first.'
  let link: URL
  try {
    link = new URL(value.trim())
  } catch {
    throw new Error(message)
  }
  if (link.origin !== new URL(import.meta.env.NIHONGO_PUBLIC_SUPABASE_URL).origin || link.pathname !== '/auth/v1/verify' ||
    link.username || link.password || link.hash || link.searchParams.get('type') !== 'recovery' ||
    !link.searchParams.get('token') || link.searchParams.get('redirect_to') !== redirectTo) throw new Error(message)
  return link.href
}

export function AccountPanel({ account, practiceSignIn }: { account: Account; practiceSignIn?: 'Festival' | 'Conversation Practice' | 'Maths' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'sign-in' | 'reset' | 'sent' | 'paste' | 'change'>('sign-in')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  if (!supabase) return null
  const client = supabase
  const redirectTo = `${window.location.origin}${window.location.pathname}`

  function open(next: typeof mode) {
    setMode(next)
    setPassword('')
    setLink('')
    setMessage('')
    setNotice('')
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (mode === 'paste') {
        window.location.assign(copiedRecoveryLink(link, redirectTo))
        setLink('')
      } else if (mode === 'reset') {
        saveAuthValue(mathsSignIn, practiceSignIn === 'Maths' ? `${Date.now() + 60 * 60_000}:${window.location.hash}` : null)
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo })
        if (error && error.code !== 'user_not_found') throw error
        setMode('sent')
      } else if (mode === 'sign-in') {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
        setPassword('')
        if (error?.code === 'invalid_credentials') {
          throw new Error('Email or password not recognized. If you haven’t set a password yet, choose “Set or reset password”.')
        }
        if (error) throw error
        open('sign-in')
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
    else {
      saveAuthValue(mathsSignIn, null)
      open('sign-in')
    }
  }

  if (account.checking) return <p role="status">Checking your study sign-in…</p>
  if (account.recovering) return <section className="account-bar" aria-label="Set your password">
    <PasswordForm title="Set your password" email={account.email} onCancel={() => void signOut()} onSaved={() => {
      open('sign-in')
      account.completeRecovery()
      setNotice('Password saved. Use it the next time you sign in.')
    }} />
    {message && <p role="alert" className="error">{message}</p>}
  </section>

  const requestingReset = mode === 'reset' || mode === 'sent' || mode === 'paste'
  const resetForm = requestingReset && <form className="stack account-reset-form" onSubmit={signIn}>
    {mode === 'reset' ? <>
      <p>Use your existing study email. A one-time link lets you set a new password.</p>
      <label>Email address<input type="email" autoComplete="email" value={email} required onChange={event => setEmail(event.target.value)} /></label>
    </> : <p role="status">If that email has a study account, check for the newest password link. Open it in the browser that requested it.</p>}
    {mode === 'paste' && <label>Password link from your email
      <input type="password" inputMode="url" autoComplete="off" value={link} required onChange={event => setLink(event.target.value)} />
    </label>}
    <div className="actions">
      {mode === 'reset' && <button className="primary" type="submit" disabled={busy}>Send password link</button>}
      {mode === 'paste' && <button className="primary" type="submit" disabled={busy}>Open password link</button>}
      {mode === 'sent' && <button type="button" onClick={() => open('paste')}>Paste password link instead</button>}
      <button type="button" disabled={busy} onClick={() => open('sign-in')}>{account.userId ? 'Back to account' : 'Back to sign-in'}</button>
    </div>
  </form>
  if (account.userId) return <section className="account-bar" aria-label="Study account">
    <div className="account-identity">
      {account.email && <p>Signed in as <strong dir="auto">{account.email}</strong></p>}
      <strong role="status">{account.pending ? 'Syncing…' : account.status ? 'Sync needs attention' : account.workspace ? 'Synced' : 'Loading your study account…'}</strong>
      {account.status && <p className="error">{account.status}</p>}
      {notice && <p role="status">{notice}</p>}
      {message && <p role="alert" className="error">{message}</p>}
    </div>
    <div className="actions">
      {account.festivalName === null && !account.conversationOnly && <a className="button" href="#profile">Study profile</a>}
      {mode === 'sign-in' && <button type="button" onClick={() => open('change')}>Set or change password</button>}
      {account.status && <button type="button" onClick={() => void account.refresh()}>Check connection</button>}
      <button type="button" disabled={account.pending > 0} onClick={signOut}>Sign out</button>
    </div>
    {mode === 'change' && <PasswordForm title="Set or change password" email={account.email} onCancel={() => open('sign-in')}
      onSaved={() => { open('sign-in'); setNotice('Password saved. Use it the next time you sign in.') }}
      onReset={() => { setEmail(account.email ?? ''); open('reset') }} />}
    {resetForm}
  </section>

  return <details className="account-bar" open={!!account.callbackError || !!practiceSignIn || undefined}>
    <summary>Sign in to sync your progress</summary>
    {requestingReset ? resetForm : <form className="stack" onSubmit={signIn}>
      <p>{practiceSignIn
        ? `Sign in to ${practiceSignIn} with your study email and password.`
        : 'Use the same study email and password on each device.'}</p>
      <label>Email address<input type="email" name="email" autoComplete="username" value={email} required onChange={event => setEmail(event.target.value)} /></label>
      <label>Password<input type="password" name="password" autoComplete="current-password" value={password} required onChange={event => setPassword(event.target.value)} /></label>
      <div className="actions">
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" disabled={busy} onClick={() => open('reset')}>Set or reset password</button>
      </div>
    </form>}
    {(message || (!requestingReset && account.callbackError)) && <p role="alert" className="error">{message || account.callbackError}</p>}
  </details>
}

function PasswordForm({ title, email, onCancel, onSaved, onReset }: {
  title: string; email: string | null; onCancel: () => void; onSaved: () => void; onReset?: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase || busy || password.length < minimumPasswordLength) return
    if (password !== confirmation) {
      setMessage('The passwords don’t match.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error?.code === 'reauthentication_needed' && onReset) throw new Error('Use a password email to confirm it’s you before changing your password.')
      if (error) throw error
      setPassword('')
      setConfirmation('')
      onSaved()
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return <form className="stack password-form" onSubmit={save} aria-label={title}>
    <h2>{title}</h2>
    {email && <p>{email}</p>}
    {email && <input type="hidden" name="email" autoComplete="username" value={email} />}
    <label>New password<input type="password" name="new-password" autoComplete="new-password" value={password}
      minLength={minimumPasswordLength} required onChange={event => setPassword(event.target.value)} /></label>
    <label>Confirm new password<input type="password" name="confirm-password" autoComplete="new-password" value={confirmation}
      minLength={minimumPasswordLength} required onChange={event => setConfirmation(event.target.value)} /></label>
    <p>Use at least {minimumPasswordLength} characters.</p>
    <div className="actions">
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      {onReset && <button type="button" disabled={busy} onClick={onReset}>Use a password email instead</button>}
    </div>
    {message && <p role="alert" className="error">{message}</p>}
  </form>
}
