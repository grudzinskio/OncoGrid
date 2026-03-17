export default function ClusterPanel({ overview, scale }) {
  if (!overview) return null;

  return (
    <div className="cluster-panel">
      <h2>Cluster Summary</h2>
      <p className="silhouette">
        Silhouette Score: <strong>{overview.silhouette_score}</strong>
      </p>
      {overview.clusters.map((c) => (
        <div
          key={c.cluster_id}
          className="cluster-card"
          style={{ borderLeftColor: scale(c.cluster_id) }}
        >
          <h3>Cluster {c.cluster_id}</h3>
          <div className="cluster-stats">
            {c.avg_mortality_incidence_ratio != null && (
              <div>M/I Ratio: {c.avg_mortality_incidence_ratio.toFixed(4)}</div>
            )}
            {c.avg_racial_disparity_index != null && (
              <div>Racial Disparity: {c.avg_racial_disparity_index.toFixed(4)}</div>
            )}
            {c.avg_trend_slope != null && (
              <div>Trend Slope: {c.avg_trend_slope.toFixed(4)}</div>
            )}
          </div>
          <div className="cluster-states">
            {c.states.map((s) => (
              <span key={s} className="state-tag">
                {s}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
