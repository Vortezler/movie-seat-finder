// Location helpers. Errors are Error objects whose `code` the UI maps to a friendly message.
const fail = (code, message) => Object.assign(new Error(message), { code });

/** ZIP -> { lat, lng, label } via zippopotam.us (free, keyless, CORS-enabled). */
export async function lookupZip(zip, fetchImpl = globalThis.fetch?.bind(globalThis)) {
  const clean = String(zip ?? '').trim();
  if (!/^\d{5}$/.test(clean)) throw fail('zip-invalid', 'Enter a 5-digit ZIP code.');
  let res;
  try {
    res = await fetchImpl(`https://api.zippopotam.us/us/${clean}`);
  } catch {
    throw fail('zip-network', 'Could not reach the ZIP lookup. Check your connection.');
  }
  if (res.status === 404) throw fail('zip-not-found', `No place found for ZIP ${clean}.`);
  if (!res.ok) throw fail('zip-network', 'ZIP lookup failed. Try again in a moment.');
  const data = await res.json();
  const place = data.places?.[0];
  if (!place) throw fail('zip-not-found', `No place found for ZIP ${clean}.`);
  return {
    lat: Number(place.latitude),
    lng: Number(place.longitude),
    label: `${place['place name']}, ${place['state abbreviation']}`,
  };
}

/** Browser geolocation with a 10 second timeout. */
export function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(fail('geo-unsupported', 'This browser cannot share your location. Enter a ZIP code instead.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'your location' }),
      (err) => {
        const denied = err.code === err.PERMISSION_DENIED;
        reject(fail(denied ? 'geo-denied' : 'geo-failed', denied
          ? 'Location permission was denied. Enter a ZIP code instead.'
          : 'Could not get your location. Enter a ZIP code instead.'));
      },
      { timeout: 10000, maximumAge: 300000 },
    );
  });
}
