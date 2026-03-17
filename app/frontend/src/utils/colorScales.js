import { scaleOrdinal, scaleSequential } from "d3-scale";
import { schemeTableau10, interpolateRdYlGn } from "d3-scale-chromatic";

export function clusterColorScale(nClusters) {
  return scaleOrdinal()
    .domain(Array.from({ length: nClusters }, (_, i) => i))
    .range(schemeTableau10.slice(0, nClusters));
}

export function metricColorScale(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Reverse so red = high (bad) and green = low (good)
  return scaleSequential((t) => interpolateRdYlGn(1 - t)).domain([min, max]);
}
