export default function ChangeBadge({ changePct }) {
  if (changePct === null || changePct === undefined || Number.isNaN(Number(changePct))) {
    return (
      <span className="tabular-nums text-[#505050]" aria-label="No 4-week change data">
        —
      </span>
    )
  }

  const value = Number(changePct)
  const formatted = `${Math.abs(value).toFixed(1)}%`

  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-1 tabular-nums text-[#1E6B45] whitespace-nowrap">
        <span aria-hidden="true">↑</span>
        <span>{formatted}</span>
      </span>
    )
  }

  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-1 tabular-nums text-[#B42318] whitespace-nowrap">
        <span aria-hidden="true">↓</span>
        <span>{formatted}</span>
      </span>
    )
  }

  return (
    <span className="tabular-nums text-[#505050] whitespace-nowrap">
      0.0%
    </span>
  )
}

