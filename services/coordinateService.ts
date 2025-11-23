// Constants for HK1980 Grid System
const a = 6378388.0; // Semi-major axis (International 1924)
const f = 1 / 297.0; // Flattening (International 1924)
const b = a * (1 - f); // Semi-minor axis
const e2 = 2 * f - f * f; // First eccentricity squared
const e = Math.sqrt(e2); // First eccentricity
const ePrime2 = e2 / (1 - e2); // Second eccentricity squared

const m0 = 0.99990; // Scale factor at central meridian
const phi0Rad = 22.312133333 * (Math.PI / 180); // Latitude of origin (radians)
const lambda0Rad = 114.178555556 * (Math.PI / 180); // Longitude of origin (radians)
const N0 = 819069.80; // False Northing
const E0 = 836694.05; // False Easting

/**
 * Convert WGS84 Latitude and Longitude to HK1980 Grid Coordinates
 * Approximation suitable for general mapping purposes within HK.
 */
export const wgs84ToHK80 = (lat: number, lng: number): { northing: number; easting: number } => {
  // 1. Convert WGS84 to HK80 Datum (Geographic)
  // Simple translation parameters (dX, dY, dZ) typically used for HK:
  // This is a simplified Helmert transformation or simple offset. 
  // For standard web app accuracy (~5-10m), we can often treat WGS84 ~ HK80 geographic 
  // or use a standard shift. 
  // A commonly used shift for HK80 from WGS84:
  // Lat_HK80 = Lat_WGS84 - 5.5 seconds approx
  // Lon_HK80 = Lon_WGS84 + 8.8 seconds approx
  // However, rigorous transformation requires 7-parameter transform.
  // Below is the implementation of the Projection formula assuming the input is effectively 
  // compatible (or using standard conversion parameters if high precision needed).
  // Given consumer GPS error (5-10m), passing WGS84 directly to the projection formula 
  // often yields results within acceptable bounds, but let's apply a standard datum shift 
  // for better alignment with government maps.
  
  // Standard offset values (approximate) to shift WGS84 to HK80 Geographic
  const latRad = (lat - 0.0015277778) * (Math.PI / 180); // shift ~5.5s South
  const lngRad = (lng + 0.0024444444) * (Math.PI / 180); // shift ~8.8s East

  // 2. Transverse Mercator Projection
  const nu = a / Math.sqrt(1 - e2 * Math.sin(latRad) * Math.sin(latRad));
  const rho = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(latRad) * Math.sin(latRad), 1.5);
  const psi = nu / rho;
  const t = Math.tan(latRad);
  const t2 = t * t;
  const t4 = t2 * t2;
  
  const deltaLambda = lngRad - lambda0Rad;
  const deltaLambda2 = deltaLambda * deltaLambda;
  const deltaLambda3 = deltaLambda2 * deltaLambda;
  const deltaLambda4 = deltaLambda3 * deltaLambda;
  const deltaLambda5 = deltaLambda4 * deltaLambda;

  // Meridian Arc Length (M)
  // Using expanded series for Meridian Distance
  const A0 = 1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256;
  const A2 = 3 / 8 * (e2 + e2 * e2 / 4 + 15 * e2 * e2 * e2 / 128);
  const A4 = 15 / 256 * (e2 * e2 + 3 * e2 * e2 * e2 / 4);
  const A6 = 35 * e2 * e2 * e2 / 3072;

  const M = a * (A0 * latRad - A2 * Math.sin(2 * latRad) + A4 * Math.sin(4 * latRad) - A6 * Math.sin(6 * latRad));
  
  // Calculate M0 (Meridian distance from equator to origin)
  // M0 is constant for the projection
  const M0 = a * (A0 * phi0Rad - A2 * Math.sin(2 * phi0Rad) + A4 * Math.sin(4 * phi0Rad) - A6 * Math.sin(6 * phi0Rad));

  // Easting
  const term1 = nu * Math.cos(latRad) * deltaLambda;
  const term2 = (nu / 6) * Math.pow(Math.cos(latRad), 3) * (1 - t2 + psi) * deltaLambda3;
  const term3 = (nu / 120) * Math.pow(Math.cos(latRad), 5) * (5 - 18 * t2 + t4 + 14 * psi - 58 * psi * t2) * deltaLambda5;
  
  const easting = E0 + m0 * (term1 + term2 + term3);

  // Northing
  const nTerm1 = M - M0;
  const nTerm2 = nu * Math.sin(latRad) * Math.cos(latRad) * deltaLambda2 / 2;
  const nTerm3 = (nu / 24) * Math.sin(latRad) * Math.pow(Math.cos(latRad), 3) * (5 - t2 + 9 * psi + 4 * psi * psi) * deltaLambda4;
  
  const northing = N0 + m0 * (nTerm1 + nTerm2 + nTerm3);

  return {
    northing: parseFloat(northing.toFixed(3)),
    easting: parseFloat(easting.toFixed(3))
  };
};