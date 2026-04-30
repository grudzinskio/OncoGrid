import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import MapGL from 'react-map-gl/maplibre'
import { DeckGL } from '@deck.gl/react'
import { GeoJsonLayer, ScatterplotLayer } from '@deck.gl/layers'
import { HeatmapLayer } from 'deck.gl'
import type { PickingInfo } from '@deck.gl/core'
import * as topojson from 'topojson-client'
import type { GeometryObject, Topology } from 'topojson-specification'
import type { Feature, FeatureCollection, Polygon, MultiPolygon } from 'geojson'

import { MAP_STYLE, MAP_STYLE_LIGHT, PRIORITY_COLORS, type Priority } from '../theme'
import Button from './shared/Button'
import { cn } from '../utils/cn'
import { type AllStatesOverviewResponse, type StateSummary } from '../api/overview'
import type { AllocatedSite, FacilityLocation } from '../api/simulations'

/** Returns the bounding-box centroid [lon, lat] of any GeoJSON polygon feature. */
function getFeatureCentroid(feature: Feature): [number, number] {
  const coords: number[][] = []
  function collect(c: unknown) {
    const arr = c as unknown[]
    if (arr.length > 0 && typeof (arr[0] as number) === 'number') {
      coords.push(arr as number[])
    } else {
      arr.forEach(collect)
    }
  }
  collect((feature.geometry as Polygon | MultiPolygon).coordinates)
  const lons = coords.map(c => c[0])
  const lats = coords.map(c => c[1])
  return [
    (Math.min(...lons) + Math.max(...lons)) / 2,
    (Math.min(...lats) + Math.max(...lats)) / 2,
  ]
}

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
  noData: boolean
}

interface DotTooltipState {
  x: number
  y: number
  state: string
  city: string | null | undefined
  machines_allocated: number
  score: number
  z_vol: number
  z_disp: number
  z_dist: number
  nearest_facility_dist_km: number | null
}

interface FacilityTooltipState {
  x: number
  y: number
  facilityName: string
  state: string
}

interface USMapProps {
  selectedState: string | null
  onStateClick: (state: string) => void
  theme: 'dark' | 'light'
  allocatedSites?: AllocatedSite[]
  facilityLocations?: FacilityLocation[]
  allStatesOverview?: AllStatesOverviewResponse | null
  metric: MapMetric
  onMetricChange: (metric: MapMetric) => void
}

/** Score [0,1] → amber (#f59e0b) to red (#dc2626) RGBA */
const INITIAL_VIEW = { longitude: -98.5, latitude: 39.5, zoom: 3.5, pitch: 0, bearing: 0 }
const TOOLTIP_MOVE_THRESHOLD_PX = 12

export type MapMetric = 'highPriority' | 'machines' | 'worstPriority'

export default function USMap({
  selectedState,
  onStateClick,
  theme,
  allocatedSites = [],
  facilityLocations = [],
  allStatesOverview,
  metric,
  onMetricChange,
}: USMapProps) {
  const isDark = theme === 'dark'
  const [geoData, setGeoData] = useState<FeatureCollection | null>(null)
  const [stateSummaries, setStateSummaries] = useState<globalThis.Map<string, StateSummary>>(new globalThis.Map())
  const [hpRange, setHpRange] = useState<[number, number]>([0, 1])
  const [machinesRange, setMachinesRange] = useState<[number, number]>([0, 1])
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const [dotTooltip, setDotTooltip] = useState<DotTooltipState | null>(null)
  const [facilityTooltip, setFacilityTooltip] = useState<FacilityTooltipState | null>(null)
  const [showChoropleth, setShowChoropleth] = useState(true)
  const [showHeatmap, setShowHeatmap] = useState(true)
  const [viewState, setViewState] = useState(INITIAL_VIEW)
  const [webglReady, setWebglReady] = useState(false)
  const viewStateFrame = useRef<number | null>(null)
  const pendingViewState = useRef<typeof INITIAL_VIEW | null>(null)
  const tooltipFrame = useRef<number | null>(null)
  const pendingTooltip = useRef<TooltipState | null>(null)
  const tooltipStateRef = useRef<TooltipState | null>(null)
  const dotTooltipFrame = useRef<number | null>(null)
  const pendingDotTooltip = useRef<DotTooltipState | null>(null)
  const dotTooltipStateRef = useRef<DotTooltipState | null>(null)
  const facilityTooltipFrame = useRef<number | null>(null)
  const pendingFacilityTooltip = useRef<FacilityTooltipState | null>(null)
  const facilityTooltipStateRef = useRef<FacilityTooltipState | null>(null)
  const stateSummariesRef = useRef(stateSummaries)
  const hpRangeRef = useRef(hpRange)
  const machinesRangeRef = useRef(machinesRange)
  const viewStateRef = useRef(viewState)

  // Signal GL readiness after the first render so HeatmapLayer is only mounted
  // once the DeckGL device exists. useEffect fires after paint, which is late
  // enough for luma.gl v9 to have finished device setup.
  useEffect(() => { setWebglReady(true) }, [])

  useEffect(() => { stateSummariesRef.current = stateSummaries }, [stateSummaries])
  useEffect(() => { hpRangeRef.current = hpRange }, [hpRange])
  useEffect(() => { machinesRangeRef.current = machinesRange }, [machinesRange])
  useEffect(() => { viewStateRef.current = viewState }, [viewState])
  useEffect(() => { tooltipStateRef.current = tooltip }, [tooltip])
  useEffect(() => { dotTooltipStateRef.current = dotTooltip }, [dotTooltip])
  useEffect(() => { facilityTooltipStateRef.current = facilityTooltip }, [facilityTooltip])

  useEffect(() => {
    fetch(US_TOPOJSON_URL).then(r => r.json() as Promise<Topology>).then(topology => {
      const topo = topology as Topology & { objects: { states: GeometryObject } }
      const geo = topojson.feature(topo, topo.objects.states) as unknown as FeatureCollection
      const features = geo.features.map((f: Feature) => {
        const id = String(f.id ?? '').padStart(2, '0')
        return { ...f, properties: { ...f.properties, stateName: FIPS_TO_STATE[id] ?? '' } }
      })
      setGeoData({ type: 'FeatureCollection', features })
    }).catch(console.error)
  }, [])

  useEffect(() => {
    if (!allStatesOverview) return
      const summaryMap = new globalThis.Map(allStatesOverview.states.map(s => [s.state, s]))
      setStateSummaries(summaryMap)

      // Compute range for color scale
      const counts = allStatesOverview.states.map(s => s.high_priority_count).filter(c => c > 0)
      if (counts.length > 0) {
        setHpRange([Math.min(...counts), Math.max(...counts)])
      }

      const machines = allStatesOverview.states.map(s => s.total_machines_needed).filter(m => m > 0)
      if (machines.length > 0) {
        setMachinesRange([Math.min(...machines), Math.max(...machines)])
      }
  }, [allStatesOverview])

  const normalize = useCallback((value: number, range: [number, number]) => {
    const [lo, hi] = range
    if (hi === lo) return value > 0 ? 1 : 0
    return (value - lo) / (hi - lo)
  }, [])

  function machinesColor(t: number, opacity = 0.75): [number, number, number, number] {
    const clamped = Math.max(0, Math.min(1, t))
    const a = Math.round(opacity * 255)
    // sky-500 → violet-600
    const r = Math.round(14 + (124 - 14) * clamped)
    const g = Math.round(165 + (58 - 165) * clamped)
    const b = Math.round(233 + (237 - 233) * clamped)
    return [r, g, b, a]
  }

  const legend = useMemo(() => {
    if (metric === 'highPriority') {
      const [lo, hi] = hpRange
      return { title: 'High-risk cohorts · GBC model', lo, hi }
    }
    if (metric === 'machines') {
      const [lo, hi] = machinesRange
      return { title: 'Machines needed · Resource load', lo, hi }
    }
    return { title: 'Worst priority · OncoGrid', lo: 0, hi: 0 }
  }, [metric, hpRange, machinesRange])

  const scheduleTooltip = useCallback((next: TooltipState | null) => {
    const current = tooltipStateRef.current
    if (!next && !current) return
    if (next && current) {
      const sameContent =
        next.stateName === current.stateName &&
        next.machines === current.machines &&
        next.highPriority === current.highPriority &&
        next.worstPriority === current.worstPriority &&
        next.noData === current.noData
      const smallMove =
        Math.abs(next.x - current.x) < TOOLTIP_MOVE_THRESHOLD_PX &&
        Math.abs(next.y - current.y) < TOOLTIP_MOVE_THRESHOLD_PX
      if (sameContent && smallMove) return
    }
    pendingTooltip.current = next
    if (tooltipFrame.current !== null) return
    tooltipFrame.current = window.requestAnimationFrame(() => {
      tooltipFrame.current = null
      tooltipStateRef.current = pendingTooltip.current
      setTooltip(pendingTooltip.current)
    })
  }, [])

  const scheduleDotTooltip = useCallback((next: DotTooltipState | null) => {
    const current = dotTooltipStateRef.current
    if (!next && !current) return
    if (next && current) {
      const sameContent =
        next.state === current.state &&
        next.city === current.city &&
        next.machines_allocated === current.machines_allocated &&
        next.score === current.score &&
        next.z_vol === current.z_vol &&
        next.z_disp === current.z_disp &&
        next.z_dist === current.z_dist &&
        next.nearest_facility_dist_km === current.nearest_facility_dist_km
      const smallMove =
        Math.abs(next.x - current.x) < TOOLTIP_MOVE_THRESHOLD_PX &&
        Math.abs(next.y - current.y) < TOOLTIP_MOVE_THRESHOLD_PX
      if (sameContent && smallMove) return
    }
    pendingDotTooltip.current = next
    if (dotTooltipFrame.current !== null) return
    dotTooltipFrame.current = window.requestAnimationFrame(() => {
      dotTooltipFrame.current = null
      dotTooltipStateRef.current = pendingDotTooltip.current
      setDotTooltip(pendingDotTooltip.current)
    })
  }, [])

  const scheduleFacilityTooltip = useCallback((next: FacilityTooltipState | null) => {
    const current = facilityTooltipStateRef.current
    if (!next && !current) return
    if (next && current) {
      const sameContent =
        next.facilityName === current.facilityName &&
        next.state === current.state
      const smallMove =
        Math.abs(next.x - current.x) < TOOLTIP_MOVE_THRESHOLD_PX &&
        Math.abs(next.y - current.y) < TOOLTIP_MOVE_THRESHOLD_PX
      if (sameContent && smallMove) return
    }
    pendingFacilityTooltip.current = next
    if (facilityTooltipFrame.current !== null) return
    facilityTooltipFrame.current = window.requestAnimationFrame(() => {
      facilityTooltipFrame.current = null
      facilityTooltipStateRef.current = pendingFacilityTooltip.current
      setFacilityTooltip(pendingFacilityTooltip.current)
    })
  }, [])

  const scheduleViewState = useCallback((next: typeof INITIAL_VIEW) => {
    pendingViewState.current = next
    if (viewStateFrame.current !== null) return
    viewStateFrame.current = window.requestAnimationFrame(() => {
      viewStateFrame.current = null
      if (pendingViewState.current) setViewState(pendingViewState.current)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (tooltipFrame.current !== null) window.cancelAnimationFrame(tooltipFrame.current)
      if (dotTooltipFrame.current !== null) window.cancelAnimationFrame(dotTooltipFrame.current)
      if (facilityTooltipFrame.current !== null) window.cancelAnimationFrame(facilityTooltipFrame.current)
      if (viewStateFrame.current !== null) window.cancelAnimationFrame(viewStateFrame.current)
    }
  }, [])

  const handleHover = useCallback((info: PickingInfo) => {
    scheduleDotTooltip(null)
    scheduleFacilityTooltip(null)
    if (info.object && info.coordinate) {
      const stateName: string = (info.object as Feature).properties?.stateName ?? ''
      if (!stateName) { scheduleTooltip(null); return }
      const summary = stateSummariesRef.current.get(stateName)
      scheduleTooltip({
        x: info.x,
        y: info.y,
        stateName,
        machines: summary?.total_machines_needed ?? -1,
        highPriority: summary?.high_priority_count ?? -1,
        worstPriority: summary?.worst_priority ?? '',
        noData: !summary,
      })
    } else {
      scheduleTooltip(null)
    }
  }, [scheduleDotTooltip, scheduleFacilityTooltip, scheduleTooltip])

  const handleClick = useCallback((info: PickingInfo) => {
    if (info.object) {
      const feature = info.object as Feature
      const stateName: string = feature.properties?.stateName ?? ''
      if (stateName) {
        onStateClick(stateName)
        try {
          const [lon, lat] = getFeatureCentroid(feature)
          scheduleViewState({ ...viewStateRef.current, longitude: lon, latitude: lat, zoom: 5, pitch: 40 })
        } catch {
          scheduleViewState({ ...viewStateRef.current, zoom: 5, pitch: 40 })
        }
      }
    }
  }, [onStateClick, scheduleViewState])

  const clearAllTooltips = useCallback(() => {
    scheduleTooltip(null)
    scheduleDotTooltip(null)
    scheduleFacilityTooltip(null)
  }, [scheduleDotTooltip, scheduleFacilityTooltip, scheduleTooltip])

  const layers = useMemo(() => geoData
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
            if (!showChoropleth) {
              // Muted flat fill so borders stay visible but dots pop
              const a = 28
              return isDark ? [30, 41, 59, a] : [203, 213, 225, a]
            }

            const summary = stateSummariesRef.current.get(stateName)
            const opacity = 0.75

            // State not in the model at all → distinct "no data" slate color
            if (!summary) {
              const noDataOpacity = Math.round(0.55 * 255)
              return isDark
                ? [51, 65, 85, noDataOpacity]   // slate-700
                : [148, 163, 184, noDataOpacity] // slate-400
            }

            if (metric === 'machines') {
              return machinesColor(normalize(summary.total_machines_needed, machinesRangeRef.current), opacity)
            }
            if (metric === 'worstPriority') {
              const hex = PRIORITY_COLORS[summary.worst_priority as Priority] ?? '#334155'
              const r = parseInt(hex.slice(1, 3), 16)
              const g = parseInt(hex.slice(3, 5), 16)
              const b = parseInt(hex.slice(5, 7), 16)
              return [r, g, b, Math.round(opacity * 255)]
            }
            return hpColor(normalize(summary.high_priority_count, hpRangeRef.current), opacity)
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
            getFillColor: [stateSummaries, hpRange, machinesRange, isDark, metric, showChoropleth],
            getLineColor: [selectedState],
            getLineWidth: [selectedState],
          },
          onHover: handleHover,
          onClick: handleClick,
        }),

        // Baseline NCI facility locations (blue dots)
        new ScatterplotLayer<FacilityLocation>({
          id: 'facilities',
          data: facilityLocations,
          getPosition: (d: FacilityLocation) => [d.longitude, d.latitude],
          getFillColor: [59, 130, 246, 200],
          getLineColor: [255, 255, 255, 180],
          stroked: true,
          lineWidthMinPixels: 1,
          getRadius: 25000,
          radiusMinPixels: 5,
          radiusMaxPixels: 14,
          pickable: true,
          onHover: (info: PickingInfo) => {
            scheduleTooltip(null)
            scheduleDotTooltip(null)
            if (info.object) {
              const d = info.object as FacilityLocation
              scheduleFacilityTooltip({
                x: info.x,
                y: info.y,
                facilityName: d.facility_name,
                state: d.state,
              })
            } else {
              scheduleFacilityTooltip(null)
            }
          },
          updateTriggers: { data: [facilityLocations] },
        }),

        // ── Allocation heatmap — gated on webglReady + showHeatmap ────────────
        // HeatmapLayer requires the luma.gl device to be ready (webglReady).
        // The showHeatmap toggle hides/shows only the density layer; the
        // white-ring city dots (allocated-machines) are always visible so
        // hover/click works regardless of whether the heatmap is shown.
        ...(showHeatmap && allocatedSites.length > 0 && webglReady ? [
          new HeatmapLayer<AllocatedSite>({
            id: 'allocation-heatmap',
            data: allocatedSites,
            getPosition: (d: AllocatedSite) => [d.longitude, d.latitude],
            getWeight: (d: AllocatedSite) => Math.max(0.1, d.score ?? 0),
            radiusPixels: 56,
            intensity: 1.8,
            threshold: 0.04,
            colorRange: [
              [0,   0,   0,   0  ],
              [255, 237, 74,  100],
              [255, 152, 0,   180],
              [239, 68,  68,  220],
              [185, 28,  28,  255],
            ],
            updateTriggers: { getWeight: [allocatedSites] },
          }),
        ] : []),

        // ── White-ring city dots — always visible when data exists ─────────
        // Kept outside the showHeatmap gate so hover/click tooltips work
        // even when the user hides the heatmap.
        ...(allocatedSites.length > 0 && webglReady ? [
          new ScatterplotLayer<AllocatedSite>({
            id: 'allocated-machines',
            data: allocatedSites,
            getPosition: (d: AllocatedSite) => [d.longitude, d.latitude],
            getFillColor: [255, 255, 255, 8],
            getLineColor: [255, 255, 255, 140],
            stroked: true,
            filled: true,
            lineWidthMinPixels: 1,
            getRadius: 18000,
            radiusMinPixels: 5,
            radiusMaxPixels: 14,
            pickable: true,
            updateTriggers: { data: [allocatedSites] },
            onHover: (info: PickingInfo) => {
              scheduleTooltip(null)
              scheduleFacilityTooltip(null)
              if (info.object && info.coordinate) {
                const d = info.object as AllocatedSite
                scheduleDotTooltip({
                  x: info.x,
                  y: info.y,
                  state: d.state,
                  city: d.city,
                  machines_allocated: d.machines_allocated,
                  score: d.score,
                  z_vol: d.z_vol,
                  z_disp: d.z_disp,
                  z_dist: d.z_dist,
                  nearest_facility_dist_km: d.nearest_facility_dist_km,
                })
              } else {
                scheduleDotTooltip(null)
              }
            },
            onClick: (info: PickingInfo) => {
              if (info.object) {
                const d = info.object as AllocatedSite
                onStateClick(d.state)
                scheduleViewState({ ...viewStateRef.current, longitude: d.longitude, latitude: d.latitude, zoom: 5, pitch: 40 })
              }
            },
          }),
        ] : []),
      ]
    : [], [
      allocatedSites,
      facilityLocations,
      geoData,
      handleClick,
      handleHover,
      hpRange,
      isDark,
      machinesRange,
      metric,
      normalize,
      onStateClick,
      scheduleDotTooltip,
      scheduleFacilityTooltip,
      scheduleTooltip,
      scheduleViewState,
      selectedState,
      showChoropleth,
      showHeatmap,
      stateSummaries,
      webglReady,
    ])

  const [lo, hi] = metric === 'machines' ? machinesRange : hpRange

  return (
    <div className="w-full h-full relative">
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: vs }) => scheduleViewState(vs as typeof INITIAL_VIEW)}
        onInteractionStateChange={({ isDragging, isZooming }) => {
          if (isDragging || isZooming) {
            scheduleTooltip(null)
            scheduleDotTooltip(null)
            scheduleFacilityTooltip(null)
          }
        }}
        controller={{ dragPan: true, scrollZoom: true, dragRotate: false, doubleClickZoom: false, touchZoom: true, keyboard: false }}
        useDevicePixels={1}
        layers={layers}
        style={{ position: 'absolute', inset: '0' }}
        onError={(error: Error) => console.warn('[DeckGL]', error.message)}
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
          className={`absolute z-20 pointer-events-none rounded-lg shadow-2xl border text-xs p-3 min-w-44 backdrop-blur-sm ${
            isDark
              ? 'border-slate-600/60 bg-slate-900/95 text-white'
              : 'border-slate-200 bg-white/97 text-slate-900 shadow-slate-300/50'
          }`}
          style={{ left: tooltip.x + 16, top: tooltip.y - 14 }}
        >
          <div className={`font-bold mb-2 text-sm border-b pb-1.5 ${isDark ? 'border-slate-700 text-white' : 'border-slate-100 text-slate-900'}`}>
            {tooltip.stateName}
          </div>
          {tooltip.noData ? (
            <div className={`flex items-center gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${isDark ? 'bg-slate-700' : 'bg-slate-400'}`} />
              <span>No data in model</span>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                <span>High-risk cohorts</span>
                <span className={cn('font-mono font-bold', metric === 'highPriority' ? 'text-red-400' : (isDark ? 'text-white' : 'text-slate-900'))}>
                  {tooltip.highPriority}
                </span>
              </div>
              <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                <span>Machines needed</span>
                <span className={cn('font-mono font-semibold', metric === 'machines' ? (isDark ? 'text-sky-300' : 'text-sky-700') : (isDark ? 'text-white' : 'text-slate-900'))}>
                  {tooltip.machines.toLocaleString()}
                </span>
              </div>
              <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                <span>Worst priority</span>
                <span className={cn('font-mono text-[10px]', metric === 'worstPriority' ? (isDark ? 'text-white' : 'text-slate-900') : (isDark ? 'text-slate-200' : 'text-slate-700'))}>
                  {tooltip.worstPriority.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dot tooltip — machine allocation hover */}
      {dotTooltip && (
        <div
          className={`absolute z-20 pointer-events-none rounded-lg shadow-2xl border text-xs p-3 min-w-48 backdrop-blur-sm ${
            isDark
              ? 'border-amber-500/40 bg-slate-900/95 text-white'
              : 'border-amber-300 bg-white/97 text-slate-900 shadow-slate-300/50'
          }`}
          style={{ left: dotTooltip.x + 16, top: dotTooltip.y - 14 }}
        >
          <div className={`font-bold mb-2 text-sm border-b pb-1.5 flex items-center gap-2 ${isDark ? 'border-slate-700 text-amber-300' : 'border-slate-100 text-amber-700'}`}>
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: 'linear-gradient(135deg, #f59e0b, #dc2626)' }} />
            <span>
              {dotTooltip.city ? dotTooltip.city : dotTooltip.state}
              {dotTooltip.city && (
                <span className={`ml-1 font-normal text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  · {dotTooltip.state}
                </span>
              )}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              <span>Machines allocated</span>
              <span className={`font-mono font-bold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                {dotTooltip.machines_allocated}
              </span>
            </div>
            <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              <span>Alloc score</span>
              <span className="font-mono font-semibold">{dotTooltip.score != null ? dotTooltip.score.toFixed(3) : '—'}</span>
            </div>
            <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <span>Volume Z</span>
              <span className="font-mono">{dotTooltip.z_vol != null ? dotTooltip.z_vol.toFixed(3) : '—'}</span>
            </div>
            <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <span>Disparity Z</span>
              <span className="font-mono">{dotTooltip.z_disp != null ? dotTooltip.z_disp.toFixed(3) : '—'}</span>
            </div>
            <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <span>Distance Z</span>
              <span className="font-mono">{dotTooltip.z_dist != null ? dotTooltip.z_dist.toFixed(3) : '—'}</span>
            </div>
            {dotTooltip.nearest_facility_dist_km != null && (
              <div className={`flex justify-between items-center gap-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>Nearest facility</span>
                <span className="font-mono">{Math.round(dotTooltip.nearest_facility_dist_km)} km</span>
              </div>
            )}
            <div className={`mt-1 pt-1 border-t text-[10px] ${isDark ? 'border-slate-700 text-slate-500' : 'border-slate-100 text-slate-400'}`}>
              Click dot to open state panel
            </div>
          </div>
        </div>
      )}

      {/* Blue dot tooltip — oncology facility hover */}
      {facilityTooltip && (
        <div
          className={`absolute z-20 pointer-events-none rounded-lg shadow-2xl border text-xs p-3 min-w-52 backdrop-blur-sm ${
            isDark
              ? 'border-blue-500/40 bg-slate-950 text-white'
              : 'border-blue-200 bg-white text-slate-900 shadow-slate-300/50'
          }`}
          style={{ left: facilityTooltip.x + 16, top: facilityTooltip.y - 14 }}
        >
          <div className={`font-bold text-sm ${isDark ? 'text-blue-200' : 'text-blue-800'}`}>
            {facilityTooltip.facilityName}
          </div>
          <div className={cn('mt-1 flex items-center gap-2 text-[11px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500 ring-1 ring-white/70" />
            <span>Oncology provider · {facilityTooltip.state}</span>
          </div>
        </div>
      )}

      {/* Color scale legend */}
      {geoData && (
        <div
          onPointerEnter={clearAllTooltips}
          onPointerDown={clearAllTooltips}
          className={`absolute bottom-6 left-4 z-10 p-3 min-w-52 rounded-lg shadow-lg border ${
          isDark ? 'bg-slate-900/95 border-slate-700/70' : 'bg-white/97 border-slate-200 shadow-slate-300/40'
        }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className={`text-[10px] font-bold uppercase tracking-widest ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              {legend.title}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-2">
            <Button theme={theme} size="sm" variant={metric === 'highPriority' ? 'primary' : 'secondary'} onClick={() => onMetricChange('highPriority')}>
              Risk
            </Button>
            <Button theme={theme} size="sm" variant={metric === 'machines' ? 'primary' : 'secondary'} onClick={() => onMetricChange('machines')}>
              Machines
            </Button>
            <Button theme={theme} size="sm" variant={metric === 'worstPriority' ? 'primary' : 'secondary'} onClick={() => onMetricChange('worstPriority')}>
              Priority
            </Button>
          </div>

          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              theme={theme}
              size="sm"
              variant={showChoropleth ? 'secondary' : 'primary'}
              onClick={() => setShowChoropleth(p => !p)}
            >
              {showChoropleth ? 'Hide colors' : 'Show colors'}
            </Button>
          </div>

          {metric !== 'worstPriority' ? (
            <>
              <div
                className="h-2.5 w-full mt-3 mb-1.5 rounded-full"
                style={{
                  background:
                    metric === 'machines'
                      ? 'linear-gradient(to right, #0ea5e9, #7c3aed)'
                      : 'linear-gradient(to right, #16a34a, #ca8a04, #dc2626)',
                }}
              />
              <div className={`flex justify-between text-[10px] font-mono ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                <span>{lo}</span>
                <span>{Math.round((lo + hi) / 2)}</span>
                <span>{hi}</span>
              </div>
              <div className={`flex justify-between text-[10px] mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                <span>lower</span>
                <span>higher</span>
              </div>
            </>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
              {(['HIGH_PRIORITY', 'DEMOGRAPHIC_GAP', 'VOLUME_ONLY', 'STANDARD'] as const).map(p => (
                <div key={p} className={cn('flex items-center gap-2', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: PRIORITY_COLORS[p] }} />
                  <span className="font-mono">{p.replace(/_/g, ' ')}</span>
                </div>
              ))}
            </div>
          )}
          <div className={`mt-2.5 pt-2 border-t flex items-center gap-2 text-[10px] ${
            isDark ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}>
            <span className={`inline-block w-3 h-3 rounded-sm shrink-0 ${isDark ? 'bg-slate-700' : 'bg-slate-400'}`} />
            <span>No data in model</span>
          </div>

          {/* Allocation heatmap toggle — independent of choropleth */}
          {allocatedSites.length > 0 && (
            <div className={`mt-2.5 pt-2 border-t ${isDark ? 'border-slate-700' : 'border-slate-200'}`}>
              <div className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                Allocation Heatmap
              </div>
              <Button
                theme={theme}
                size="sm"
                variant={showHeatmap ? 'primary' : 'secondary'}
                onClick={() => setShowHeatmap(p => !p)}
              >
                {showHeatmap ? 'Hide heatmap' : 'Show heatmap'}
              </Button>
              {showHeatmap && (
                <>
                  <div
                    className="h-2.5 w-full mt-2 mb-1 rounded-full"
                    style={{ background: 'linear-gradient(to right, transparent, #facc15, #f97316, #ef4444, #991b1b)' }}
                  />
                  <div className={`flex justify-between text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    <span>low need</span>
                    <span>high need</span>
                  </div>
                  {facilityLocations.length > 0 && (
                    <div className={`flex items-center gap-2 mt-2 text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-blue-500 border border-white/60" />
                      <span>Oncology facility — NPI registry ({facilityLocations.length})</span>
                    </div>
                  )}
                  <div className={`flex items-center gap-2 mt-1 text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60" style={{ background: 'rgba(255,255,255,0.15)' }} />
                    <span>Hover/click = city detail</span>
                  </div>
                </>
              )}
            </div>
          )}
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
