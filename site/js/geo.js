// Local metric frame used by the whole app: x = metres east, z = metres south of ORIGIN, y = up.
export const ORIGIN = { lat: 52.1310, lon: -106.6330 };
export const K_LON = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180);
export const K_LAT = 110574;

export const toLocal = (lat, lon) => ({ x: (lon - ORIGIN.lon) * K_LON, z: -(lat - ORIGIN.lat) * K_LAT });
export const toLatLon = (x, z) => ({ lat: ORIGIN.lat - z / K_LAT, lon: ORIGIN.lon + x / K_LON });

// Compass heading (degrees clockwise from north) <-> unit direction in the x/z plane.
export const headingToDir = h => ({ x: Math.sin(h * Math.PI / 180), z: -Math.cos(h * Math.PI / 180) });
export const dirToHeading = (x, z) => (Math.atan2(x, -z) * 180 / Math.PI + 360) % 360;

// Web Mercator tile maths, for the satellite ground.
export const lonToTileX = (lon, z) => (lon + 180) / 360 * 2 ** z;
export const latToTileY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
export const tileXToLon = (x, z) => x / 2 ** z * 360 - 180;
export const tileYToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
