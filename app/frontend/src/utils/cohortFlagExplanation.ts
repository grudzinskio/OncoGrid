import type { CohortRow } from '../api/cohorts'

/** Short label for the table cell */
export function cohortFlagSummary(priority: string): string {
  switch (priority) {
    case 'HIGH_PRIORITY':
      return 'Model + high need'
    case 'DEMOGRAPHIC_GAP':
      return 'Demographic gap'
    case 'VOLUME_ONLY':
      return 'Volume-driven'
    case 'STANDARD':
      return 'Standard'
    default:
      return priority.replace(/_/g, ' ')
  }
}

/**
 * Full explanation for tooltips — derived from OncoGrid tier + GBC model outputs
 * (matches fields returned by `/api/cohorts`).
 */
export function cohortFlagExplanation(row: CohortRow): string {
  const riskPct =
    row.high_risk_probability != null
      ? `${Math.round(row.high_risk_probability * 100)}%`
      : 'not available'

  const rate =
    row.avg_forecasted_incidence_rate != null
      ? `${row.avg_forecasted_incidence_rate.toFixed(1)} per 100k people`
      : 'not available'

  const modelClause =
    row.predicted_high_risk === true
      ? `The GBC model flagged this race × gender cohort as predicted high risk (probability ${riskPct}).`
      : row.predicted_high_risk === false
        ? `The GBC model did not flag predicted high risk for this cohort (probability ${riskPct}).`
        : `GBC model risk probability: ${riskPct}.`

  let tierClause = ''
  switch (row.oncogrid_priority) {
    case 'HIGH_PRIORITY':
      tierClause =
        'OncoGrid priority HIGH_PRIORITY: elevated model risk together with high resource need for this cancer site and demographic.'
      break
    case 'DEMOGRAPHIC_GAP':
      tierClause =
        'OncoGrid priority DEMOGRAPHIC_GAP: burden or risk for this demographic differs materially from the state aggregate (equity signal).'
      break
    case 'VOLUME_ONLY':
      tierClause =
        'OncoGrid priority VOLUME_ONLY: need is driven mainly by forecasted caseload/volume rather than the high-risk flag alone.'
      break
    default:
      tierClause =
        'OncoGrid priority STANDARD: within the baseline tier for this cancer site relative to other cohorts.'
  }

  return `${modelClause} ${tierClause} Forecasted incidence rate: ${rate}.`
}
