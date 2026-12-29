import linkFile from './links.json'
import raw from './members.json'
import { normalizeUrl, urlKey } from '../lib/favicon'

export interface Project {
  id: string
  name: string
  url: string
  logo?: string
  ownerId: string
  /** Last check of the link (links.json); absent for a project added since. */
  linkStatus?: 'alive' | 'dead'
  /** null: no answer at all. */
  linkHttpStatus?: number | null
  linkCheckedAt?: string
  /** What the site says about itself. */
  about?: string
}

export interface Member {
  id: string
  name: string
  avatar?: string
  bio: string
  tags: string[]
  /** Arc House Architect badge tier shown as stars, 0 to 3. */
  tier: number
  /** Arc House contribution points, and the day they were read (YYYY-MM-DD). */
  points?: number
  pointsUpdatedAt?: string
  arcHouse?: string
  x?: string
  projects: Project[]
}

export type ViewMode = 'people' | 'projects'

export interface BoardItem {
  key: string
  kind: 'member' | 'project'
  member: Member
  project?: Project
  /** Other builders listing the same project URL (one bubble per project). */
  coOwners?: Member[]
}

export interface RawProject {
  name?: string
  url?: string
  logo?: string
}

export interface RawMember {
  id?: string
  name?: string
  avatar?: string
  bio?: string
  tags?: string[]
  tier?: number
  points?: number
  pointsUpdatedAt?: string
  /** Kept in the file but not shown: not a Vietnamese builder. */
  hidden?: boolean
  arcHouse?: string
  x?: string
  projects?: RawProject[]
}

export interface RawFile {
  community?: string
  isSample?: boolean
  members?: RawMember[]
  links?: Record<string, LiveLink>
}

/** One link's latest check by the worker, keyed by urlKey. */
export interface LiveLink {
  status: 'alive' | 'dead'
  http: number | null
  /** YYYY-MM-DD */
  checkedAt: string
}

/** Default profile picture from an X profile URL, via unavatar.io. */
function xAvatar(x?: string): string | undefined {
  const handle = x?.match(/(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})/i)?.[1]
  return handle ? `https://unavatar.io/x/${handle}` : undefined
}

const LINKS = linkFile.links as Record<string, { status: string; http: number | null; about?: string }>

function linkInfo(url: string, live?: Record<string, LiveLink>): Partial<Project> {
  const key = urlKey(url)
  const link = live?.[key] ?? LINKS[key]
  if (!link) return {}
  return {
    linkStatus: link.status === 'dead' ? 'dead' : 'alive',
    linkHttpStatus: link.http,
    linkCheckedAt: live?.[key]?.checkedAt ?? linkFile.checkedAt,
    about: LINKS[key]?.about,
  }
}

/** Every member shown on the board, with or without a project. */
export function parseMembers(file: RawFile): Member[] {
  const seen = new Set<string>()
  const out: Member[] = []
  for (const [index, m] of (file.members ?? []).entries()) {
    const name = (m.name ?? '').trim()
    if (!name || m.hidden) continue
    let id = (m.id ?? '').trim() || `member-${index}`
    while (seen.has(id)) id = `${id}-${index}`
    seen.add(id)
    const projects: Project[] = (m.projects ?? [])
      .filter((p) => (p.name ?? '').trim() && (p.url ?? '').trim())
      .map((p, pi) => ({
        id: `${id}:${pi}`,
        name: (p.name ?? '').trim(),
        url: normalizeUrl(p.url ?? ''),
        logo: p.logo?.trim() || undefined,
        ownerId: id,
        ...linkInfo(p.url ?? '', file.links),
      }))
    const x = m.x?.trim() || undefined
    out.push({
      id,
      name,
      avatar: m.avatar?.trim() || xAvatar(x),
      x,
      tier: Math.min(3, Math.max(0, Math.trunc(Number(m.tier) || 0))),
      points: typeof m.points === 'number' ? m.points : undefined,
      pointsUpdatedAt: m.pointsUpdatedAt,
      bio: (m.bio ?? '').trim(),
      tags: (m.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
      arcHouse: m.arcHouse?.trim() || undefined,
      projects,
    })
  }
  return out
}

/** The members.json that ships with the app. */
export const BASE_FILE = raw as RawFile

export const COMMUNITY = BASE_FILE.community ?? 'Arc Vietnam'
export const IS_SAMPLE = BASE_FILE.isSample === true

export function buildItems(builders: Member[], mode: ViewMode): BoardItem[] {
  if (mode === 'people') {
    return builders.map((member) => ({ key: `m:${member.id}`, kind: 'member', member }))
  }
  const byUrl = new Map<string, BoardItem>()
  for (const member of builders) {
    for (const project of member.projects) {
      const url = urlKey(project.url)
      const first = byUrl.get(url)
      if (!first) byUrl.set(url, { key: `p:${url}`, kind: 'project', member, project })
      else if (first.member.id !== member.id && !first.coOwners?.some((m) => m.id === member.id))
        first.coOwners = [...(first.coOwners ?? []), member]
    }
  }
  return [...byUrl.values()]
}

/** '2026-12-29' -> '29/12/2026' */
export const showDate = (day: string): string => day.split('-').reverse().join('/')

export const showPoints = (points: number): string => `${points.toLocaleString('vi-VN')} point`

export const ORDERS = [
  { id: 'high', label: 'Point cao trước' },
  { id: 'low', label: 'Point thấp trước' },
  { id: 'min1000', label: 'Từ 1.000 point', min: 1000 },
  { id: 'min5000', label: 'Từ 5.000 point', min: 5000 },
  { id: 'default', label: 'Thứ tự gốc' },
] as const
export type Order = (typeof ORDERS)[number]['id']

/** A project whose link is dead, or a builder left with no working website. */
export const isDead = (item: BoardItem): boolean => {
  const projects = item.project ? [item.project] : item.member.projects
  return projects.length > 0 && projects.every((p) => p.linkStatus === 'dead')
}

/** Sorted or filtered by points; a project counts with its highest builder. Unknown points come late, dead websites last. */
export function orderItems(items: BoardItem[], order: Order): BoardItem[] {
  if (order === 'default') return [...items].sort((a, b) => Number(isDead(a)) - Number(isDead(b)))
  const points = (item: BoardItem) => Math.max(...[item.member, ...(item.coOwners ?? [])].map((m) => m.points ?? -1))
  const rule = ORDERS.find((o) => o.id === order)
  const min = rule && 'min' in rule ? rule.min : undefined
  return items
    .filter((item) => min === undefined || points(item) >= min)
    .sort((a, b) => {
      if (isDead(a) !== isDead(b)) return isDead(a) ? 1 : -1
      const [p, q] = [points(a), points(b)]
      if (p < 0 || q < 0) return q - p
      return order === 'low' ? p - q : q - p
    })
}

/** Every builder of a project, for display. */
export const ownerNames = (item: BoardItem): string =>
  [item.member, ...(item.coOwners ?? [])].map((m) => m.name).join(' và ')

export function matchesQuery(item: BoardItem, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay: string[] = [item.member.name, item.member.bio, ...item.member.tags]
  if (item.project) hay.push(item.project.name, item.project.url, ...(item.coOwners ?? []).map((m) => m.name))
  else for (const p of item.member.projects) hay.push(p.name, p.url)
  return hay.some((h) => h.toLowerCase().includes(q))
}
