import { PRIORITY_COLORS, type Priority } from '../../theme'

const LABELS: Record<Priority, string> = {
  HIGH_PRIORITY: 'HIGH PRIORITY',
  DEMOGRAPHIC_GAP: 'DEMO GAP',
  VOLUME_ONLY: 'VOLUME',
  STANDARD: 'STANDARD',
}

const COMPACT_LABELS: Record<Priority, string> = {
  HIGH_PRIORITY: 'HIGH',
  DEMOGRAPHIC_GAP: 'GAP',
  VOLUME_ONLY: 'VOL',
  STANDARD: 'STD',
}

interface PriorityBadgeProps {
  priority: string
  compact?: boolean
}

export default function PriorityBadge({ priority, compact = false }: PriorityBadgeProps) {
  const color = PRIORITY_COLORS[priority as Priority] ?? PRIORITY_COLORS.STANDARD
  const label = compact
    ? (COMPACT_LABELS[priority as Priority] ?? priority.replace(/_/g, ' ').slice(0, 4))
    : (LABELS[priority as Priority] ?? priority.replace(/_/g, ' '))

  return (
    <span
      className={`inline-flex items-center font-bold text-white tracking-wide whitespace-nowrap rounded ${
        compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
      }`}
      style={{ backgroundColor: color }}
    >
      {label}
    </span>
  )
}
