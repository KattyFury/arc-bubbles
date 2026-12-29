import { useState } from 'react'
import type { Project } from '@/data/types'
import { faviconUrl, initialsOf, tileColor } from '@/lib/favicon'
import DeadMark from './DeadMark'
import { circleSize, LABEL_H, nameFont, ownerFont, rimSize } from './bubbleMetrics'

interface Props {
  project: Project
  /** Builder names, shown under the project name. */
  owner: string
  cell: number
  compact?: boolean
}

export default function ProjectBubble({ project, owner, cell, compact = false }: Props) {
  const d = circleSize(cell, compact)
  const sources = [project.logo, faviconUrl(project.url)].filter((s): s is string => Boolean(s))
  const [index, setIndex] = useState(0)
  const src = sources[index]
  const isLogo = index === 0 && Boolean(project.logo)
  const dead = project.linkStatus === 'dead'

  return (
    <div className="flex flex-col items-center" style={{ width: cell }}>
      <div className={`soap relative ${dead ? 'soap-dead' : ''}`} style={{ width: d, height: d, padding: rimSize(d) }}>
        {compact && dead ? <DeadMark className="absolute right-0 top-0 z-10 ring-2 ring-white" /> : null}
        <div
          className="flex h-full w-full items-center justify-center overflow-hidden rounded-full"
          style={{ background: src ? '#ffffff' : tileColor(project.id) }}
        >
        {src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setIndex((i) => i + 1)}
            className={isLogo ? 'h-full w-full object-cover' : 'object-contain'}
            style={isLogo ? undefined : { width: d * 0.5, height: d * 0.5 }}
          />
        ) : (
          <span
            className="display font-bold text-arc-ink"
            style={{ fontSize: Math.round(d * 0.36) }}
          >
            {initialsOf(project.name)}
          </span>
        )}
        </div>
      </div>
      {compact ? (
        <span className="mt-1 block w-full truncate px-0.5 text-center font-bold text-arc-ink" style={{ fontSize: nameFont(cell), lineHeight: 1.3 }}>
          {project.name}
        </span>
      ) : (
        <span className="mt-1.5 block w-full px-1 text-center leading-tight" style={{ height: LABEL_H - 6 }}>
          <span className="flex items-center justify-center gap-1 font-bold text-arc-ink" style={{ fontSize: nameFont(cell) }}>
            <span className="truncate">{project.name}</span>
            {dead ? <DeadMark size={nameFont(cell)} /> : null}
          </span>
          <span className="block truncate font-semibold text-arc-subtle" style={{ fontSize: ownerFont(cell) }}>
            {owner}
          </span>
        </span>
      )}
    </div>
  )
}
