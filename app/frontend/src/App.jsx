import { useState, useEffect, useMemo } from "react";
import { fetchOverview, fetchAssignments } from "./api/clusters";
import { clusterColorScale, metricColorScale } from "./utils/colorScales";
import USMap from "./components/USMap";
import MetricToggle from "./components/MetricToggle";
import Legend from "./components/Legend";
import ClusterPanel from "./components/ClusterPanel";
import StateDetail from "./components/StateDetail";
import "./App.css";

export default function App() {
  const [overview, setOverview] = useState(null);
  const [assignments, setAssignments] = useState(null);
  const [selectedState, setSelectedState] = useState(null);
  const [colorMetric, setColorMetric] = useState("cluster_id");
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([fetchOverview(), fetchAssignments()])
      .then(([ov, as]) => {
        setOverview(ov);
        setAssignments(as);
      })
      .catch((err) => setError(err.message));
  }, []);

  const assignmentMap = useMemo(() => {
    if (!assignments) return new Map();
    return new Map(assignments.assignments.map((a) => [a.state, a]));
  }, [assignments]);

  const clusterScale = useMemo(() => {
    if (!overview) return null;
    return clusterColorScale(overview.n_clusters);
  }, [overview]);

  const currentMetricScale = useMemo(() => {
    if (colorMetric === "cluster_id") return clusterScale;
    if (!assignments) return null;
    const values = assignments.assignments
      .map((a) => a.features[colorMetric])
      .filter((v) => v != null);
    if (values.length === 0) return null;
    return metricColorScale(values);
  }, [colorMetric, assignments, clusterScale]);

  const selectedAssignment = selectedState
    ? assignmentMap.get(selectedState) || null
    : null;

  if (error) {
    return <div className="error">Failed to load data: {error}</div>;
  }

  if (!overview || !assignments) {
    return <div className="loading">Loading cluster data...</div>;
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Cancer Cluster Dashboard</h1>
      </header>
      <div className="app-layout">
        <div className="map-section">
          <MetricToggle colorMetric={colorMetric} onChange={setColorMetric} />
          <USMap
            assignmentMap={assignmentMap}
            colorMetric={colorMetric}
            scale={currentMetricScale}
            onSelectState={setSelectedState}
          />
          {currentMetricScale && (
            <Legend
              colorMetric={colorMetric}
              scale={currentMetricScale}
              nClusters={overview.n_clusters}
            />
          )}
        </div>
        <div className="panel-section">
          <ClusterPanel overview={overview} scale={clusterScale} />
        </div>
      </div>
      {selectedAssignment && (
        <StateDetail
          assignment={selectedAssignment}
          onClose={() => setSelectedState(null)}
        />
      )}
    </div>
  );
}
