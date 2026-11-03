// Location helpers for the area view and site analysis: maps links to coordinates, coordinates to local metres,
// and where the sun is. Pure functions, used on the server and in the browser.

export type LatLng = { lat: number; lng: number };

// Google Maps links carry the point in a few forms: /place/LAT,LNG, ?q=LAT,LNG, @LAT,LNG,zoom, !3dLAT!4dLNG.
// Plain "26.21, 50.58" typed by hand works too.
export function parseLatLng(text: string): LatLng | null {
  const t = decodeURIComponent(text);
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|query|ll|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /\/place\/(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/];
  for (const p of pats) {
    const m = t.match(p);
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

// Metres east (x) and north (y) of an origin. Accurate to centimetres over a few hundred metres.
export function toLocal(o: LatLng, p: LatLng) {
  return { x: (p.lng - o.lng) * Math.cos((o.lat * Math.PI) / 180) * 111320, y: (p.lat - o.lat) * 110540 };
}

// Compass name of a bearing in degrees clockwise from north.
const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const bearingOf = (x: number, y: number) => ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;

// Sun position (NOAA approximation): azimuth clockwise from north and altitude, in degrees, for a local solar hour.
export function sunAt(lat: number, dayOfYear: number, solarHour: number) {
  const r = Math.PI / 180;
  const decl = 23.44 * Math.sin(r * (360 / 365) * (dayOfYear - 81));
  const ha = 15 * (solarHour - 12);
  const sinAlt = Math.sin(lat * r) * Math.sin(decl * r) + Math.cos(lat * r) * Math.cos(decl * r) * Math.cos(ha * r);
  const alt = Math.asin(sinAlt) / r;
  const cosAz = (Math.sin(decl * r) - Math.sin(alt * r) * Math.sin(lat * r)) / (Math.cos(alt * r) * Math.cos(lat * r));
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / r;
  if (ha > 0) az = 360 - az;
  return { az, alt };
}

export const SEASONS = { summer: 172, equinox: 80, winter: 355 } as const;

// The reverse of toLocal: metres east and north of the origin back to a point.
export function fromLocal(o: LatLng, x: number, y: number): LatLng {
  return { lat: o.lat + y / 110540, lng: o.lng + x / (Math.cos((o.lat * Math.PI) / 180) * 111320) };
}

// The latitude/longitude box that holds a circle of r metres around a point.
export function boxAround(o: LatLng, r: number) {
  const dLat = r / 110540, dLng = r / (Math.cos((o.lat * Math.PI) / 180) * 111320);
  return { minLat: o.lat - dLat, maxLat: o.lat + dLat, minLng: o.lng - dLng, maxLng: o.lng + dLng };
}

// Web map tile (x, y) at a zoom level holding a point; zoom 16 tiles are about 550 m across in Bahrain.
export function tileOf(p: LatLng, z = 16) {
  const n = 2 ** z, r = (p.lat * Math.PI) / 180;
  return { z, x: Math.floor(((p.lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
}
