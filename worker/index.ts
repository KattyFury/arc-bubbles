// API: submissions, approved additions, project icons. Static files are served by Cloudflare; only /api/* reaches this worker.
import { merge, type Additions } from '../src/data/merge'
import roster from '../src/data/members.json'
import type { RawMember, RawProject } from '../src/data/types'
import { urlKey } from '../src/lib/favicon'
import { checkLinks, linkRows } from './links'

interface Statement {
  bind(...values: unknown[]): Statement
  run(): Promise<unknown>
  first<T>(): Promise<T | null>
  all(): Promise<{ results: unknown[] }>
}

interface Env {
  DB: { prepare(sql: string): Statement }
  /** Salt for the visitor IP hash, not the admin password. */
  ADMIN_KEY: string
  /** Password of /admin. Not set: every admin call is refused. */
  ADMIN_PASSWORD?: string
}

const MAX_PER_HOUR = 10
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function website(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 300) return null
  const text = value.trim()
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    return url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

const imageType = (res: Response) => {
  const type = res.headers.get('content-type') ?? ''
  return res.ok && type.startsWith('image/') ? type : null
}

/** SHA-256 of starter-template icons that say nothing about the project (Next.js favicon, Google's Vercel triangle). */
const TEMPLATE_ICONS = new Set([
  '2b8ad2d33455a8f736fc3a8ebf8f0bdea8848ad4c0db48a2833bd0f9cd775932',
  'fc00b57cb2213fdc9fe0df35521fed305c07fcd481cfd5f6be4fe435dbbf2cb6',
])

async function isTemplateIcon(body: ArrayBuffer): Promise<boolean> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', body))
  return TEMPLATE_ICONS.has([...hash].map((b) => b.toString(16).padStart(2, '0')).join(''))
}

/** The site's own icon: apple-touch-icon, then the largest <link rel=icon>, then /favicon.ico. */
async function siteIcon(domain: string): Promise<Response | null> {
  const page = await fetch(`https://${domain}`, { signal: AbortSignal.timeout(6000) }).catch(() => null)
  const html = page?.ok ? (await page.text()).slice(0, 200_000) : ''
  const base = page?.url || `https://${domain}/`
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? ''
  const candidates = links
    .filter((tag) => /\bicon\b/i.test(attr(tag, 'rel')) && attr(tag, 'href'))
    .map((tag) => ({
      href: attr(tag, 'href'),
      score: /apple-touch-icon/i.test(attr(tag, 'rel')) ? 10_000 : parseInt(attr(tag, 'sizes'), 10) || 1,
    }))
    .sort((a, b) => b.score - a.score)
    .map((c) => c.href)
  for (const href of [...candidates, '/favicon.ico']) {
    let url: URL
    try {
      url = new URL(href, base)
    } catch {
      continue
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue
    if (/\/vite\.svg$/i.test(url.pathname)) continue // Vite template icon, not the project's
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) }).catch(() => null)
    const type = res && imageType(res)
    if (!res || !type) continue
    const body = await res.arrayBuffer()
    if (await isTemplateIcon(body)) continue
    return new Response(body, { headers: { 'content-type': type } })
  }
  return null
}

/** Project icons (bubbles, cards, picture export), only for sites listed on the board. */
async function icon(domain: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  const cacheKey = new Request(`https://icon-cache.local/${encodeURIComponent(domain)}`)
  const cached = await caches.default.match(cacheKey)
  if (cached) return cached
  const host = (url: string) => new URL(url).hostname.replace(/^www\./, '')
  const listed =
    roster.members.some((m) => m.projects.some((p) => host(p.url) === domain)) ||
    (domain.includes('.') &&
      (await env.DB.prepare(
        "SELECT 1 FROM submissions WHERE status = 'approved' AND data LIKE ?1 UNION ALL SELECT 1 FROM changes WHERE new_url LIKE ?1 OR data LIKE ?1 LIMIT 1",
      )
        .bind(`%${domain}%`)
        .first()) !== null)
  if (!listed) return json({ error: 'not_found' }, 404)
  // Google first (128 px). A site it does not know gets a 404 placeholder globe: try the site itself.
  const google = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`)
  const googleType = imageType(google)
  const googleBody = googleType ? await google.arrayBuffer() : null
  const found =
    googleBody && !(await isTemplateIcon(googleBody))
      ? new Response(googleBody, { headers: { 'content-type': googleType! } })
      : await siteIcon(domain)
  const res = found
    ? new Response(found.body, {
        headers: {
          'content-type': found.headers.get('content-type') ?? 'image/png',
          'cache-control': 'public, max-age=86400',
          // An SVG opened directly must not run scripts on our origin.
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
          'x-content-type-options': 'nosniff',
        },
      })
    : new Response(JSON.stringify({ error: 'no_icon' }), {
        status: 404,
        headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=21600' },
      })
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()))
  return res
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v && v.length <= max ? v : null
}

function cleanProject(value: unknown): { name: string; url: string; logo?: string } | null {
  const p = (value ?? {}) as Record<string, unknown>
  const url = website(p.url)
  const name = text(p.name, 80)
  if (!url || !name) return null
  const logo = p.logo ? website(p.logo) : null
  return logo ? { name, url, logo } : { name, url }
}

/** A person on the board: in members.json or an approved submission (`sub-<id>`). */
async function knownMember(memberId: string | null, env: Env): Promise<boolean> {
  if (!memberId) return false
  if (roster.members.some((m) => m.id === memberId)) return true
  return (
    /^sub-\d+$/.test(memberId) &&
    (await env.DB.prepare("SELECT 1 FROM submissions WHERE id = ? AND kind = 'person' AND status = 'approved'")
      .bind(Number(memberId.slice(4)))
      .first()) !== null
  )
}

interface NewRow {
  kind: string
  memberId: string | null
  /** oldUrl: kind 'link' only, the dead address that `url` replaces. */
  data: RawMember & RawProject & { oldUrl?: string }
}

const lastPart = (url?: string) => urlKey(url ?? '').split(/[/?#]/).pop() ?? ''
/** The part of an Arc House link that names the person; '' for a link that names nobody (/home/profile). */
const arcHouseId = (url?: string) => /\/users\/([^/?#]+)/i.exec(url ?? '')?.[1]?.toLowerCase() ?? ''

const samePerson = (a: RawMember, b: RawMember) =>
  (lastPart(a.x) !== '' && lastPart(a.x) === lastPart(b.x)) ||
  (arcHouseId(a.arcHouse) !== '' && arcHouseId(a.arcHouse) === arcHouseId(b.arcHouse)) ||
  (a.name ?? '').trim().toLowerCase() === (b.name ?? '').trim().toLowerCase()

const hasLink = (projects: RawProject[] | undefined, url?: string) =>
  (projects ?? []).some((p) => urlKey(p.url ?? '') === urlKey(url ?? ''))

/** One project per link and builder: is this one already on the board? */
async function onBoard(row: NewRow, env: Env): Promise<boolean> {
  if (row.kind === 'edit') return false
  const members = merge(roster, await approved(env)).members ?? []
  if (row.kind === 'project' || row.kind === 'link') return hasLink(members.find((m) => m.id === row.memberId)?.projects, row.data.url)
  return members.some((m) => samePerson(m, row.data) && hasLink(m.projects, row.data.projects?.[0]?.url))
}

/** The same thing already waits in /admin. */
async function isPending(row: NewRow, env: Env): Promise<boolean> {
  const { results } = await env.DB.prepare("SELECT member_id, data FROM submissions WHERE status = 'pending' AND kind = ?")
    .bind(row.kind)
    .all()
  return (results as { member_id: string | null; data: string }[]).some((r) => {
    if (r.member_id !== row.memberId) return false
    if (row.kind === 'edit') return r.data === JSON.stringify(row.data)
    const data = JSON.parse(r.data) as RawMember & RawProject
    if (row.kind === 'project' || row.kind === 'link') return urlKey(data.url ?? '') === urlKey(row.data.url ?? '')
    return samePerson(data, row.data) && hasLink(data.projects, row.data.projects?.[0]?.url)
  })
}

const X_URL = /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/

/** A visitor's new person, new project or profile edit. It waits in /admin until approved. */
async function createSubmission(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  let row: NewRow | null = null
  if (body?.kind === 'person') {
    const p = (body.person ?? {}) as Record<string, unknown>
    const name = text(p.name, 80)
    const project = cleanProject((p.projects as unknown[] | undefined)?.[0])
    const x = p.x ? text(p.x, 200) : null
    const arcHouse = p.arcHouse ? website(p.arcHouse) : null
    if (name && project && (!p.x || X_URL.test(x ?? '')) && (!p.arcHouse || arcHouse)) {
      row = { kind: 'person', memberId: null, data: { name, x: x ?? undefined, arcHouse: arcHouse ?? undefined, projects: [project] } }
    }
  } else if (body?.kind === 'project') {
    const memberId = text(body.memberId, 120)
    const project = cleanProject(body.project)
    if (project && (await knownMember(memberId, env))) row = { kind: 'project', memberId, data: project }
  } else if (body?.kind === 'edit') {
    const memberId = text(body.memberId, 120)
    const p = (body.person ?? {}) as Record<string, unknown>
    const name = text(p.name, 80)
    const list = Array.isArray(p.projects) ? p.projects.slice(0, 11) : []
    const projects = list.map(cleanProject)
    const x = p.x ? text(p.x, 200) : null
    const arcHouse = p.arcHouse ? website(p.arcHouse) : null
    const valid =
      name &&
      projects.length > 0 &&
      projects.length <= 10 &&
      projects.every(Boolean) &&
      (!p.x || X_URL.test(x ?? '')) &&
      (!p.arcHouse || arcHouse)
    if (valid && (await knownMember(memberId, env))) {
      const urls = projects.map((p) => urlKey(p!.url))
      if (new Set(urls).size < urls.length) return json({ error: 'duplicate' }, 409)
      row = { kind: 'edit', memberId, data: { name, x: x ?? undefined, arcHouse: arcHouse ?? undefined, projects: projects as RawProject[] } }
    }
  } else if (body?.kind === 'link') {
    const memberId = text(body.memberId, 120)
    const url = website(body.url)
    const member = (merge(roster, await approved(env)).members ?? []).find((m) => m.id === memberId)
    const project = member?.projects?.find((p) => urlKey(p.url ?? '') === urlKey(String(body.oldUrl ?? '')))
    if (url && project) row = { kind: 'link', memberId, data: { name: project.name, url, oldUrl: project.url } }
  }
  if (!row) return json({ error: 'bad_request' }, 400)

  const ip = await sha256(`${env.ADMIN_KEY}:${request.headers.get('cf-connecting-ip') ?? ''}`)
  const now = Date.now()
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM submissions WHERE ip_hash = ? AND created_at > ?')
    .bind(ip, now - 3_600_000)
    .first<{ n: number }>()
  if ((recent?.n ?? 0) >= MAX_PER_HOUR) return json({ error: 'too_many' }, 429)
  if ((await isPending(row, env)) || (await onBoard(row, env))) return json({ error: 'duplicate' }, 409)

  await env.DB.prepare(
    "INSERT INTO submissions (kind, member_id, data, status, ip_hash, created_at) VALUES (?, ?, ?, 'pending', ?, ?)",
  )
    .bind(row.kind, row.memberId, JSON.stringify(row.data), ip, now)
    .run()
  return json({ ok: true })
}

interface SubmissionRow {
  id: number
  kind: string
  member_id: string | null
  data: string
  status: string
  created_at: number
}

/** YYYY-MM-DD in Vietnam (UTC+7). */
const vietnamDay = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)

/** Approved additions, merged into the board by every visitor. */
async function approved(env: Env): Promise<Additions> {
  const { results } = await env.DB.prepare(
    "SELECT id, kind, member_id, data FROM submissions WHERE status = 'approved' ORDER BY id",
  ).all()
  const people: RawMember[] = []
  for (const r of results as SubmissionRow[]) {
    if (r.kind === 'person') people.push({ ...(JSON.parse(r.data) as object), id: `sub-${r.id}` })
  }
  // Approved projects and profile edits are rows in `changes`, applied in order after the people.
  const changes = (
    await env.DB.prepare('SELECT member_id AS memberId, url, action, name, new_url AS newUrl, data FROM changes ORDER BY id').all()
  ).results.map((c) => {
    const row = c as Record<string, unknown>
    return { ...row, data: row.data ? JSON.parse(String(row.data)) : undefined }
  })
  const links: Additions['links'] = {}
  for (const r of await linkRows(env.DB)) {
    links[r.key] = { status: r.status, http: r.http, checkedAt: vietnamDay(r.checked_at) }
  }
  // Points are private: only the order they give leaves the worker.
  const order = (await env.DB.prepare('SELECT member_id AS id FROM points ORDER BY points DESC').all()).results.map((r) => (r as { id: string }).id)
  return { people, changes: changes as unknown as Additions['changes'], links, order }
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await checkLinks(merge(roster, await approved(env)), env.DB)
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url)
    if (pathname === '/api/icon' && request.method === 'GET') return icon(searchParams.get('domain') ?? '', env, ctx)
    if (pathname === '/api/submit' && request.method === 'POST') return createSubmission(request, env)
    if (pathname === '/api/additions' && request.method === 'GET') return json(await approved(env))

    if (pathname.startsWith('/api/admin/')) {
      if (!env.ADMIN_PASSWORD || request.headers.get('authorization') !== `Bearer ${encodeURIComponent(env.ADMIN_PASSWORD)}`) {
        return json({ error: 'unauthorized' }, 401)
      }
      if (pathname === '/api/admin/submissions' && request.method === 'GET') {
        const { results } = await env.DB.prepare(
          "SELECT id, kind, member_id, data, status, created_at FROM submissions WHERE status = 'pending' ORDER BY id DESC LIMIT 500",
        ).all()
        return json({ submissions: results })
      }
      // Same as the hourly run, by hand.
      if (pathname === '/api/admin/check-links' && request.method === 'POST') {
        return json({ checked: await checkLinks(merge(roster, await approved(env)), env.DB) })
      }
      const sub = /^\/api\/admin\/submissions\/(\d+)(\/approve)?$/.exec(pathname)
      if (sub?.[2] && request.method === 'POST') {
        const row = await env.DB.prepare("SELECT kind, member_id, data FROM submissions WHERE id = ? AND status = 'pending'")
          .bind(Number(sub[1]))
          .first<{ kind: string; member_id: string; data: string }>()
        if (!row) return json({ error: 'not_found' }, 404)
        const data = JSON.parse(row.data) as NewRow['data']
        if (await onBoard({ kind: row.kind, memberId: row.member_id, data }, env)) return json({ error: 'duplicate' }, 409)
        if (row.kind === 'link') {
          // The project moved: every builder listing the old address gets the new one.
          for (const m of merge(roster, await approved(env)).members ?? []) {
            if (!hasLink(m.projects, data.oldUrl)) continue
            await env.DB.prepare("INSERT INTO changes (member_id, url, action, name, new_url, created_at) VALUES (?, ?, 'update', ?, ?, ?)")
              .bind(m.id, data.oldUrl, data.name, data.url, Date.now())
              .run()
          }
        } else if (row.kind !== 'person') {
          await env.DB.prepare("INSERT INTO changes (member_id, url, action, data, created_at) VALUES (?, '', ?, ?, ?)")
            .bind(row.member_id, row.kind === 'edit' ? 'replace' : 'add', row.data, Date.now())
            .run()
        }
        await env.DB.prepare("UPDATE submissions SET status = 'approved' WHERE id = ?").bind(Number(sub[1])).run()
        return json({ ok: true })
      }
      if (sub && !sub[2] && request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM submissions WHERE id = ?').bind(Number(sub[1])).run()
        return json({ ok: true })
      }
    }
    return json({ error: 'not_found' }, 404)
  },
}
