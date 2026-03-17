import { useState, memo } from "react";
import {
  ComposableMap,
  Geographies,
  Geography,
} from "react-simple-maps";

const GEO_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";

// FIPS code → state name mapping for the topojson
const FIPS_TO_NAME = {
  "01": "Alabama", "02": "Alaska", "04": "Arizona", "05": "Arkansas",
  "06": "California", "08": "Colorado", "09": "Connecticut", "10": "Delaware",
  "11": "District of Columbia", "12": "Florida", "13": "Georgia", "15": "Hawaii",
  "16": "Idaho", "17": "Illinois", "18": "Indiana", "19": "Iowa",
  "20": "Kansas", "21": "Kentucky", "22": "Louisiana", "23": "Maine",
  "24": "Maryland", "25": "Massachusetts", "26": "Michigan", "27": "Minnesota",
  "28": "Mississippi", "29": "Missouri", "30": "Montana", "31": "Nebraska",
  "32": "Nevada", "33": "New Hampshire", "34": "New Jersey", "35": "New Mexico",
  "36": "New York", "37": "North Carolina", "38": "North Dakota", "39": "Ohio",
  "40": "Oklahoma", "41": "Oregon", "42": "Pennsylvania", "44": "Rhode Island",
  "45": "South Carolina", "46": "South Dakota", "47": "Tennessee", "48": "Texas",
  "49": "Utah", "50": "Vermont", "51": "Virginia", "53": "Washington",
  "54": "West Virginia", "55": "Wisconsin", "56": "Wyoming",
};

function USMap({ assignmentMap, colorMetric, scale, onSelectState }) {
  const [tooltip, setTooltip] = useState("");

  function getColor(stateName) {
    const assignment = assignmentMap.get(stateName);
    if (!assignment) return "#ccc";

    if (colorMetric === "cluster_id") {
      return scale(assignment.cluster_id);
    }
    const val = assignment.features[colorMetric];
    return val != null ? scale(val) : "#ccc";
  }

  return (
    <div className="us-map-container">
      {tooltip && <div className="map-tooltip">{tooltip}</div>}
      <ComposableMap projection="geoAlbersUsa">
        <Geographies geography={GEO_URL}>
          {({ geographies }) =>
            geographies.map((geo) => {
              const fips = geo.id;
              const stateName = FIPS_TO_NAME[fips] || geo.properties.name;
              const hasData = assignmentMap.has(stateName);

              return (
                <Geography
                  key={geo.rsmKey}
                  geography={geo}
                  fill={getColor(stateName)}
                  stroke="#fff"
                  strokeWidth={0.5}
                  style={{
                    default: { outline: "none" },
                    hover: { outline: "none", fill: hasData ? "#ffd700" : "#ccc" },
                    pressed: { outline: "none" },
                  }}
                  onMouseEnter={() => setTooltip(stateName)}
                  onMouseLeave={() => setTooltip("")}
                  onClick={() => hasData && onSelectState(stateName)}
                />
              );
            })
          }
        </Geographies>
      </ComposableMap>
    </div>
  );
}

export default memo(USMap);
