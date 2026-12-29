import { useState } from 'react'
import { Star } from 'lucide-react'
import { showPoints, type Member } from '@/data/types'
import { initialsOf, tileColor } from '@/lib/favicon'
import { circleSize, LABEL_H, nameFont, ownerFont, rimSize, starMetrics } from './bubbleMetrics'

interface Props {
  member: Member
  /** Outer cell diameter (bubble + label). */
  cell: number
  compact?: boolean
  dead?: boolean
}

/** Arc House Architect badge: one star per tier, along the lower arc of the circle. */
function TierStars({ tier, d }: { tier: number; d: number }) {
  if (tier < 1) return null
  const { size, radius } = starMetrics(d)
  // Wider apart on small circles so neighbouring stars do not cover each other.
  const step = (Math.asin(Math.min(1, (size * 0.85) / (2 * radius))) * 360) / Math.PI
  const start = 90 - (step * (tier - 1)) / 2
  const r = d / 2

  return (
    <>
      {Array.from({ length: tier }, (_, i) => {
        const angle = ((start + step * i) * Math.PI) / 180
        return (
          <Star
            key={i}
            aria-hidden="true"
            size={size}
            strokeWidth={2}
            className="absolute z-10 fill-[#ffc531] text-white drop-shadow-[0_2px_3px_rgba(45,105,195,0.45)]"
            style={{ left: r + radius * Math.cos(angle) - size / 2, top: r + radius * Math.sin(angle) - size / 2 }}
          />
        )
      })}
    </>
  )
}

export default function MemberBubble({ member, cell, compact = false, dead = false }: Props) {
  const d = circleSize(cell, compact)
  const [broken, setBroken] = useState(false)
  const showImage = Boolean(member.avatar) && !broken

  return (
    <div className="flex flex-col items-center" style={{ width: cell }}>
      <div className="relative" style={{ width: d, height: d }}>
        <div className={`soap h-full w-full ${dead ? 'soap-dead' : ''}`} style={{ padding: rimSize(d) }}>
          <div className="h-full w-full overflow-hidden rounded-full" style={{ background: tileColor(member.id) }}>
          {showImage ? (
            <img
              src={member.avatar}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setBroken(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span
              className="display flex h-full w-full items-center justify-center font-bold text-arc-ink"
              style={{ fontSize: Math.round(d * 0.34) }}
            >
              {initialsOf(member.name)}
            </span>
          )}
          </div>
        </div>
        <TierStars tier={member.tier} d={d} />
      </div>
      {compact ? (
        <span className="mt-1 block w-full truncate px-0.5 text-center font-bold text-arc-ink" style={{ fontSize: nameFont(cell), lineHeight: 1.3 }}>
          {member.name}
        </span>
      ) : (
        <span className="mt-1.5 block w-full px-1 text-center leading-tight" style={{ height: LABEL_H - 6 }}>
          <span className="block truncate font-bold text-arc-ink" style={{ fontSize: nameFont(cell) }}>
            {member.name}
          </span>
          <span className="block truncate font-semibold tabular-nums text-arc-subtle" style={{ fontSize: ownerFont(cell) }}>
            {member.points === undefined ? null : showPoints(member.points)}
          </span>
        </span>
      )}
    </div>
  )
}
