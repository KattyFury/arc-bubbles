import { useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { Project } from '@/data/types'
import { domainOf, safeHref } from '@/lib/favicon'

/** New address for a project whose link is dead. Goes to /admin, on the board once approved. */
export default function LinkDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!safeHref(url) || !domainOf(url).includes('.')) return setError('Nhập link hợp lệ.')
    setState('sending')
    setError('')
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'link', memberId: project.ownerId, oldUrl: project.url, url }),
    }).catch(() => null)
    if (res?.ok) return setState('sent')
    if (res?.status === 409) setError('Link này đã có trên bảng hoặc đang chờ duyệt.')
    else setError(res?.status === 429 ? 'Bạn đã gửi nhiều lần. Thử lại sau 1 giờ.' : 'Không gửi được. Thử lại sau.')
    setState('idle')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#16335f]/30 backdrop-blur-sm sm:items-center sm:p-6"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Link mới của ${project.name}`}
        className="card-in w-full max-w-md rounded-t-3xl border-2 border-white bg-[#f7fbff] p-5 shadow-[0_20px_50px_rgba(45,105,195,0.28)] sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="display min-w-0 truncate text-xl font-semibold">Link mới của {project.name}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-arc-subtle hover:bg-[#dcebff] hover:text-arc-ink"
          >
            <X size={18} />
          </button>
        </div>
        {state === 'sent' ? (
          <p role="status" className="text-sm text-arc-ink">
            Đã gửi. Admin duyệt xong sẽ hiện trên bảng.
          </p>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="grid gap-3.5" noValidate>
            <p className="truncate text-xs text-arc-subtle">Link cũ: {domainOf(project.url) || project.url}</p>
            <input
              autoFocus
              aria-label="Link mới"
              className="h-11 w-full rounded-xl border-2 border-[#c4dcff] bg-white px-3 text-sm text-arc-ink focus:border-[#1e6df7] focus:outline-none"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://"
            />
            {error ? (
              <p role="alert" className="text-xs text-[#c62f45]">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={state === 'sending'}
              className="mt-1 h-12 rounded-full puff border-2 border-arc-accent bg-arc-surface text-sm font-extrabold text-arc-ink"
            >
              {state === 'sending' ? 'Đang gửi…' : 'Gửi admin duyệt'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
