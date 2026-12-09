import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Activity } from '../content/curriculum.ts'
import { maxStudyMs, minuteMs, type StudyTime } from './draft.ts'
import { zeroMinutes } from './progress.ts'

const idleMs = 3 * minuteMs
const checkpointMs = 15_000
const awayLimitMs = 10 * minuteMs

type TimerStatus = 'waiting' | 'running' | 'idle' | 'paused' | 'away' | 'different-date'
type Snapshot = { status: TimerStatus; pendingMs: number }
const waiting: Snapshot = { status: 'waiting', pendingMs: 0 }

function activityInView() {
  const readingLine = Math.min(window.innerHeight / 3, 160)
  for (const section of document.querySelectorAll<HTMLElement>('[data-study-activity]')) {
    const { top, bottom } = section.getBoundingClientRect()
    if (top <= readingLine && bottom > readingLine) return section.dataset.studyActivity as Activity
  }
  return null
}

export function useStudyTimer(sessionId: string, date: string, enabled: boolean,
  creditTime: (time: StudyTime, id: string, date: string) => void, selectedActivity?: Activity | null) {
  const credit = useRef(creditTime)
  const selection = useRef(selectedActivity)
  useLayoutEffect(() => { credit.current = creditTime })
  const controls = useRef<{
    togglePause: () => void; toggleAway: () => void; hold: () => void; release: () => void; refreshActivity: () => void
  } | null>(null)
  const [snapshot, setSnapshot] = useState(waiting)
  useLayoutEffect(() => {
    selection.current = selectedActivity
    controls.current?.refreshActivity()
  }, [selectedActivity])

  useEffect(() => {
    if (!enabled) return
    const dayStart = Date.parse(`${date}T00:00:00+09:00`)
    const dayEnd = dayStart + maxStudyMs
    let lastTick = Date.now()
    let lastInput = lastTick
    let focused = document.hasFocus()
    let active: Activity | null = null
    let paused = false
    let held = false
    let awayUntil = 0
    let pending = { ...zeroMinutes }
    let pendingMs = 0

    function flush() {
      if (!pendingMs) return
      const time = pending
      pending = { ...zeroMinutes }
      pendingMs = 0
      credit.current(time, sessionId, date)
    }

    function sample(interaction = false, checkpoint = false, announce = true) {
      const now = Date.now()
      if (active) {
        const countedUntil = Math.min(now, dayEnd, awayUntil || lastInput + idleMs)
        const elapsed = Math.max(0, countedUntil - lastTick)
        pending[active] += elapsed
        pendingMs += elapsed
      }
      lastTick = now
      if (interaction) lastInput = now
      if (now >= awayUntil) awayUntil = 0

      const inDate = now >= dayStart && now < dayEnd
      const visible = focused && !document.hidden
      const idle = now - lastInput >= idleMs
      const next = !inDate || paused || held ? null : awayUntil ? 'speaking' : visible && !idle
        ? selection.current === undefined ? activityInView() : selection.current : null
      if (checkpoint || next !== active || pendingMs >= checkpointMs) flush()
      active = next

      if (announce) {
        let status: TimerStatus = 'waiting'
        if (!inDate) status = 'different-date'
        else if (paused) status = 'paused'
        else if (awayUntil && !held) status = 'away'
        else if (active) status = 'running'
        else if (visible && idle && !held) status = 'idle'
        const snapshot = { status, pendingMs }
        setSnapshot(previous => previous.status === snapshot.status && previous.pendingMs === snapshot.pendingMs ? previous : snapshot)
      }
    }

    controls.current = {
      togglePause() {
        sample()
        paused = !paused
        awayUntil = 0
        sample(true, true)
      },
      toggleAway() {
        sample()
        const now = Date.now()
        if (held || !(now >= dayStart && now < dayEnd)) return
        awayUntil = awayUntil ? 0 : Math.min(now + awayLimitMs, dayEnd)
        paused = false
        sample(true, true)
      },
      hold() {
        held = true
        sample(false, true)
        awayUntil = 0
      },
      release() {
        held = false
        sample(true)
      },
      refreshActivity() {
        sample(true, true)
        if (selection.current === null && awayUntil) {
          awayUntil = 0
          sample()
        }
      },
    }
    const interact = () => sample(true)
    const engage = () => {
      if (selection.current !== undefined && !document.hidden) focused = true
      sample(true)
    }
    const focus = () => { focused = true; sample(true) }
    const blur = () => { focused = false; sample(false, true) }
    const visibility = () => {
      focused = document.hasFocus()
      sample(!document.hidden, document.hidden)
    }
    const leaving = () => sample(false, true, false)
    const interval = window.setInterval(() => sample(), 1000)
    const listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('scroll', interact, { passive: true, signal })
    window.addEventListener('focus', focus, { signal })
    window.addEventListener('blur', blur, { signal })
    window.addEventListener('pagehide', leaving, { signal })
    window.addEventListener('beforeunload', leaving, { capture: true, signal })
    document.addEventListener('pointerdown', engage, { signal })
    document.addEventListener('keydown', engage, { signal })
    document.addEventListener('visibilitychange', visibility, { signal })
    sample()

    return () => {
      // A route change must still credit the previous screen through this instant.
      active && leaving()
      listeners.abort()
      window.clearInterval(interval)
      controls.current = null
    }
  }, [sessionId, date, enabled])

  return {
    ...snapshot,
    togglePause: () => controls.current?.togglePause(),
    toggleAway: () => controls.current?.toggleAway(),
    hold: () => controls.current?.hold(),
    release: () => controls.current?.release(),
  }
}
