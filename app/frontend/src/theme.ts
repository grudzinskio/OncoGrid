export const PRIORITY_COLORS = {
  HIGH_PRIORITY: '#dc2626',
  DEMOGRAPHIC_GAP: '#f97316',
  VOLUME_ONLY: '#eab308',
  STANDARD: '#1e3a5f',
} as const

export type Priority = keyof typeof PRIORITY_COLORS

export const NAV_BG = '#08101f'
export const ACCENT = '#dc2626'
export const DATA_ACCENT = '#0ea5e9'  // sky-500 — used for data/non-alert accents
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
