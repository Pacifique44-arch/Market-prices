const SOURCE_LABELS = {
  sample: 'sample',
  agent: 'agent, verified',
  imported: 'imported',
  farmer: 'farmer, reviewed',
}

export default function SourceChip({ source }) {
  const key = typeof source === 'string' ? source.trim().toLowerCase() : ''
  const label = SOURCE_LABELS[key] || source || '—'

  return <span className="chip-neutral">{label}</span>
}

