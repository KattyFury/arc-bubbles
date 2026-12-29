import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import BubbleBoard from '@/components/BubbleBoard'
import HoverCard from '@/components/HoverCard'
import ModeSwitch from '@/components/ModeSwitch'
import Toolbar from '@/components/Toolbar'
import AddDialog from '@/components/AddDialog'
import EditDialog from '@/components/EditDialog'
import LinkDialog from '@/components/LinkDialog'
import { ArrowDownWideNarrow, Camera, FileText, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { exportBoard } from '@/lib/exportBoard'
import { exportDocx } from '@/lib/exportDocx'
import { deepLink, keyFromAddress } from '@/lib/deepLink'
import { useRoster } from '@/data/useRoster'
import {
  COMMUNITY,
  IS_SAMPLE,
  ORDERS,
  buildItems,
  matchesQuery,
  orderItems,
  type BoardItem,
  type Member,
  type Order,
  type Project,
  type ViewMode,
} from '@/data/types'

const CLOSE_DELAY_MS = 260
/** Mouse must rest on a bubble this long before its card opens, the same for every bubble (Hiếu 2026-12-08: 0.7 s). Clicks open at once. */
const OPEN_DELAY_MS = 700

interface Active {
  item: BoardItem
  rect: DOMRect
  pinned: boolean
}

export default function App() {
  const [wanted, setWanted] = useState(keyFromAddress)
  const [mode, setMode] = useState<ViewMode>(wanted?.startsWith('p:') ? 'projects' : 'people')
  const [order, setOrder] = useState<Order>('high')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [active, setActive] = useState<Active | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Member | null>(null)
  const [moving, setMoving] = useState<Project | null>(null)
  const [exporting, setExporting] = useState(false)
  const roster = useRoster()
  const { builders, loaded } = roster
  const projectCount = useMemo(() => buildItems(builders, 'projects').length, [builders])
  const allTags = useMemo(() => [...new Set(builders.flatMap((m) => m.tags))].sort(), [builders])
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const switchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const all = useMemo(() => buildItems(builders, mode), [builders, mode])
  const visible = useMemo(
    () =>
      orderItems(
        all.filter((item) => matchesQuery(item, query) && (tag === null || item.member.tags.includes(tag))),
        order,
      ),
    [all, query, tag, order],
  )

  const shown = active && visible.some((v) => v.key === active.item.key) ? active : null

  const exportPicture = async () => {
    setExporting(true)
    try {
      await exportBoard(
        visible,
        `Builder ${COMMUNITY}`,
        `${builders.length} builder · ${projectCount} dự án · avnb.0xhieu.xyz`,
      )
    } catch {
      toast.error('Không xuất được ảnh.')
    } finally {
      setExporting(false)
    }
  }

  const activeRef = useRef<Active | null>(null)
  useEffect(() => {
    activeRef.current = active
  }, [active])

  const pendingKey = useRef<string | null>(null)
  const cancelClose = useCallback(() => {
    clearTimeout(closeTimer.current)
    clearTimeout(switchTimer.current)
    pendingKey.current = null
  }, [])
  const closeEdit = useCallback(() => setEditing(null), [])
  const closeMove = useCallback(() => setMoving(null), [])
  const close = useCallback(() => {
    cancelClose()
    setActive(null)
  }, [cancelClose])

  const handleEnter = useCallback(
    (item: BoardItem, rect: DOMRect) => {
      const current = activeRef.current
      // A pinned card stays until it is closed.
      if (current?.pinned && current.item.key !== item.key) return
      // Back on the bubble whose card is open, or (floating bubbles slip out from under a
      // still mouse) back on the one still counting down: keep it, do not restart the delay.
      if (current?.item.key === item.key || pendingKey.current === item.key) {
        clearTimeout(closeTimer.current)
        return
      }
      // Any other bubble waits the full delay, card open or not. An open card closes on its own
      // leave timer, so moving onto it from its bubble still keeps it.
      const show = () => {
        pendingKey.current = null
        setActive({ item, rect, pinned: false })
      }
      clearTimeout(switchTimer.current)
      pendingKey.current = item.key
      switchTimer.current = setTimeout(show, OPEN_DELAY_MS)
    },
    [],
  )

  const handleLeave = useCallback(() => {
    clearTimeout(closeTimer.current)
    const left = pendingKey.current
    // A short slip off the bubble does not cancel a pending open; a real leave does,
    // unless another bubble has started its own countdown since.
    closeTimer.current = setTimeout(() => {
      if (pendingKey.current === left) {
        clearTimeout(switchTimer.current)
        pendingKey.current = null
      }
      setActive((prev) => (prev?.pinned ? prev : null))
    }, CLOSE_DELAY_MS)
  }, [])

  const handleSelect = useCallback(
    (item: BoardItem, rect: DOMRect) => {
      cancelClose()
      setActive((prev) => (prev?.pinned && prev.item.key === item.key ? null : { item, rect, pinned: true }))
    },
    [cancelClose],
  )

  // Opened from a shared link: show that card once everyone is on the board and the bubbles are in place.
  useEffect(() => {
    if (!wanted || !loaded) return
    const timer = setTimeout(() => {
      const item = all.find((v) => v.key === wanted)
      const el = document.querySelector(`[data-key="${CSS.escape(wanted)}"]`)
      if (item && el) setActive({ item, rect: el.getBoundingClientRect(), pinned: true })
      setWanted(null)
    }, 500)
    return () => clearTimeout(timer)
  }, [wanted, loaded, all])

  // The address bar follows the pinned card, so it can be shared too.
  useEffect(() => {
    if (!wanted) history.replaceState(null, '', shown?.pinned ? deepLink(shown.item) : '/')
  }, [wanted, shown])

  // Close the card on Escape and on outside press.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (!target?.closest('[data-hovercard],[data-bubble]')) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [close])

  return (
    <div className="flex h-dvh flex-col">
      <Toolbar
        leading={
          <div className="flex min-w-0 flex-col">
            <h1 className="display text-xl font-extrabold leading-tight lg:text-2xl">
              Builder <span className="text-arc-accent">{COMMUNITY}</span>
            </h1>
            <p aria-live="polite" className="text-xs font-semibold leading-tight text-arc-subtle tabular-nums">
              {query.trim() || tag !== null || visible.length !== all.length
                ? `${visible.length} kết quả`
                : `${builders.length} builder · ${projectCount} dự án`}
            </p>
          </div>
        }
        query={query}
        onQuery={setQuery}
        tags={allTags}
        activeTag={tag}
        onTag={setTag}
      />

      <main className="relative mt-2 flex min-h-0 flex-1 flex-col">
        <BubbleBoard
          items={visible}
          total={all.length}
          paused={shown !== null}
          activeKey={shown?.item.key ?? null}
          onEnter={handleEnter}
          onLeave={handleLeave}
          onSelect={handleSelect}
        />
        {visible.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="text-sm text-arc-subtle text-pretty">
              {all.length === 0
                ? 'Chưa có builder nào. Bấm + để thêm người đầu tiên.'
                : 'Không có kết quả nào khớp bộ lọc.'}
            </p>
          </div>
        ) : null}
        {shown ? (
          <HoverCard
            item={shown.item}
            rect={shown.rect}
            pinned={shown.pinned}
            onHoverIn={cancelClose}
            onHoverOut={handleLeave}
            onClose={close}
            onEdit={(member) => {
              close()
              setEditing(member)
            }}
            onNewLink={(project) => {
              close()
              setMoving(project)
            }}
          />
        ) : null}
      </main>

      <footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 px-3 pb-3 pt-1 sm:gap-4 sm:px-8">
        <div className="flex">
          <ModeSwitch
            mode={mode}
            onMode={(m) => {
              close()
              setMode(m)
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            close()
            setAdding(true)
          }}
          aria-label="Thêm builder hoặc dự án"
          className="puff mb-1 flex h-14 w-14 items-center justify-center gap-2 rounded-full bg-arc-accent text-lg font-extrabold text-white sm:w-auto sm:px-8"
        >
          <Plus size={28} strokeWidth={3} aria-hidden="true" />
          <span className="hidden sm:inline">Thêm builder</span>
        </button>
        <div className="flex min-w-0 items-center justify-end gap-0.5 sm:gap-3">
          <p className="hidden min-w-0 truncate text-[11px] text-arc-subtle lg:block">
            {mode === 'people' ? (
              <>
                <span className="text-[#ffc531]">★</span> Cấp Architect trên Arc House, tối đa 3 sao.{' '}
              </>
            ) : null}
            {IS_SAMPLE ? 'Đang hiện dữ liệu mẫu.' : ''}
          </p>
          <label
            title="Sắp xếp theo point"
            className={`soft relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-arc-ink focus-within:border-[#1e6df7] ${
              order === 'high' ? 'border-white bg-white/80' : 'border-arc-accent bg-arc-surface'
            }`}
          >
            <ArrowDownWideNarrow size={18} aria-hidden="true" />
            <select
              aria-label="Sắp xếp theo point"
              value={order}
              onChange={(e) => {
                close()
                setOrder(e.target.value as Order)
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {ORDERS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void exportPicture()}
            disabled={exporting || visible.length === 0}
            aria-label="Xuất ảnh"
            title="Xuất ảnh"
            className="soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white bg-white/80 text-arc-ink disabled:opacity-50"
          >
            <Camera size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() =>
              exportDocx(
                orderItems(buildItems(builders, 'people'), 'high').map((item) => item.member),
                `Builder ${COMMUNITY}`,
                `${builders.length} builder · ${projectCount} dự án · ${new Date().toLocaleDateString('vi-VN')}`,
              )
            }
            disabled={builders.length === 0}
            aria-label="Xuất dữ liệu"
            title="Xuất dữ liệu"
            className="soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white bg-white/80 text-arc-ink disabled:opacity-50"
          >
            <FileText size={18} aria-hidden="true" />
          </button>
        </div>
      </footer>

      {editing ? <EditDialog member={editing} onClose={closeEdit} /> : null}
      {moving ? <LinkDialog project={moving} onClose={closeMove} /> : null}
      {adding ? <AddDialog roster={roster} onClose={() => setAdding(false)} /> : null}
    </div>
  )
}
