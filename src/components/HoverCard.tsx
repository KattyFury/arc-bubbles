import { useLayoutEffect, useRef, useState } from 'react'
import { ExternalLink, Link2, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import { ownerNames, showDate, showPoints, type BoardItem, type Member, type Project } from '@/data/types'
import { deepLink } from '@/lib/deepLink'
import DeadMark from './DeadMark'
import { domainOf, faviconUrl, initialsOf, safeHref, tileColor } from '@/lib/favicon'

interface Props {
  item: BoardItem
  rect: DOMRect
  pinned: boolean
  onHoverIn: () => void
  onHoverOut: () => void
  onClose: () => void
  onEdit: (member: Member) => void
  /** Suggest a new address for a dead link. */
  onNewLink: (project: Project) => void
}

const CARD_W = 300
const GAP = 4
const EDGE = 12

/** Arc House numbers: Architect tier as stars, then points. */
function ArcHouseStats({ member }: { member: Member }) {
  if (member.tier < 1 && member.points === undefined) return null
  return (
    <p className="truncate text-xs text-arc-subtle tabular-nums">
      {member.tier > 0 ? (
        <>
          Architect{' '}
          <span role="img" aria-label={`${member.tier} sao`} className="text-[#ffc531]">
            {'★'.repeat(member.tier)}
          </span>
        </>
      ) : null}
      {member.tier > 0 && member.points !== undefined ? ' · ' : null}
      {member.points !== undefined ? showPoints(member.points) : null}
    </p>
  )
}

function SmallAvatar({ member }: { member: Member }) {
  const [broken, setBroken] = useState(false)
  return member.avatar && !broken ? (
    <img
      src={member.avatar}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="h-10 w-10 shrink-0 rounded-full object-cover"
    />
  ) : (
    <span
      className="display flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
      style={{ background: tileColor(member.id) }}
    >
      {initialsOf(member.name)}
    </span>
  )
}

function ProjectIcon({ url, logo, name }: { url: string; logo?: string; name: string }) {
  const sources = [logo, faviconUrl(url)].filter((s): s is string => Boolean(s))
  const [i, setI] = useState(0)
  return sources[i] ? (
    <img
      src={sources[i]}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setI((n) => n + 1)}
      className="h-10 w-10 shrink-0 rounded-full bg-[#eef6ff] object-contain p-2"
    />
  ) : (
    <span className="display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-arc-surface text-sm font-bold">
      {initialsOf(name)}
    </span>
  )
}

function LinkRow({ name, project, onNewLink }: { name: string; project: Project; onNewLink: (project: Project) => void }) {
  const { url } = project
  const dead = project.linkStatus === 'dead'
  const href = safeHref(url)
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-arc-ink">
          <span className="truncate">{name}</span>
          {dead ? <DeadMark /> : null}
        </span>
        <span className="block truncate text-[11px] text-arc-subtle">{domainOf(url) || url}</span>
        {dead ? <span className="block text-[11px] text-[#c62f45]">Link không mở được</span> : null}
      </span>
      {href ? <ExternalLink size={14} className="shrink-0 text-arc-subtle" aria-hidden="true" /> : null}
    </>
  )
  const row = href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#eef6ff] px-3 py-2 transition-colors hover:bg-[#dcebff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1e6df7]"
    >
      {content}
    </a>
  ) : (
    <div className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#eef6ff] px-3 py-2">{content}</div>
  )
  if (!dead) return row
  return (
    <>
      {row}
      <button
        type="button"
        onClick={() => onNewLink(project)}
        className="min-h-[44px] rounded-xl border-2 border-arc-accent bg-white text-[13px] font-bold text-arc-accent"
      >
        Báo link mới
      </button>
    </>
  )
}

export default function HoverCard({ item, rect, pinned, onHoverIn, onHoverOut, onClose, onEdit, onNewLink }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const sheet = typeof window !== 'undefined' && window.innerWidth < 640
  const { member, project } = item
  const owners = [member, ...(item.coOwners ?? [])]
  const checkedAt = (project ?? member.projects.find((p) => p.linkCheckedAt))?.linkCheckedAt
  const pointDates = [...new Set(owners.filter((m) => m.points !== undefined && m.pointsUpdatedAt).map((m) => showDate(m.pointsUpdatedAt!)))]
  const sources = [
    pointDates.length > 0 ? `Point Arc House ngày ${pointDates.join(', ')}` : null,
    checkedAt ? `Link kiểm tra ${showDate(checkedAt)}` : null,
  ].filter(Boolean)

  const copyLink = () =>
    navigator.clipboard.writeText(deepLink(item)).then(
      () => toast.success('Đã chép link.'),
      () => toast.error('Không chép được link.'),
    )

  useLayoutEffect(() => {
    if (sheet) return
    const el = ref.current
    if (!el) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const h = el.offsetHeight
    let left = rect.right + GAP
    if (left + CARD_W > vw - EDGE) left = rect.left - CARD_W - GAP
    if (left < EDGE) left = Math.min(Math.max(rect.left + rect.width / 2 - CARD_W / 2, EDGE), vw - CARD_W - EDGE)
    let top = rect.top + rect.height / 2 - h / 2
    top = Math.min(Math.max(top, EDGE), vh - h - EDGE)
    setPos({ left, top })
  }, [rect, sheet, item.key])

  const style = sheet
    ? { left: EDGE, right: EDGE, bottom: EDGE }
    : { left: pos?.left ?? 0, top: pos?.top ?? 0, width: CARD_W, visibility: pos ? ('visible' as const) : ('hidden' as const) }

  return (
    <div
      ref={ref}
      data-hovercard
      role="dialog"
      aria-label={project ? project.name : member.name}
      onPointerEnter={onHoverIn}
      onPointerLeave={onHoverOut}
      className="card-in fixed z-40 max-h-[70dvh] overflow-y-auto rounded-2xl border-2 border-white bg-white/95 p-4 shadow-[0_20px_50px_rgba(45,105,195,0.28)] backdrop-blur-xl"
      style={style}
    >
      {pinned ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full text-arc-subtle hover:bg-[#dcebff] hover:text-arc-ink"
        >
          <X size={16} />
        </button>
      ) : null}

      {project ? (
        <>
          <div className="flex items-center gap-3 pr-8">
            <ProjectIcon url={project.url} logo={project.logo} name={project.name} />
            <div className="min-w-0">
              <p className="display truncate text-base font-semibold text-balance">{project.name}</p>
              <p className="truncate text-xs text-arc-subtle">Dự án của {ownerNames(item)}</p>
            </div>
          </div>
          {project.about ? <p className="mt-3 text-pretty text-[13px] leading-snug text-arc-ink/85">{project.about}</p> : null}
          <div className="mt-3 grid gap-1.5">
            <LinkRow name="Mở website" project={project} onNewLink={onNewLink} />
          </div>
          {owners.map((m, i) => (
            <div key={m.id} className={`flex items-start gap-2.5 ${i === 0 ? 'mt-3 border-t border-[#d5e6ff] pt-3' : 'mt-2'}`}>
              <SmallAvatar member={m} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium">{m.name}</p>
                <ArcHouseStats member={m} />
                {m.bio ? <p className="text-pretty text-xs leading-snug text-arc-subtle">{m.bio}</p> : null}
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 pr-8">
            <SmallAvatar member={member} />
            <div className="min-w-0">
              <p className="display truncate text-base font-semibold">{member.name}</p>
              <p className="text-xs text-arc-subtle">
                {member.projects.length === 0
                  ? 'Chưa có dự án'
                  : `${member.projects.length} dự án`}
              </p>
              <ArcHouseStats member={member} />
            </div>
          </div>
          {member.bio ? <p className="mt-3 text-pretty text-[13px] leading-snug text-arc-ink/85">{member.bio}</p> : null}
          {member.projects.length > 0 ? (
            <div className="mt-3 grid gap-1.5">
              {member.projects.map((p) => (
                <LinkRow key={p.id} name={p.name} project={p} onNewLink={onNewLink} />
              ))}
            </div>
          ) : null}
        </>
      )}

      {member.tags.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {member.tags.map((t) => (
            <span key={t} className="rounded-full bg-[#dcebff] px-2.5 py-1 text-[11px] text-arc-ink/80">
              {t}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-x-3">
        {member.arcHouse && safeHref(member.arcHouse) ? (
          <a
            href={safeHref(member.arcHouse)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-arc-accent hover:text-[#1553c4]"
          >
            Hồ sơ Arc House <ExternalLink size={12} aria-hidden="true" />
          </a>
        ) : null}
        {member.x && safeHref(member.x) ? (
          <a
            href={safeHref(member.x)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-arc-accent hover:text-[#1553c4]"
          >
            Hồ sơ X <ExternalLink size={12} aria-hidden="true" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => void copyLink()}
          aria-label="Chép link"
          title="Chép link"
          className="ml-auto inline-flex min-h-[44px] min-w-[32px] items-center justify-center rounded-lg text-arc-subtle"
        >
          <Link2 size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onEdit(member)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-arc-subtle"
        >
          <Pencil size={12} aria-hidden="true" /> Sửa
        </button>
      </div>
      {sources.length > 0 ? <p className="text-[11px] leading-snug text-arc-subtle">{sources.join(' · ')}</p> : null}
    </div>
  )
}
