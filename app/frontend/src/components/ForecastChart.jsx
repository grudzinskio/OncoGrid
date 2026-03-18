import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

export default function ForecastChart({ series }) {
  if (!series || !series.data_points || series.data_points.length === 0) {
    return <p className="forecast-empty">No forecast data available.</p>;
  }

  const { data_points, best_model, mae, cluster_id } = series;

  // Find the boundary year between historical and forecast
  const lastHistorical = data_points
    .filter((d) => !d.is_forecast)
    .at(-1);
  const boundaryYear = lastHistorical ? lastHistorical.year : null;

  // Prepare chart data: split into historical line and forecast line
  const chartData = data_points.map((d) => ({
    year: d.year,
    rate: d.age_adjusted_rate,
    historical: d.is_forecast ? null : d.age_adjusted_rate,
    forecast: d.is_forecast ? d.age_adjusted_rate : null,
    lower: d.rate_lower,
    upper: d.rate_upper,
    // For Area: need a range value
    ciRange: d.rate_lower != null && d.rate_upper != null
      ? [d.rate_lower, d.rate_upper]
      : null,
  }));

  // Connect the historical and forecast lines at the boundary
  if (boundaryYear) {
    const boundaryPoint = chartData.find((d) => d.year === boundaryYear);
    if (boundaryPoint) {
      boundaryPoint.forecast = boundaryPoint.historical;
    }
  }

  const modelLabels = {
    log_linear: "Log-Linear",
    auto_arima: "Auto-ARIMA",
    prophet: "Prophet",
  };

  return (
    <div className="forecast-chart">
      <div className="forecast-meta">
        <span>Model: <strong>{modelLabels[best_model] || best_model}</strong></span>
        <span>MAE: <strong>{mae.toFixed(2)}</strong></span>
        {cluster_id != null && <span>Cluster: <strong>{cluster_id}</strong></span>}
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
          <XAxis dataKey="year" tick={{ fontSize: 12 }} />
          <YAxis
            tick={{ fontSize: 12 }}
            label={{
              value: "Rate per 100k",
              angle: -90,
              position: "insideLeft",
              style: { fontSize: 12 },
            }}
          />
          <Tooltip
            formatter={(value, name) => {
              if (value == null) return [null, null];
              const labels = {
                historical: "Historical",
                forecast: "Forecast",
                upper: "Upper CI",
                lower: "Lower CI",
              };
              return [typeof value === "number" ? value.toFixed(2) : value, labels[name] || name];
            }}
            labelFormatter={(year) => `Year: ${year}`}
          />
          {/* Confidence interval band */}
          <Area
            dataKey="upper"
            stroke="none"
            fill="#3b82f6"
            fillOpacity={0.15}
            connectNulls={false}
          />
          <Area
            dataKey="lower"
            stroke="none"
            fill="#fff"
            fillOpacity={1}
            connectNulls={false}
          />
          {/* Historical line */}
          <Line
            dataKey="historical"
            stroke="#1a1a2e"
            strokeWidth={2}
            dot={{ r: 3, fill: "#1a1a2e" }}
            connectNulls={false}
          />
          {/* Forecast line */}
          <Line
            dataKey="forecast"
            stroke="#3b82f6"
            strokeWidth={2}
            strokeDasharray="6 3"
            dot={{ r: 3, fill: "#3b82f6" }}
            connectNulls={false}
          />
          {boundaryYear && (
            <ReferenceLine
              x={boundaryYear}
              stroke="#999"
              strokeDasharray="3 3"
              label={{ value: "Forecast", position: "top", fontSize: 11, fill: "#999" }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
