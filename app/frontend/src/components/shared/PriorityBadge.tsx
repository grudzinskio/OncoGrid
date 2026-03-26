import { PRIORITY_COLORS, type Priority } from '../../theme'

const LABELS: Record<Priority, string> = {
  HIGH_PRIORITY: 'HIGH',
  DEMOGRAPHIC_GAP: 'DEMO GAP',
  VOLUME_ONLY: 'VOLUME',
  STANDARD: 'STANDARD',
}

interface PriorityBadgeProps {
  priority: string
}

export default function PriorityBadge({ priority }: PriorityBadgeProps) {
  const color = PRIORITY_COLORS[priority as Priority] ?? PRIORITY_COLORS.STANDARD
  const label = LABELS[priority as Priority] ?? priority

  return (
    <span
      className="text-xs font-semibold px-2 py-0.5 text-white"
      style={{ backgroundColor: color }}
    >
      {label}
    </span>
  )
}
