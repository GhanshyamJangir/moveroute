import {loadUser, withinLimit} from '../../../lib/auth.js';
import {getDb} from '../../../lib/db.js';
import {JAIPUR_BOUNDS, inJaipur} from '../../../public/lib/jaipur-zone.js';

export const runtime = 'nodejs';

const [[south, west], [north, east]] = JAIPUR_BOUNDS;
const locationBias = {
  rectangle: {
    low: {latitude: south, longitude: west},
    high: {latitude: north, longitude: east}
  }
};
const placesUrl = 'https://places.googleapis.com/v1/places';
const result = (value, status = 200) => Response.json(value, {
  status,
  headers: {'Cache-Control': 'private, no-store'}
});

async function googleJson(url, request, options, operation) {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(6500)])
  });
  if (!response.ok) {
    console.warn('Jaipur address provider', operation, response.status);
    throw Error('Google address search is unavailable. Try again shortly.');
  }
  return response.json();
}

async function autocomplete(request, key, input) {
  const data = await googleJson(placesUrl + ':autocomplete', request, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat'
    },
    body: JSON.stringify({input, includedRegionCodes: ['in'], regionCode: 'in', locationBias})
  }, 'autocomplete');
  return (data.suggestions || []).flatMap(({placePrediction: place}) => {
    if (!place?.placeId || !place.text?.text) return [];
    return [{
      id: place.placeId,
      name: place.structuredFormat?.mainText?.text || place.text.text,
      area: place.structuredFormat?.secondaryText?.text || ''
    }];
  });
}

async function searchMore(request, key, query) {
  const textQuery = /jaipur|जयपुर/i.test(query) ? query : query + ', Jaipur';
  const data = await googleJson(placesUrl + ':searchText', request, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location'
    },
    body: JSON.stringify({textQuery, regionCode: 'in', locationBias, pageSize: 10})
  }, 'text search');
  return (data.places || []).flatMap(place => {
    if (!place.id || !inJaipur(place.location?.latitude, place.location?.longitude)) return [];
    const area = place.formattedAddress || '';
    const name = place.displayName?.text || area;
    return name ? [{id: place.id, name, area: name === area ? '' : area}] : [];
  });
}

async function resolvePlace(request, key, placeId) {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({place_id: placeId, key, region: 'in'});
  const data = await googleJson(url, request, {}, 'geocoding');
  if (data.status === 'ZERO_RESULTS') return result({error: 'No exact address found. Choose a nearby result.'}, 422);
  if (data.status !== 'OK') {
    console.warn('Jaipur address provider geocoding', data.status);
    return result({error: 'Could not confirm this address. Check that Geocoding API is enabled and allowed on the key.'}, 503);
  }
  const place = data.results?.[0];
  const {lat, lng} = place?.geometry?.location || {};
  if (!inJaipur(lat, lng)) return result({error: 'Choose an address within the Jaipur service area.'}, 422);
  if (!place?.formatted_address) return result({error: 'Choose a more specific address.'}, 422);
  return result({place: {label: place.formatted_address.slice(0, 240), lat, lng}});
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const query = (params.get('q') || '').trim().slice(0, 120);
  const placeId = params.get('placeId');
  const full = params.get('mode') === 'more';
  const reverse = params.get('mode') === 'reverse';
  const gps = {lat:params.get('lat'),lng:params.get('lng')};
  if (reverse && !inJaipur(gps.lat,gps.lng)) return result({error:'Choose a pickup location within Jaipur.'},422);
  if (placeId !== null && !/^[A-Za-z0-9_-]{1,512}$/.test(placeId)) {
    return result({error: 'Invalid location.'}, 400);
  }
  if (!reverse && !placeId && query.length < 3) return result({places: []});

  try {
    const db = getDb();
    const user = await loadUser(db, request);
    if (user?.role !== 'customer') return result({error: 'Sign in to search for an address.'}, 401);

    const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
    if (!key) return result({error: 'Google address search is not configured.'}, 503);

    const [scope, limit] = reverse ? ['reverse', 20] : placeId ? ['resolve', 25] : full ? ['more', 12] : ['autocomplete', 100];
    if (!await withinLimit(db, request, 'google-jaipur-' + scope, limit, user.id)) {
      return result({error: 'Too many searches. Try again shortly.'}, 429);
    }

    if (reverse) {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.search = new URLSearchParams({latlng:Number(gps.lat)+','+Number(gps.lng),key,region:'in'});
      const data = await googleJson(url, request, {}, 'reverse geocoding');
      return result({label:data.status==='OK'?data.results?.[0]?.formatted_address?.slice(0,240)||null:null});
    }
    if (placeId) return await resolvePlace(request, key, placeId);
    const places = await (full ? searchMore(request, key, query) : autocomplete(request, key, query));
    return result({places});
  } catch {
    return result({error: 'Google address search is unavailable. Try again shortly.'}, 503);
  }
}
