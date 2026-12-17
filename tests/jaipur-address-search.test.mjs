import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {GET} from '../app/api/jaipur-address-search/route.js';
import {JAIPUR_BOUNDS} from '../public/lib/jaipur-zone.js';

test('Jaipur address search biases predictions, expands named places and validates each selected point', async t => {
  const settings = {DATABASE_URL: process.env.DATABASE_URL, GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY};
  t.after(() => {
    for (const [name, value] of Object.entries(settings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  process.env.DATABASE_URL = 'postgres://localhost/moveroute_test';
  process.env.GOOGLE_PLACES_API_KEY = 'example-key';
  let hits = 2;
  t.mock.method(pg.Pool.prototype, 'query', async sql => {
    if (sql.startsWith('SELECT a.id')) return {rows: [{id: 'customer-1', role: 'customer'}]};
    if (sql.startsWith('INSERT INTO request_limits')) return {rows: [{hits}]};
    throw Error('Unexpected database access');
  });

  const [[south, west], [north, east]] = JAIPUR_BOUNDS;
  const request = (query, signedIn = true, extra = {}) => new Request('https://moveroute.test/api/jaipur-address-search?' + new URLSearchParams({q: query, ...extra}), {
    headers: signedIn ? {Cookie: 'moveroute_session=' + 'a'.repeat(64)} : {}
  });

  const google = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if(url instanceof URL){
      assert.equal(url.hostname,'maps.googleapis.com');
      assert.equal(url.searchParams.get('key'),'example-key');
      if(!url.searchParams.has('place_id'))assert.equal(url.searchParams.get('latlng'),'26.88,75.78');
      const outside=url.searchParams.get('place_id')==='outside';
      return Response.json({status:'OK',results:[{formatted_address:'Shanti Nagar, Jaipur',geometry:{location:{lat:outside?28:26.88,lng:75.78}}}]});
    }
    if(url.endsWith(':searchText')){
      assert.equal(JSON.parse(options.body).textQuery,'bakery, Jaipur');
      return Response.json({places:[
        {id:'local',displayName:{text:'Bakery'},formattedAddress:'Jaipur',location:{latitude:26.88,longitude:75.78}},
        {id:'outside',displayName:{text:'Bakery'},formattedAddress:'Delhi',location:{latitude:28.7,longitude:77.1}}
      ]});
    }
    assert.equal(url, 'https://places.googleapis.com/v1/places:autocomplete');
    assert.equal(options.headers['X-Goog-Api-Key'], 'example-key');
    assert.equal(options.cache, 'no-store');
    assert.deepEqual(JSON.parse(options.body).locationBias.rectangle, {
      low: {latitude: south, longitude: west},
      high: {latitude: north, longitude: east}
    });
    assert.equal(JSON.parse(options.body).input, 'शांति नगर');
    return Response.json({suggestions: [
      {placePrediction: {placeId: 'jaipur-1', text: {text: 'Shanti Nagar, Jaipur'}, structuredFormat: {
        mainText: {text: 'Shanti Nagar'}, secondaryText: {text: 'Jaipur'}
      }}},
      {placePrediction: {placeId: 'jaipur-2', text: {text: 'Shanti Nagar, Sanganer, Jaipur'}}}
    ]});
  });

  const response = await GET(request('शांति नगर'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), {places: [
    {id: 'jaipur-1', name: 'Shanti Nagar', area: 'Jaipur'},
    {id: 'jaipur-2', name: 'Shanti Nagar, Sanganer, Jaipur', area: ''}
  ]});

  assert.deepEqual(await (await GET(request('bakery',true,{mode:'more'}))).json(), {places:[
    {id:'local',name:'Bakery',area:'Jaipur'}
  ]});
  assert.deepEqual(await (await GET(request('',true,{placeId:'local'}))).json(), {
    place:{label:'Shanti Nagar, Jaipur',lat:26.88,lng:75.78}
  });
  assert.equal((await GET(request('',true,{placeId:'outside'}))).status,422);
  assert.equal((await GET(request('',true,{placeId:'invalid id'}))).status,400);
  const gps = (lat, lng, signedIn = true) => request('', signedIn, {mode:'reverse',lat,lng});
  assert.deepEqual(await (await GET(gps(26.88,75.78))).json(), {label:'Shanti Nagar, Jaipur'});
  assert.equal((await GET(gps(28.7,77.1))).status,422);
  assert.equal((await GET(gps(26.88,75.78,false))).status,401);
  assert.equal((await GET(request('Jaipur', false))).status, 401);
  assert.deepEqual(await (await GET(request('RJ'))).json(), {places: []});
  hits = 101;
  assert.equal((await GET(request('Jaipur'))).status, 429);
  delete process.env.GOOGLE_PLACES_API_KEY;
  assert.equal((await GET(request('Jaipur'))).status, 503);
  assert.equal(google.mock.callCount(), 5);
});
