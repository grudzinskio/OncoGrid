import type { CohortRow } from '../api/cohorts'

/** Short label for the table cell */
export function cohortFlagSummary(priority: string): string {
  switch (priority) {
    case 'HIGH_PRIORITY':    return 'Model + high volume'
    case 'DEMOGRAPHIC_GAP':  return 'Equity gap detected'
    case 'VOLUME_ONLY':      return 'High caseload'
    case 'STANDARD':         return 'Baseline'
    default:                 return priority.replace(/_/g, ' ')
  }
}

function fmt(v: number | null | undefined, digits = 2, suffix = ''): string {
  if (v == null) return 'N/A'
  return `${v.toFixed(digits)}${suffix}`
}

/**
 * Full data-driven explanation for cohort detail drawer.
 * Uses actual M/I ratio, incidence, mortality from the enriched API response.
 */
export function cohortFlagExplanation(row: CohortRow): string {
  const mi    = row.mortality_to_incidence_ratio
  const inc   = row.incidence_rate
  const mort  = row.mortality_rate
  const prob  = row.high_risk_probability
  const rate  = row.avg_forecasted_incidence_rate
  const growth = row.forecast_growth_category

  const miStr   = fmt(mi,   3)
  const incStr  = fmt(inc,  1, ' per 100K')
  const mortStr = fmt(mort, 1, ' per 100K')
  const rateStr = fmt(rate, 1, ' per 100K')
  const probStr = prob != null ? `${Math.round(prob * 100)}%` : 'N/A'

  const growthLabel: Record<string, string> = {
    HIGH_VOLUME:     'HIGH VOLUME forecast',
    MODERATE_VOLUME: 'moderate-volume forecast',
    LOW_VOLUME:      'low-volume forecast',
    NO_FORECAST:     'no forecast available',
  }
  const growthText = growth ? (growthLabel[growth] ?? growth) : 'unknown volume forecast'

  switch (row.oncogrid_priority) {
    case 'HIGH_PRIORITY':
      return [
        `HIGHEST URGENCY — both signals present.`,
        `M/I ratio ${miStr}: of every 100 people diagnosed in this group, approximately ${mi != null ? Math.round(mi * 100) : 'N/A'} die.`,
        `Historical rates — incidence ${incStr}, mortality ${mortStr}.`,
        `Macro forecast: ${rateStr} projected incidence (${growthText}).`,
        `GBC model confidence: ${probStr}.`,
        `OncoGrid flags this cohort because high demographic mortality AND high future case volume occur together — the combination where one additional screening unit saves the most lives.`,
      ].join(' ')

    case 'DEMOGRAPHIC_GAP':
      return [
        `EQUITY GAP — demographic disparity detected without high volume.`,
        `M/I ratio ${miStr}: of every 100 people diagnosed in this group, approximately ${mi != null ? Math.round(mi * 100) : 'N/A'} die — placing this cohort in the top 25% of all demographic M/I ratios nationally.`,
        `Historical rates — incidence ${incStr}, mortality ${mortStr}.`,
        `Macro forecast: ${rateStr} projected incidence (${growthText}).`,
        `GBC model confidence: ${probStr}.`,
        `This cohort has a disproportionate mortality burden relative to its diagnosis rate, indicating treatment-access or care-quality disparities rather than case volume alone.`,
      ].join(' ')

    case 'VOLUME_ONLY':
      return [
        `HIGH VOLUME — caseload signal only; no demographic equity gap detected.`,
        `Macro forecast: ${rateStr} projected incidence (${growthText}).`,
        `Historical rates — incidence ${incStr}, mortality ${mortStr}.`,
        mi != null
          ? `M/I ratio ${miStr} is within the normal range for this cancer site — no disproportionate mortality gap for this race/gender combination.`
          : `M/I ratio not computed for this cohort.`,
        `GBC model confidence: ${probStr}.`,
        `Resources are needed here due to scale, not a detected disparity.`,
      ].join(' ')

    default:
      return [
        `STANDARD — neither a high-volume forecast nor a demographic gap was detected.`,
        mi != null
          ? `M/I ratio ${miStr}, incidence ${incStr}.`
          : `Rates not available for this cohort.`,
        `GBC model confidence: ${probStr}.`,
        `This cohort falls within baseline expectations for this cancer site.`,
      ].join(' ')
  }
}
