// Hourly link check. Results live in D1 and override src/data/links.json.
import linkFile from '../src/data/links.json'
import type { RawFile } from '../src/data/types'
import { normalizeUrl, urlKey } from '../src/lib/favicon'

/** Per run. 8 an hour covers 192 links a day and stays far under the subrequest limit. */
const PER_RUN = 8
/** Failed checks in a row, an hour apart, before a working link is called dead. */
const FAILS_TO_DIE = 3

export interface LinkRow {
  key: string
  status: 'alive' | 'dead'
  http: number | null
  fails: number
  checked_at: number
}

interface Db {
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> }; all(): Promise<{ results: unknown[] }> }
}

export const linkRows = async (db: Db): Promise<LinkRow[]> =>
  (await db.prepare('SELECT key, status, http, fails, checked_at FROM links').all()).results as LinkRow[]

type Verdict = 'ok' | 'fail' | 'unclear'

async function probe(url: string): Promise<{ verdict: Verdict; http: number | null }> {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; link-check)' },
    signal: AbortSignal.timeout(12_000),
  }).catch(() => null)
  if (!res) return { verdict: 'fail', http: null }
  await res.body?.cancel()
  // A private Vercel deployment sends visitors to the Vercel login page.
  const login = /^https:\/\/vercel\.com\/(login|sso)/.test(res.url)
  if (res.ok && !login) return { verdict: 'ok', http: res.status }
  // These sites answer, they only refuse robots: says nothing about visitors.
  if (res.status === 403 || res.status === 429) return { verdict: 'unclear', http: res.status }
  return { verdict: 'fail', http: login ? 401 : res.status }
}

/** Checks the links waiting longest, those that just failed first. */
export async function checkLinks(file: RawFile, db: Db): Promise<LinkRow[]> {
  const rows = new Map((await linkRows(db)).map((r) => [r.key, r]))
  const base = linkFile.links as Record<string, { status: string }>
  const urls = new Map<string, string>()
  for (const m of file.members ?? []) {
    if (!m.hidden) for (const p of m.projects ?? []) if (p.url?.trim()) urls.set(urlKey(p.url), normalizeUrl(p.url))
  }
  const suspect = (key: string) => {
    const row = rows.get(key)
    return row?.status === 'alive' && row.fails > 0 ? 0 : 1
  }
  const due = [...urls.keys()]
    .sort((a, b) => suspect(a) - suspect(b) || (rows.get(a)?.checked_at ?? 0) - (rows.get(b)?.checked_at ?? 0))
    .slice(0, PER_RUN)
  return Promise.all(
    due.map(async (key) => {
      const { verdict, http } = await probe(urls.get(key)!)
      const before = rows.get(key)
      const was = before?.status ?? (base[key]?.status === 'dead' ? 'dead' : 'alive')
      const fails = verdict === 'fail' ? (before?.fails ?? 0) + 1 : 0
      const status = verdict === 'ok' ? 'alive' : fails >= FAILS_TO_DIE ? 'dead' : was
      const row: LinkRow = { key, status, http, fails, checked_at: Date.now() }
      await db
        .prepare(
          'INSERT INTO links (key, status, http, fails, checked_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (key) DO UPDATE SET status = ?2, http = ?3, fails = ?4, checked_at = ?5',
        )
        .bind(key, status, http, fails, row.checked_at)
        .run()
      return row
    }),
  )
}
