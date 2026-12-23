// Approximate solar direction in Earth-fixed coordinates. Longitude increases east.
export function subsolarPoint(date) {
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;
  const phase = (2 * Math.PI * (day - 80)) / 365.2422;
  const latitude = Math.asin(
    Math.sin((23.44 * Math.PI) / 180) * Math.sin(phase),
  );
  const longitude = Math.PI * (1 - 2 * (day % 1));
  return [
    Math.cos(latitude) * Math.cos(longitude),
    Math.sin(latitude),
    -Math.cos(latitude) * Math.sin(longitude),
  ];
}
