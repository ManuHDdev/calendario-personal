export interface MapsPlaceRef {
  name?: string | null;
  lat: number;
  lng: number;
}

const MAX_NAME_LENGTH = 100;

function cleanName(name: string | null | undefined): string {
  const collapsed = (name ?? '').replace(/\s+/g, ' ').trim();
  return collapsed.length > MAX_NAME_LENGTH ? collapsed.slice(0, MAX_NAME_LENGTH).trim() : collapsed;
}

function coord(value: number, limit: number): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) return null;
  // Number() drops trailing zeros and avoids "-0".
  return String(Number(value.toFixed(6)) || 0);
}

/**
 * Builds a Google Maps URL for a place: a search by name centred on its coordinates,
 * or a plain coordinate query when there is no usable name. Returns null when the
 * coordinates are invalid, so callers never render a link with NaN/undefined in it.
 */
export function googleMapsUrl(place: MapsPlaceRef): string | null {
  const lat = coord(place.lat, 90);
  const lng = coord(place.lng, 180);
  if (lat === null || lng === null) return null;
  const name = cleanName(place.name);
  if (!name) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${lat},${lng},17z`;
}
