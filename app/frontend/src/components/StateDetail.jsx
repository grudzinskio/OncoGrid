import { useState, useEffect } from "react";
import { fetchForecastFilters, fetchForecastSeries } from "../api/forecasts";
import ForecastChart from "./ForecastChart";

export default function StateDetail({ assignment, onClose }) {
  const [filters, setFilters] = useState(null);
  const [cancerSite, setCancerSite] = useState("All Cancer Sites Combined");
  const [gender, setGender] = useState("Male and Female");
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  if (!assignment) return null;

  // Load filter options once
  useEffect(() => {
    fetchForecastFilters()
      .then(setFilters)
      .catch(() => setFilters(null));
  }, []);

  // Fetch forecast when state/site/gender changes
  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchForecastSeries(assignment.state, cancerSite, gender)
      .then((data) => {
        setForecast(data);
        setLoading(false);
      })
      .catch((err) => {
        setForecast(null);
        setError(err.message);
        setLoading(false);
      });
  }, [assignment.state, cancerSite, gender]);

  return (
    <div className="state-detail-overlay" onClick={onClose}>
      <div className="state-detail" onClick={(e) => e.stopPropagation()}>
        <button className="close-btn" onClick={onClose}>
          &times;
        </button>
        <h2>{assignment.state}</h2>
        <p className="cluster-badge">Cluster {assignment.cluster_id}</p>

        {/* Features table */}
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

        {/* Forecast section */}
        <h3 className="forecast-heading">Trend Forecast</h3>
        {filters && (
          <div className="forecast-controls">
            <label>
              Cancer Site
              <select
                value={cancerSite}
                onChange={(e) => setCancerSite(e.target.value)}
              >
                {filters.cancer_sites.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Gender
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
              >
                {filters.genders.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        {loading && <p className="forecast-loading">Loading forecast...</p>}
        {error && <p className="forecast-error">{error}</p>}
        {!loading && forecast && <ForecastChart series={forecast} />}
      </div>
    </div>
  );
}
