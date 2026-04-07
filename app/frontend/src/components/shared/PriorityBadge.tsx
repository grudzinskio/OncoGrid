import { PRIORITY_COLORS, type Priority } from '../../theme'

const LABELS: Record<Priority, string> = {
  HIGH_PRIORITY: 'HIGH PRIORITY',
  DEMOGRAPHIC_GAP: 'DEMO GAP',
  VOLUME_ONLY: 'VOLUME',
  STANDARD: 'STANDARD',
}

interface PriorityBadgeProps {
  priority: string
}

export default function PriorityBadge({ priority }: PriorityBadgeProps) {
  const color = PRIORITY_COLORS[priority as Priority] ?? PRIORITY_COLORS.STANDARD
  const label = LABELS[priority as Priority] ?? priority.replaceAll('_', ' ')

  return (
    <span
      className="text-[10px] font-bold px-2 py-0.5 rounded text-white tracking-wide whitespace-nowrap"
      style={{ backgroundColor: color }}
    >
      {label}
    </span>
  )
}
