export default function Legend({ colorMetric, scale, nClusters }) {
  if (colorMetric === "cluster_id") {
    return (
      <div className="legend">
        {Array.from({ length: nClusters }, (_, i) => (
          <div key={i} className="legend-item">
            <span
              className="legend-swatch"
              style={{ backgroundColor: scale(i) }}
            />
            Cluster {i}
          </div>
        ))}
        <div className="legend-item">
          <span className="legend-swatch" style={{ backgroundColor: "#ccc" }} />
          No data
        </div>
      </div>
    );
  }

  // Continuous gradient legend
  const steps = 6;
  const [min, max] = scale.domain();
  return (
    <div className="legend">
      <div className="legend-gradient">
        {Array.from({ length: steps }, (_, i) => {
          const t = min + (i / (steps - 1)) * (max - min);
          return (
            <span
              key={i}
              className="legend-gradient-step"
              style={{ backgroundColor: scale(t) }}
            />
          );
        })}
      </div>
      <div className="legend-labels">
        <span>{min.toFixed(3)}</span>
        <span>{max.toFixed(3)}</span>
      </div>
    </div>
  );
}
