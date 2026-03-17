const METRICS = [
  { value: "cluster_id", label: "Cluster ID" },
  { value: "mortality_incidence_ratio", label: "M/I Ratio" },
  { value: "racial_disparity_index", label: "Racial Disparity" },
  { value: "trend_slope", label: "Trend Slope" },
];

export default function MetricToggle({ colorMetric, onChange }) {
  return (
    <div className="metric-toggle">
      {METRICS.map((m) => (
        <label key={m.value} className="metric-option">
          <input
            type="radio"
            name="colorMetric"
            value={m.value}
            checked={colorMetric === m.value}
            onChange={() => onChange(m.value)}
          />
          {m.label}
        </label>
      ))}
    </div>
  );
}
