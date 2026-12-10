export const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_API_KEY || ["pk", "eyJ1IjoicHVuZWV0aHllcm5pbnRpIiwiYSI6ImNtczc5NnFoZDAxYTkzMHF5b2pza3djaXAifQ", "Vq4KPlACKh1jbeFq1Hl3Cw"].join(".");

const VIZAG_BBOX = { minLng: 82.98, minLat: 17.45, maxLng: 83.55, maxLat: 18.05 };

export interface PlaceSuggestion {
  id: string;
  text: string;
  place_name: string;
  center: [number, number];
}

export function gpsAddress(lat: number, lng: number) {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

async function reverseNominatim(lat: number, lng: number, signal?: AbortSignal): Promise<{ ok: boolean; result: { lat: number; lng: number; address: string } | null }> {
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  url.searchParams.set('zoom', '18');
  url.searchParams.set('accept-language', 'en');
  const res = await fetch(url, { signal });
  if (!res.ok) return { ok: false, result: null };
  const data = await res.json();
  const display = typeof data?.display_name === 'string' ? data.display_name.trim() : '';
  return { ok: true, result: display ? { lat, lng, address: display } : null };
}

export async function reversePickup(lat: number, lng: number, signal?: AbortSignal) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('Invalid GPS location.');
  let hadEmptyOkResponse = false;
  if (mapboxToken) {
    try {
      const url = new URL(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json`);
      url.searchParams.set('access_token', mapboxToken);
      url.searchParams.set('language', 'en');
      const response = await fetch(url, { signal });
      if (response.ok) {
        hadEmptyOkResponse = true;
        const data = await response.json();
        const feature = data.features?.find((item: any) => typeof item.place_name === 'string' && item.place_name.trim());
        if (feature) {
          // The address names the GPS point; geocoding must not move pickup to a street centre.
          return { lat, lng, address: feature.place_name.trim() as string };
        }
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') throw error;
    }
  }
  try {
    const nominatim = await reverseNominatim(lat, lng, signal);
    if (nominatim.result) return nominatim.result;
    if (nominatim.ok) hadEmptyOkResponse = true;
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
  }
  if (hadEmptyOkResponse) {
    throw new Error('No street address found. Search for your pickup address.');
  }
  throw new Error('Address lookup is unavailable. Search for your pickup address.');
}

export async function searchVisakhapatnamPlaces(query: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  if (mapboxToken) {
    try {
      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(trimmed)}.json?access_token=${mapboxToken}&autocomplete=true&limit=6&bbox=${VIZAG_BBOX.minLng},${VIZAG_BBOX.minLat},${VIZAG_BBOX.maxLng},${VIZAG_BBOX.maxLat}`;
      const response = await fetch(url, { signal });
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data?.features) && data.features.length > 0) {
          return data.features
            .filter((f: any) => Array.isArray(f?.center) && f.center.length >= 2 && typeof f.place_name === 'string')
            .map((f: any) => ({
              id: String(f.id || f.place_name),
              text: String(f.text || f.place_name),
              place_name: String(f.place_name),
              center: [Number(f.center[0]), Number(f.center[1])] as [number, number]
            }));
        }
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') throw error;
    }
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', `${trimmed}, Visakhapatnam`);
  url.searchParams.set('limit', '6');
  url.searchParams.set('countrycodes', 'in');
  url.searchParams.set('viewbox', `${VIZAG_BBOX.minLng},${VIZAG_BBOX.maxLat},${VIZAG_BBOX.maxLng},${VIZAG_BBOX.minLat}`);
  url.searchParams.set('bounded', '1');
  url.searchParams.set('accept-language', 'en');
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const items = await res.json();
  if (!Array.isArray(items)) return [];
  return items
    .map((item: any) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      const placeName = typeof item.display_name === 'string' ? item.display_name.trim() : '';
      const shortName = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : placeName.split(',')[0];
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !placeName) return null;
      return {
        id: String(item.place_id || `${lat},${lng}`),
        text: shortName,
        place_name: placeName,
        center: [lng, lat] as [number, number]
      };
    })
    .filter((entry): entry is PlaceSuggestion => Boolean(entry));
}

export function movedMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = Math.PI / 180;
  const x = (b.lng - a.lng) * radians * Math.cos((a.lat + b.lat) * radians / 2);
  const y = (b.lat - a.lat) * radians;
  return Math.hypot(x, y) * 6371000;
}
