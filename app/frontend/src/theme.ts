export const PRIORITY_COLORS = {
  HIGH_PRIORITY: '#dc2626',
  DEMOGRAPHIC_GAP: '#ea580c',
  VOLUME_ONLY: '#ca8a04',
  STANDARD: '#334155',
} as const

export type Priority = keyof typeof PRIORITY_COLORS

export const NAV_BG = '#0f172a'
export const ACCENT = '#dc2626'
export const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
export const MAP_STYLE_LIGHT = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'

export const PRIORITY_ORDER: Record<Priority, number> = {
  HIGH_PRIORITY: 0,
  DEMOGRAPHIC_GAP: 1,
  VOLUME_ONLY: 2,
  STANDARD: 3,
}

export function priorityFillColor(priority: string, opacity = 0.7): [number, number, number, number] {
  const hex = PRIORITY_COLORS[priority as Priority] ?? PRIORITY_COLORS.STANDARD
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return [r, g, b, Math.round(opacity * 255)]
}
