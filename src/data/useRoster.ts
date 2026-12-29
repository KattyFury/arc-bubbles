import { useCallback, useEffect, useMemo, useState } from 'react'
import { merge, type Additions } from './merge'
import { BASE_FILE, parseMembers, type Member, type RawMember, type RawProject } from './types'

const EMPTY: Additions = { people: [], changes: [] }

export type SubmitResult = 'ok' | 'too_many' | 'duplicate' | 'error'

export interface Roster {
  /** Everyone on the board, including members who have no project yet. */
  builders: Member[]
  /** The approved additions have arrived (or failed to). */
  loaded: boolean
  /** Sends a new person to /admin; it shows on the board once approved. */
  submitPerson: (person: Omit<RawMember, 'id'>) => Promise<SubmitResult>
  submitProject: (memberId: string, project: RawProject) => Promise<SubmitResult>
  /** Fetch approved additions and admin edits again. */
  reload: () => void
}

async function submit(body: unknown): Promise<SubmitResult> {
  const res = await fetch('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (res?.ok) return 'ok'
  if (res?.status === 409) return 'duplicate'
  return res?.status === 429 ? 'too_many' : 'error'
}

export function useRoster(): Roster {
  const [additions, setAdditions] = useState<Additions>(EMPTY)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(() => {
    fetch('/api/additions')
      .then((r) => (r.ok ? (r.json() as Promise<Additions>) : EMPTY))
      .then(setAdditions)
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    // Left over from when additions were kept in the visitor's browser.
    localStorage.removeItem('arcvn.additions.v1')
    reload()
  }, [reload])

  const merged = useMemo(() => merge(BASE_FILE, additions), [additions])
  const builders = useMemo(() => parseMembers(merged), [merged])

  const submitPerson = useCallback((person: Omit<RawMember, 'id'>) => submit({ kind: 'person', person }), [])
  const submitProject = useCallback(
    (memberId: string, project: RawProject) => submit({ kind: 'project', memberId, project }),
    [],
  )

  return { builders, loaded, submitPerson, submitProject, reload }
}
