export default function StateDetail({ assignment, onClose }) {
  if (!assignment) return null;

  return (
    <div className="state-detail-overlay" onClick={onClose}>
      <div className="state-detail" onClick={(e) => e.stopPropagation()}>
        <button className="close-btn" onClick={onClose}>
          &times;
        </button>
        <h2>{assignment.state}</h2>
        <p className="cluster-badge">Cluster {assignment.cluster_id}</p>
        <table>
          <thead>
            <tr>
              <th>Feature</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(assignment.features)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, val]) => (
                <tr key={key}>
                  <td>{key.replace(/_/g, " ")}</td>
                  <td>{typeof val === "number" ? val.toFixed(4) : val}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
