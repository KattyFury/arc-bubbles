// Approved additions on top of members.json. Used by the page and by the worker's duplicate check.
import { urlKey } from '../lib/favicon'
import type { LiveLink, RawFile, RawMember, RawProject } from './types'

/** Approved visitor additions, served by the worker from D1. */
export interface Additions {
  people: RawMember[]
  /** Latest link checks; newer than links.json. */
  links?: Record<string, LiveLink>
  /** Member ids, best first; anyone not in it comes after. */
  order?: string[]
  /** Applied in order: add a project, remove or update one (matched by URL), or replace the profile. */
  changes: {
    memberId: string
    url: string
    action: 'add' | 'remove' | 'update' | 'replace'
    name?: string
    newUrl?: string
    data?: RawMember & RawProject
  }[]
}

const same = (a?: string, b?: string) => urlKey(a ?? '') === urlKey(b ?? '')

export function merge(base: RawFile, add: Additions): RawFile {
  const members: RawMember[] = [...(base.members ?? []), ...add.people].map((m) => ({
    ...m,
    projects: [...(m.projects ?? [])],
  }))
  for (const c of add.changes) {
    const m = members.find((x) => x.id === c.memberId)
    if (!m?.projects) continue
    if (c.action === 'add' && c.data) {
      const { name, url, logo } = c.data
      // One project per link and builder.
      if (!m.projects.some((p) => same(p.url, url))) m.projects.push({ name, url, logo })
    } else if (c.action === 'remove') m.projects = m.projects.filter((p) => !same(p.url, c.url))
    else if (c.action === 'update') {
      m.projects = m.projects.map((p) => (same(p.url, c.url) ? { ...p, name: c.name, url: c.newUrl, logo: undefined } : p))
    } else if (c.action === 'replace' && c.data) {
      // A new X account means the stored picture belongs to the old one.
      if (c.data.x !== m.x) m.avatar = undefined
      Object.assign(m, { name: c.data.name, x: c.data.x, arcHouse: c.data.arcHouse, projects: c.data.projects ?? [] })
    }
  }
  if (add.order) {
    const place = new Map(add.order.map((id, i) => [id, i]))
    const at = (m: RawMember) => place.get(m.id ?? '') ?? Infinity
    members.sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)))
  }
  return { ...base, members, links: add.links }
}
