import { festivalClues, festivalDeck, festivalMissions, festivalSkills, type FestivalClue, type FestivalSkill } from '../content/festival.ts'
import { mergeStudyTimeEntries, validStudyTimeEntry, type StudyTimeEntry } from './draft.ts'
import { profileFieldLimit } from './profile.ts'
import { addDays, jstDate, validDate, type Score } from './progress.ts'

type Help = 'none' | 'hint' | 'model'
export type FestivalResponse =
  | { type: 'choice'; option: number | null }
  | { type: 'speaking'; score: Score | null; source: 'self' | 'partner' }
export type FestivalAttempt = {
  id: string
  clueId: string
  at: string
  help: Help
  plays: number
  slow: boolean
  response: FestivalResponse
}
export type FestivalRound = {
  version: 1
  date: string
  deck: string[]
  attempts: FestivalAttempt[]
}
export type FestivalPlayer = { id: string; name: string; rounds: FestivalRound[]; time?: StudyTimeEntry[] }
export type FestivalProgress = { players: FestivalPlayer[] }

export const emptyFestival: FestivalProgress = { players: [] }
// Old shared workspaces can keep two archived trails in addition to the signed-in learner’s trail.
const maxSavedPlayers = 3
const isId = (value: string) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)

export function independentlySolved(attempt: FestivalAttempt) {
  if (attempt.help !== 'none' || attempt.plays > 1 || attempt.slow) return false
  return attempt.response.type === 'choice' ? attempt.response.option === 0
    : attempt.response.source === 'partner' && (attempt.response.score ?? 0) >= 3
}

export function attemptsFor(round: FestivalRound, skill: FestivalSkill) {
  return round.attempts.filter(attempt => festivalClues.get(attempt.clueId)?.skill === skill)
}

export function roundFinished(round: FestivalRound) {
  return round.attempts.length === round.deck.length
}

function stretchAfter(round?: FestivalRound) {
  return new Set(round && roundFinished(round) ? festivalSkills.filter(skill => {
    const attempts = attemptsFor(round, skill)
    return attempts.length > 0 && attempts.every(independentlySolved)
  }) : [])
}

export function nextFestivalDate(lastRound?: FestivalRound) {
  if (!lastRound || !roundFinished(lastRound)) return null
  return addDays(jstDate(new Date(lastRound.attempts.at(-1)!.at)), 1)
}

function updatePlayer(progress: FestivalProgress, playerId: string, update: (player: FestivalPlayer) => FestivalPlayer): FestivalProgress {
  const player = progress.players.find(entry => entry.id === playerId)
  if (!player) throw new Error('This player is unavailable. Reopen Family Festival.')
  const next = update(player)
  return next === player ? progress : { players: progress.players.map(entry => entry.id === playerId ? next : entry) }
}

export function ensureFestivalPlayer(progress: FestivalProgress, playerId: string, displayName: string): FestivalProgress {
  if (progress.players.some(player => player.id === playerId)) return progress
  const name = displayName.trim()
  if (!name || name.length > profileFieldLimit || /[\r\n]/.test(name) || !isId(playerId)) throw new Error('Could not read your Festival profile.')
  if (progress.players.length >= maxSavedPlayers) throw new Error('Could not add a Festival trail to this account.')
  return { players: [...progress.players, { id: playerId, name, rounds: [] }] }
}

export function startFestivalRound(progress: FestivalProgress, playerId: string, index: number, date: string): FestivalProgress {
  return updatePlayer(progress, playerId, player => {
    if (player.rounds[index]) return player
    if (index !== player.rounds.length || index >= festivalMissions.length || !validDate(date)) throw new Error('This mission is unavailable.')
    const previous = player.rounds.at(-1)
    const due = nextFestivalDate(previous)
    if (previous && (!due || date < due)) throw new Error('Finish the current mission and come back on the next JST day.')
    return { ...player, rounds: [...player.rounds, { version: 1, date, deck: festivalDeck(index, stretchAfter(previous)), attempts: [] }] }
  })
}

function validAttempt(attempt: FestivalAttempt, clue: FestivalClue, date: string) {
  if (!attempt || !isId(attempt.id) || attempt.clueId !== clue.id || typeof attempt.at !== 'string' ||
    !Number.isFinite(Date.parse(attempt.at)) || new Date(attempt.at).toISOString() !== attempt.at ||
    jstDate(new Date(attempt.at)) < date || !['none', 'hint', 'model'].includes(attempt.help) ||
    !Number.isInteger(attempt.plays) || attempt.plays < 0 || attempt.plays > 100 || typeof attempt.slow !== 'boolean' ||
    (attempt.slow && !attempt.plays)) return false
  const response = attempt.response
  if (clue.skill === 'speaking') return response?.type === 'speaking' && ['self', 'partner'].includes(response.source) &&
    (response.score === null || (Number.isInteger(response.score) && response.score >= 0 && response.score <= 4 &&
      (response.score < 3 || attempt.help === 'none')))
  return response?.type === 'choice' && attempt.help !== 'model' &&
    (clue.skill === 'listening' || (!attempt.plays && !attempt.slow)) &&
    (response.option === null || (Number.isInteger(response.option) && response.option >= 0 && response.option < clue.choices.length &&
      (clue.skill !== 'listening' || attempt.plays > 0)))
}

export function recordFestivalAttempt(progress: FestivalProgress, playerId: string, index: number, attempt: FestivalAttempt): FestivalProgress {
  return updatePlayer(progress, playerId, player => {
    const round = player.rounds[index]
    if (round?.attempts.some(entry => entry.id === attempt.id)) return player
    const clue = festivalClues.get(round?.deck[round.attempts.length] ?? '')
    if (!round || !clue || clue.id !== attempt.clueId) throw new Error('This mission changed on another device. Reopen it to continue.')
    if (!validAttempt(attempt, clue, round.date)) throw new Error('This clue result could not be saved.')
    const rounds = player.rounds.slice()
    rounds[index] = { ...round, attempts: [...round.attempts, attempt] }
    return { ...player, rounds }
  })
}

export function recordFestivalTime(progress: FestivalProgress, playerId: string, entries: StudyTimeEntry[]) {
  return updatePlayer(progress, playerId, player => {
    const previous = player.time ?? []
    const time = mergeStudyTimeEntries(previous, entries)
    return time === previous ? player : { ...player, time }
  })
}

export function validateFestival(value: unknown): FestivalProgress {
  const progress = value as FestivalProgress
  if (!progress || !Array.isArray(progress.players) || progress.players.length > maxSavedPlayers) throw new Error('Invalid festival progress.')
  const playerIds = new Set<string>()
  for (const player of progress.players) {
    if (!player || !isId(player.id) || playerIds.has(player.id) || typeof player.name !== 'string' ||
      !player.name.trim() || player.name.length > profileFieldLimit || /[\r\n]/.test(player.name) ||
      !Array.isArray(player.rounds) || player.rounds.length > festivalMissions.length ||
      (player.time !== undefined && (!Array.isArray(player.time) || !player.time.every(validStudyTimeEntry) ||
        new Set(player.time.map(entry => entry.id)).size !== player.time.length))) throw new Error('Invalid festival player.')
    playerIds.add(player.id)
    for (const [index, round] of player.rounds.entries()) {
      const previous = player.rounds[index - 1]
      const due = nextFestivalDate(previous)
      const deck = festivalDeck(index, stretchAfter(previous))
      if (!round || round.version !== 1 || typeof round.date !== 'string' || !validDate(round.date) ||
        (previous && (!due || round.date < due)) ||
        !Array.isArray(round.deck) || round.deck.length !== deck.length || !deck.every((id, i) => round.deck[i] === id) ||
        !Array.isArray(round.attempts) || round.attempts.length > deck.length ||
        !round.attempts.every((attempt, i) => validAttempt(attempt, festivalClues.get(deck[i])!, round.date)) ||
        new Set(round.attempts.map(attempt => attempt.id)).size !== round.attempts.length) throw new Error('Invalid festival mission.')
    }
  }
  return progress
}
