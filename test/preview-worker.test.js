import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../preview-worker.js';

test('Worker proxies API requests to the configured Express origin', async t => {
  const upstreamRequests = [];
  t.mock.method(globalThis, 'fetch', async request => {
    upstreamRequests.push(request);
    return Response.json({ googleClientId: 'public-client-id', user: null });
  });
  const request = new Request('https://resr.example/api/session?source=web', {
    headers: { origin: 'https://resr.example', cookie: 'resr_session=token' }
  });
  const env = { API_ORIGIN: 'https://api.resr.example' };
  const response = await worker.fetch(request, env);
  const loginBody = { credential: 'google-id-token' };
  const login = await worker.fetch(new Request('https://resr.example/api/login', {
    method: 'POST',
    headers: { origin: 'https://resr.example', 'content-type': 'application/json' },
    body: JSON.stringify(loginBody)
  }), env);

  assert.equal(response.status, 200);
  assert.equal(upstreamRequests[0].url, 'https://api.resr.example/api/session?source=web');
  assert.equal(upstreamRequests[0].headers.get('origin'), 'https://resr.example');
  assert.equal(upstreamRequests[0].headers.get('cookie'), 'resr_session=token');
  assert.equal((await response.json()).googleClientId, 'public-client-id');
  assert.equal(login.status, 200);
  assert.equal(upstreamRequests[1].url, 'https://api.resr.example/api/login');
  assert.equal(upstreamRequests[1].method, 'POST');
  assert.deepEqual(JSON.parse(await upstreamRequests[1].text()), loginBody);
});

test('Worker rejects API origins that are not HTTP(S) origins', async () => {
  const request = new Request('https://resr.example/api/session');
  const response = await worker.fetch(request, { API_ORIGIN: 'https://api.resr.example/internal' });

  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /HTTP\(S\) origin/);
});

test('Worker serves the roaster page from static assets', async () => {
  let assetRequest;
  const request = new Request('https://resr.example/roaster.html?mode=resume');
  const response = await worker.fetch(request, { ASSETS: { fetch: async forwarded => {
    assetRequest = forwarded;
    return new Response('roaster page');
  } } });

  assert.equal(new URL(assetRequest.url).pathname, '/roaster.html');
  assert.equal(new URL(assetRequest.url).search, '?mode=resume');
  assert.equal(await response.text(), 'roaster page');
});
