/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js'
import { validateConversation, type ConversationStudy } from './conversation-progress.ts'
import { validateDraft, type StudyDraft } from './draft.ts'
import { validateFestival, type FestivalProgress } from './festival-progress.ts'
import { validateMaths, type MathsProgress } from './maths-progress.ts'
import { validateNewsReads, type NewsReads } from './news-data.ts'
import { validateProfile, type LearnerProfile } from './profile.ts'
import { currentRecords, emptyProgress, mergeProgress, validateProgress, type Progress, type Session } from './progress.ts'
import { accountStorage } from './storage.ts'

export type SyncedDraft = { stamp: string; updatedAt: string; draft: StudyDraft }
export type Workspace = {
  schemaVersion: 1; progress: Progress; drafts: Record<string, SyncedDraft>
  profile?: LearnerProfile; festival?: FestivalProgress; conversationStudy?: ConversationStudy; maths?: MathsProgress
  newsReads?: NewsReads
}
type WorkspaceRow = { revision: number; workspace: Workspace }

const url = import.meta.env?.NIHONGO_PUBLIC_SUPABASE_URL
const key = import.meta.env?.NIHONGO_PUBLIC_SUPABASE_KEY

export const supabase = url && key ? createClient(url, key, {
  auth: {
    storage: accountStorage,
    storageKey: 'nihongo-account-session',
    flowType: 'pkce',
    detectSessionInUrl: false,
  },
}) : null

export const emptyWorkspace: Workspace = { schemaVersion: 1, progress: emptyProgress, drafts: {} }
export type ChangeWorkspace = (workspace: Workspace) => Workspace

export function readWorkspace(value: unknown): Workspace {
  const workspace = value as Workspace
  if (workspace?.schemaVersion !== 1 || !workspace.drafts || Array.isArray(workspace.drafts) || typeof workspace.drafts !== 'object') {
    throw new Error('Invalid synced workspace.')
  }
  validateProgress(workspace.progress)
  for (const [key, entry] of Object.entries(workspace.drafts)) {
    if (typeof entry?.stamp !== 'string' || !Number.isFinite(Date.parse(entry.updatedAt))) throw new Error('Invalid synced draft revision.')
    validateDraft(key, entry.draft)
  }
  if (workspace.festival !== undefined) validateFestival(workspace.festival)
  if (workspace.conversationStudy !== undefined) validateConversation(workspace.conversationStudy)
  if (workspace.maths !== undefined) validateMaths(workspace.maths)
  if (workspace.newsReads !== undefined) validateNewsReads(workspace.newsReads)
  return workspace.profile === undefined ? workspace : { ...workspace, profile: validateProfile(workspace.profile) }
}

export const studyConflict = 'This draft changed on another device. Your edits are still in this tab. Reload the synced draft before continuing.'

export function changeDraft(workspace: Workspace, key: string, incoming: SyncedDraft, expectedStamp: string | null): Workspace {
  const previous = workspace.drafts[key]
  if (previous?.stamp === incoming.stamp) return workspace
  if ((previous?.stamp ?? null) !== expectedStamp) throw new Error(studyConflict)
  validateDraft(key, incoming.draft)
  return { ...workspace, drafts: { ...workspace.drafts, [key]: incoming } }
}

export function finishDraft(workspace: Workspace, key: string, session: Session, expectedStamp: string | null): Workspace {
  const previous = workspace.drafts[key]
  const alreadySaved = workspace.progress.sessions.some(record => record.id === session.id)
  const progress = mergeProgress(workspace.progress, { ...emptyProgress, sessions: [session] })
  if (!previous && alreadySaved) return workspace
  if ((previous?.stamp ?? null) !== expectedStamp) throw new Error(studyConflict)
  const drafts = { ...workspace.drafts }
  delete drafts[key]
  return { ...workspace, drafts, progress }
}

export function migrateWorkspace(workspace: Workspace, local: Progress, drafts: Record<string, StudyDraft>): Workspace {
  const incomingPlan = currentRecords(local.plans)[0]
  const onlinePlan = currentRecords(workspace.progress.plans)[0]
  const samePlan = incomingPlan && onlinePlan
    && incomingPlan.startDate === onlinePlan.startDate && incomingPlan.interviewDate === onlinePlan.interviewDate
  const progress = mergeProgress(workspace.progress, samePlan ? { ...local, plans: [] } : local)
  const nextDrafts = { ...workspace.drafts }
  for (const [key, draft] of Object.entries(drafts)) {
    if (progress.sessions.some(session => session.id === draft.session.id)) continue
    if (nextDrafts[key]) {
      if (JSON.stringify(nextDrafts[key].draft) !== JSON.stringify(draft)) throw new Error('An unfinished lesson exists on both devices. Finish the synced draft before bringing over the other draft.')
    } else {
      validateDraft(key, draft)
      nextDrafts[key] = { draft, stamp: crypto.randomUUID(), updatedAt: new Date().toISOString() }
    }
  }
  return { ...workspace, progress, drafts: nextDrafts }
}

export async function fetchWorkspace(userId: string): Promise<WorkspaceRow> {
  if (!supabase) throw new Error('Online sync is not configured.')
  const { data, error } = await supabase.from('study_workspaces').select('revision, workspace').eq('user_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return { revision: 0, workspace: emptyWorkspace }
  return { revision: data.revision, workspace: readWorkspace(data.workspace) }
}

export async function saveWorkspace(userId: string, change: ChangeWorkspace): Promise<WorkspaceRow> {
  if (!supabase) throw new Error('Online sync is not configured.')
  for (let attempt = 0; attempt < 4; attempt++) {
    const old = await fetchWorkspace(userId)
    const workspace = change(old.workspace)
    if (workspace === old.workspace) return old
    const revision = old.revision + 1
    const row = { revision, workspace }
    if (old.revision === 0) {
      const { error } = await supabase.from('study_workspaces').insert({ ...row, user_id: userId })
      if (!error) return row
      if (error.code !== '23505') throw new Error(error.message)
    } else {
      const { data, error } = await supabase.from('study_workspaces').update(row)
        .eq('user_id', userId).eq('revision', old.revision).select('revision').maybeSingle()
      if (error) throw new Error(error.message)
      if (data) return row
    }
  }
  throw new Error('Another device is still syncing. Try saving again.')
}
