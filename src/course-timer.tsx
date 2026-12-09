import type { ReactNode } from 'react'
import type { useStudyTimer } from './use-study-timer.ts'

const statusText = {
  waiting: 'Waiting for this tab',
  running: 'Tracking time on this step.',
  idle: 'Inactive · tap or scroll to resume',
  paused: 'Paused',
  away: 'Off-page practice',
  'different-date': 'Save this session to start tracking on a new JST date.',
}

export function CourseTimer({ timer, ms, label = 'Study timer', context, active = true, waiting, error, retry, children }: {
  timer: ReturnType<typeof useStudyTimer>; ms: number; label?: string; context: string; active?: boolean
  waiting?: boolean; error?: string; retry?: () => void; children?: ReactNode
}) {
  const seconds = Math.floor(ms / 1000)
  return <section className="course-timer" aria-label={label}>
    {children}
    <div className="course-time">
      <strong className="course-clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>
      <span className="course-time-label"> {context}</span>
      <small className="course-time-status">{active ? statusText[timer.status] : 'Starts during practice'}{waiting && !error ? ' · syncing' : ''}</small>
    </div>
    {active && (timer.status === 'away'
      ? <button type="button" onClick={timer.toggleAway}>Stop off-page timer</button>
      : <button type="button" onClick={timer.togglePause} disabled={timer.status === 'different-date'}>
        {timer.status === 'paused' ? 'Resume timer' : 'Pause timer'}
      </button>)}
    {error && <div className="course-time-error" role="status">{error} {retry && <button type="button" onClick={retry}>Retry</button>}</div>}
  </section>
}
