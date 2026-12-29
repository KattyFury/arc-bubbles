/** Red "!" beside a project whose link no longer opens. */
export default function DeadMark({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label="Link không mở được"
      title="Link không mở được"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#c62f45] font-extrabold leading-none text-white ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.75) }}
    >
      !
    </span>
  )
}
