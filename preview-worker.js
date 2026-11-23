export default { fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) {
    if (env.API_ORIGIN) {
      let backend;
      try { backend = new URL(env.API_ORIGIN); }
      catch { return Response.json({ error: 'The live API origin is misconfigured.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } }); }
      if (!['http:', 'https:'].includes(backend.protocol) || backend.pathname !== '/' || backend.search || backend.hash || backend.username || backend.password) {
        return Response.json({ error: 'The live API origin must be an HTTP(S) origin.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
      }
      return fetch(new Request(new URL(`${url.pathname}${url.search}`, backend.origin), request));
    }
    return Response.json({ preview: true, user: null, googleClientId: null, error: 'Live roasts require the configured Express app.' }, { status: url.pathname === '/api/session' ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (url.pathname === '/') {
    url.pathname = '/index.html';
    return env.ASSETS.fetch(new Request(url, request));
  }
  return env.ASSETS.fetch(request);
} };
