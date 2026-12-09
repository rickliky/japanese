import { readFile } from 'node:fs/promises'
import { readNewsEdition } from '../src/news-data.ts'
import { jstDate } from '../src/progress.ts'

const [command, path] = process.argv.slice(2)
if (!path || (command !== 'validate' && command !== 'publish')) {
  throw new Error('Usage: node scripts/news.ts <validate|publish> <edition.json>')
}

const edition = readNewsEdition(JSON.parse(await readFile(path, 'utf8')), jstDate())
if (command === 'publish') {
  const project = process.env.NEWS_SUPABASE_PROJECT
  const key = process.env.NEWS_SUPABASE_SERVICE_KEY
  if (!project || !/^[a-z0-9]{20}$/.test(project) || !key) {
    throw new Error('Set NEWS_SUPABASE_PROJECT and NEWS_SUPABASE_SERVICE_KEY in the publishing environment.')
  }
  const url = new URL(`https://${project}.supabase.co/rest/v1/news_editions`)
  const headers = { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) }
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ edition_date: edition.date, edition }),
    signal: AbortSignal.timeout(20_000),
  })
  if (response.status === 409) {
    url.searchParams.set('edition_date', `eq.${edition.date}`)
    url.searchParams.set('select', 'edition')
    const saved = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) })
    const [existing] = saved.ok ? await saved.json() : []
    // Postgres JSONB can reorder keys. Preserve array order, including the story ranking.
    const stableJson = (value: unknown): string => JSON.stringify(value, (_, part) => part && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b))) : part)
    if (stableJson(existing?.edition) !== stableJson(edition)) throw new Error('A different edition already exists for this date.')
  } else if (!response.ok) {
    throw new Error(`News publication failed (HTTP ${response.status}).`)
  }
}
console.log(`${edition.date}: ${edition.stories.length} stories ${command === 'publish' ? 'published' : 'validated'}.`)
