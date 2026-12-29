// A link that opens one card: /?builder=<member id> or /?project=<site address>.
import type { BoardItem } from '@/data/types'

/** The item's address on this site. Item keys are `m:<member id>` and `p:<url key>`. */
export function deepLink(item: BoardItem): string {
  const url = new URL('/', location.origin)
  url.searchParams.set(item.project ? 'project' : 'builder', item.key.slice(2))
  return url.href
}

/** Item key asked for by the page address. */
export function keyFromAddress(): string | null {
  const params = new URLSearchParams(location.search)
  const builder = params.get('builder')
  const project = params.get('project')
  return builder ? `m:${builder}` : project ? `p:${project}` : null
}
