import { daysBetween, validDate } from './progress.ts'

export const newsCategories = ['World', 'Japan & Asia', 'Science', 'Environment', 'Technology', 'Economy', 'Culture', 'Sport'] as const
export type NewsSource = { label: string; url: string }
export type NewsImage = { url: string; alt: string; caption: string; credit: string; license: string; source: string }
export type NewsStory = {
  id: string
  category: typeof newsCategories[number]
  title: string
  brief: string
  paragraphs: string[]
  why: string
  words: { term: string; meaning: string }[]
  question: string
  deeper: { context: string; question: string }
  sources: NewsSource[]
  image: NewsImage | null
}
export type NewsEdition = { version: 1; date: string; stories: NewsStory[] }
export type NewsReads = Record<string, string>

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const readKey = /^(\d{4}-\d{2}-\d{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)$/

export function validateNewsReads(value: unknown): asserts value is NewsReads {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid news reading history.')
  for (const [key, timestamp] of Object.entries(value)) {
    const date = readKey.exec(key)?.[1]
    if (!date || !validDate(date) || key.length > 91 || typeof timestamp !== 'string'
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp)
      || !Number.isFinite(Date.parse(timestamp)) || new Date(timestamp).toISOString() !== timestamp) {
      throw new Error('Invalid news reading record.')
    }
  }
}

export function mergeNewsReads(current: NewsReads, additions: NewsReads): NewsReads {
  validateNewsReads(additions)
  const pending = Object.entries(additions).filter(([key]) => !Object.hasOwn(current, key))
  return pending.length ? { ...current, ...Object.fromEntries(pending) } : current
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value)
}

function https(value: unknown): value is string {
  if (!text(value, 2048)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch { return false }
}

function licensedImage(value: unknown): boolean {
  if (!fields(value, ['url', 'alt', 'caption', 'credit', 'license', 'source']) || !https(value.url) || !https(value.source)) return false
  const domain = new URL(value.url).hostname
  return ['upload.wikimedia.org', 'thumb.wikimedia.org', 'www.nasa.gov', 'science.nasa.gov', 'images-assets.nasa.gov'].includes(domain)
    && text(value.alt, 200) && text(value.caption, 300) && text(value.credit, 200)
    && typeof value.license === 'string'
    && ['CC0', 'CC BY 2.0', 'CC BY 3.0', 'CC BY 4.0', 'CC BY-SA 2.0', 'CC BY-SA 3.0', 'CC BY-SA 4.0', 'Public domain'].includes(value.license)
}

function list(value: unknown, min: number, max: number, check: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every(check)
}

function validStory(value: unknown): boolean {
  return fields(value, ['id', 'category', 'title', 'brief', 'paragraphs', 'why', 'words', 'question', 'deeper', 'sources', 'image'])
    && text(value.id, 80) && slug.test(value.id) && newsCategories.some(category => category === value.category)
    && text(value.title, 120) && text(value.brief, 320) && text(value.why, 520) && text(value.question, 260)
    && list(value.paragraphs, 2, 5, part => text(part, 680))
    && list(value.words, 1, 4, word => fields(word, ['term', 'meaning']) && text(word.term, 50) && text(word.meaning, 160))
    && fields(value.deeper, ['context', 'question']) && text(value.deeper.context, 680) && text(value.deeper.question, 260)
    && list(value.sources, 1, 4, source => fields(source, ['label', 'url']) && text(source.label, 120) && https(source.url))
    && (value.image === null || licensedImage(value.image))
}

export function readNewsEdition(value: unknown, today?: string): NewsEdition {
  if (!fields(value, ['version', 'date', 'stories']) || value.version !== 1 || typeof value.date !== 'string'
    || !validDate(value.date) || (today && daysBetween(today, value.date) > 0)
    || !list(value.stories, 10, 10, validStory)
    || new Set((value.stories as NewsStory[]).map(story => story.id)).size !== 10) {
    throw new Error('Invalid news edition. Check the date, all ten stories, source links and image credits.')
  }
  return value as NewsEdition
}
