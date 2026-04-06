import { useEffect, useState, useCallback } from 'react'
import MapGL from 'react-map-gl/maplibre'
import { DeckGL } from '@deck.gl/react'
import { GeoJsonLayer } from '@deck.gl/layers'
import type { PickingInfo } from '@deck.gl/core'
import * as topojson from 'topojson-client'
import type { GeometryObject, Topology } from 'topojson-specification'
import type { Feature, FeatureCollection } from 'geojson'

import { MAP_STYLE, MAP_STYLE_LIGHT } from '../theme'
import { fetchAllStatesOverview, type StateSummary } from '../api/overview'

const US_TOPOJSON_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json'

const FIPS_TO_STATE: Record<string, string> = {
  '01': 'Alabama', '02': 'Alaska', '04': 'Arizona', '05': 'Arkansas',
  '06': 'California', '08': 'Colorado', '09': 'Connecticut', '10': 'Delaware',
  '11': 'District of Columbia', '12': 'Florida', '13': 'Georgia', '15': 'Hawaii',
  '16': 'Idaho', '17': 'Illinois', '18': 'Indiana', '19': 'Iowa',
  '20': 'Kansas', '21': 'Kentucky', '22': 'Louisiana', '23': 'Maine',
  '24': 'Maryland', '25': 'Massachusetts', '26': 'Michigan', '27': 'Minnesota',
  '28': 'Mississippi', '29': 'Missouri', '30': 'Montana', '31': 'Nebraska',
  '32': 'Nevada', '33': 'New Hampshire', '34': 'New Jersey', '35': 'New Mexico',
  '36': 'New York', '37': 'North Carolina', '38': 'North Dakota', '39': 'Ohio',
  '40': 'Oklahoma', '41': 'Oregon', '42': 'Pennsylvania', '44': 'Rhode Island',
  '45': 'South Carolina', '46': 'South Dakota', '47': 'Tennessee', '48': 'Texas',
  '49': 'Utah', '50': 'Vermont', '51': 'Virginia', '53': 'Washington',
  '54': 'West Virginia', '55': 'Wisconsin', '56': 'Wyoming',
}

// Green → Yellow → Red sequential scale for HIGH_PRIORITY cohort density
// #16a34a → #ca8a04 → #dc2626
function hpColor(t: number, opacity = 0.75): [number, number, number, number] {
  const clamped = Math.max(0, Math.min(1, t))
  let r: number, g: number, b: number
  if (clamped < 0.5) {
    const s = clamped * 2
    r = Math.round(22  + (202 - 22)  * s)
    g = Math.round(163 + (138 - 163) * s)
    b = Math.round(74  + (4   - 74)  * s)
  } else {
    const s = (clamped - 0.5) * 2
    r = Math.round(202 + (220 - 202) * s)
    g = Math.round(138 + (38  - 138) * s)
    b = Math.round(4   + (38  - 4)   * s)
  }
  return [r, g, b, Math.round(opacity * 255)]
}

interface TooltipState {
  x: number
  y: number
  stateName: string
  machines: number
  highPriority: number
  worstPriority: string
}

interface USMapProps {
  selectedState: string | null
  onStateClick: (state: string) => void
  theme: 'dark' | 'light'
}

const INITIAL_VIEW = { longitude: -98.5, latitude: 39.5, zoom: 3.5, pitch: 0, bearing: 0 }

export default function USMap({ selectedState, onStateClick, theme }: USMapProps) {
  const isDark = theme === 'dark'
  const [geoData, setGeoData] = useState<FeatureCollection | null>(null)
  const [stateSummaries, setStateSummaries] = useState<globalThis.Map<string, StateSummary>>(new globalThis.Map())
  const [hpRange, setHpRange] = useState<[number, number]>([0, 1])
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const [viewState, setViewState] = useState(INITIAL_VIEW)

  useEffect(() => {
    Promise.all([
      fetch(US_TOPOJSON_URL).then(r => r.json() as Promise<Topology>),
      fetchAllStatesOverview(),
    ]).then(([topology, overview]) => {
      const topo = topology as Topology & { objects: { states: GeometryObject } }
      const geo = topojson.feature(topo, topo.objects.states) as unknown as FeatureCollection
      const features = geo.features.map((f: Feature) => {
        const id = String(f.id ?? '').padStart(2, '0')
        return { ...f, properties: { ...f.properties, stateName: FIPS_TO_STATE[id] ?? '' } }
      })
      setGeoData({ type: 'FeatureCollection', features })

      const summaryMap = new globalThis.Map(overview.states.map(s => [s.state, s]))
      setStateSummaries(summaryMap)

      // Compute range for color scale
      const counts = overview.states.map(s => s.high_priority_count).filter(c => c > 0)
      if (counts.length > 0) {
        setHpRange([Math.min(...counts), Math.max(...counts)])
      }
    }).catch(console.error)
  }, [])

  const normalize = useCallback((count: number) => {
    const [lo, hi] = hpRange
    if (hi === lo) return count > 0 ? 1 : 0
    return (count - lo) / (hi - lo)
  }, [hpRange])

  const handleHover = useCallback((info: PickingInfo) => {
    if (info.object && info.coordinate) {
      const stateName: string = (info.object as Feature).properties?.stateName ?? ''
      const summary = stateSummaries.get(stateName)
      if (stateName && summary) {
        setTooltip({
          x: info.x,
          y: info.y,
          stateName,
          machines: summary.total_machines_needed,
          highPriority: summary.high_priority_count,
          worstPriority: summary.worst_priority,
        })
      } else {
        setTooltip(null)
      }
    } else {
      setTooltip(null)
    }
  }, [stateSummaries])

  const handleClick = useCallback((info: PickingInfo) => {
    if (info.object) {
      const stateName: string = (info.object as Feature).properties?.stateName ?? ''
      if (stateName) {
        onStateClick(stateName)
        setViewState(prev => ({ ...prev, zoom: 5, pitch: 40 }))
      }
    }
  }, [onStateClick])

  const layers = geoData
    ? [
        new GeoJsonLayer({
          id: 'states',
          data: geoData,
          pickable: true,
          stroked: true,
          filled: true,
          lineWidthMinPixels: 1,
          getFillColor: (f: Feature) => {
            const stateName: string = (f as Feature).properties?.stateName ?? ''
            const summary = stateSummaries.get(stateName)
            const count = summary?.high_priority_count ?? 0
            const isHovered = tooltip?.stateName === stateName
            const opacity = isHovered ? 0.95 : 0.75
            // Zero high-risk cohorts = lowest risk on the legend scale (green), not "no data" gray
            if (count === 0) return hpColor(0, opacity)
            return hpColor(normalize(count), opacity)
          },
          getLineColor: (f: Feature) => {
            const stateName: string = (f as Feature).properties?.stateName ?? ''
            return stateName === selectedState ? [255, 255, 255, 255] : [71, 85, 105, 160]
          },
          getLineWidth: (f: Feature) => {
            const stateName: string = (f as Feature).properties?.stateName ?? ''
            return stateName === selectedState ? 2 : 1
          },
          updateTriggers: {
            getFillColor: [stateSummaries, selectedState, tooltip?.stateName, hpRange],
            getLineColor: [selectedState],
            getLineWidth: [selectedState],
          },
          onHover: handleHover,
          onClick: handleClick,
        }),
      ]
    : []

  const [lo, hi] = hpRange

  return (
    <div className="w-full h-full relative">
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: vs }) => setViewState(vs as typeof INITIAL_VIEW)}
        controller
        layers={layers}
        style={{ position: 'absolute', inset: '0' }}
      >
        <MapGL
          mapStyle={isDark ? MAP_STYLE : MAP_STYLE_LIGHT}
          attributionControl={false}
          maplibreLogo={false}
        />
      </DeckGL>

      {/*
        Default MapLibre attribution sits under the DeckGL WebGL layer (states).
        Render attribution here so it stays visible above the map overlay.
      */}
      <div
        className={`pointer-events-auto absolute bottom-3 right-3 z-30 max-w-[min(100%,20rem)] rounded px-2 py-1 text-[10px] leading-snug shadow-sm ${
          isDark
            ? 'bg-slate-950/90 text-slate-400 [&_a]:text-slate-300 [&_a]:underline'
            : 'bg-white/95 text-slate-600 shadow-slate-200 [&_a]:text-slate-800 [&_a]:underline'
        }`}
      >
        <a href="https://maplibre.org/" target="_blank" rel="noopener noreferrer">
          MapLibre
        </a>
        {' · '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap
        </a>
        {' · '}
        <a href="https://carto.com/about-carto/" target="_blank" rel="noopener noreferrer">
          © CARTO
        </a>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          className={`absolute z-20 pointer-events-none border text-xs p-2 min-w-40 ${
            isDark ? 'border-slate-600 bg-slate-900/95 text-white' : 'border-slate-300 bg-white/95 text-slate-900'
          }`}
          style={{ left: tooltip.x + 14, top: tooltip.y - 12 }}
        >
          <div className="font-semibold mb-1.5 text-sm">{tooltip.stateName}</div>
          <div className={`flex justify-between gap-4 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            <span>High-risk cohorts (model)</span>
            <span className="font-mono text-red-400 font-semibold">{tooltip.highPriority}</span>
          </div>
          <div className={`flex justify-between gap-4 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            <span>Machines needed</span>
            <span className={`font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>{tooltip.machines.toLocaleString()}</span>
          </div>
          <div className={`flex justify-between gap-4 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            <span>Worst priority</span>
            <span className={`font-mono ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>{tooltip.worstPriority.replace('_', ' ')}</span>
          </div>
        </div>
      )}

      {/* Color scale legend */}
      {geoData && (
        <div className={`absolute bottom-6 left-4 z-10 p-3 min-w-48 border ${
          isDark ? 'bg-slate-900/90 border-slate-700' : 'bg-white/95 border-slate-300'
        }`}>
          <div className={`text-xs uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            GBC Model High-Risk Cohorts / State
          </div>
          <div
            className="h-3 w-full mb-1"
            style={{
              background: 'linear-gradient(to right, #16a34a, #ca8a04, #dc2626)',
            }}
          />
          <div className={`flex justify-between text-xs font-mono ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            <span>{lo}</span>
            <span>{Math.round((lo + hi) / 2)}</span>
            <span>{hi}</span>
          </div>
          <div className={`flex justify-between text-[10px] mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
            <span>lower risk</span>
            <span>higher risk</span>
          </div>
          <div className={`mt-2 flex items-center gap-2 text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
            <span className={`inline-block w-3 h-3 border ${isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-200 border-slate-400'}`} />
            <span>no data</span>
          </div>
        </div>
      )}

      {!geoData && (
        <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
          Loading map…
        </div>
      )}
    </div>
  )
}
