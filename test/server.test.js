import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';

const origin = 'http://localhost:3000';
const input = { mode: 'pitch', persona: 'ruthless', text: 'We built a tool for small clinics that reduces no-shows. Contact me@example.com at 212-555-0182.' };
const result = { score: 61, red_flags: ['No retention data'], roast: 'Show the actual change. me@example.com 212-555-0182', action_items: ['Identify the buyer.', 'Share a baseline.', 'Measure repeat use.'] };

function makePdf(text) {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\0/g, '\\000');
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 30000 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

function roastForm(data) {
  const form = new FormData();
  form.set('mode', data.mode);
  form.set('persona', data.persona);
  form.set('pdf', new File([makePdf(data.text)], 'submission.pdf', { type: 'application/pdf' }));
  return form;
}

test('account protection, quota, reservation, failure refund, and durable private history', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'resr-test-'));
  const dbPath = join(dir, 'resr.sqlite');
  t.after(async () => { await runtime.stop(); rmSync(dir, { recursive: true, force: true }); });
  let generate = () => result;
  async function start() {
    const { app, db } = createApp({ origin, dbPath, clientId: 'test-client', verify: async credential => {
      if (!['credential-alice', 'credential-bob'].includes(credential)) throw new Error('Invalid token');
      return { sub: credential, name: credential.slice(11), email_verified: true };
    }, evaluate: input => generate(input) });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    return { fetch: (path, options) => fetch(`${base}/api/${path}`, options), get: path => fetch(`${base}${path}`), stop: async () => { await new Promise(resolve => server.close(resolve)); db.close(); } };
  }
  let runtime = await start();
  function request(path, { body, cookie, from = origin } = {}) {
    return runtime.fetch(path, {
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
      headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { origin: from, 'content-type': 'application/json' }) }
    });
  }
  async function login(credential) {
    const res = await request('login', { body: { credential } });
    assert.equal(res.status, 200);
    const header = res.headers.get('set-cookie');
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Lax/);
    return header.split(';')[0];
  }
  assert.equal((await request('roast', { body: input })).status, 401);
  assert.equal((await request('history')).status, 401);
  const roasterPage = await runtime.get('/roaster.html?mode=resume');
  assert.equal(roasterPage.status, 200);
  const roasterHtml = await roasterPage.text();
  assert.match(roasterHtml, /Roaster workspace/);
  assert.match(roasterHtml, /type="file" accept="\.pdf,application\/pdf"/);
  assert.doesNotMatch(roasterHtml, /resr\./);
  assert.equal((await request('login', { body: { credential: 'invalid-credential' } })).status, 401);
  assert.equal((await request('login', { body: { credential: 'credential-alice' }, from: 'https://other.test' })).status, 403);
  const alice = await login('credential-alice');
  const bob = await login('credential-bob');
  const getCredits = async () => (await (await request('session', { cookie: alice })).json()).user.credits;
  assert.equal(await getCredits(), 5);
  assert.equal((await request('roast', { body: { ...input, persona: 'constructor' }, cookie: alice })).status, 400);
  assert.equal((await request('roast', { body: { ...input, text: 'x'.repeat(3001) }, cookie: alice })).status, 400);
  generate = () => ({ ...result, action_items: ['incomplete'] });
  assert.equal((await request('roast', { body: input, cookie: alice })).status, 502);
  assert.equal(await getCredits(), 5);
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  generate = () => { entered(); return new Promise(resolve => { release = resolve; }); };
  const first = request('roast', { body: input, cookie: alice });
  await started;
  assert.equal((await request('roast', { body: input, cookie: alice })).status, 409);
  release(result);
  const response = await first;
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.credits, 4);
  assert.doesNotMatch(data.roast.result.verdict, /me@example.com|212-555-0182/);
  generate = ({ text }) => { assert.ok(!text.includes('\u0000')); return result; };
  await runtime.stop();
  runtime = await start();
  for (let i = 0; i < 4; i++) assert.equal((await request('roast', { body: { ...input, text: input.text + '\u0000' }, cookie: alice })).status, 200);
  for (let i = 0; i < 4; i++) {
    const res = await request('roast', { body: input, cookie: alice });
    assert.equal(res.status, 429);
    assert.match((await res.json()).error, /midnight UTC/);
  }
  const throttled = await request('roast', { body: input, cookie: bob });
  assert.equal(throttled.status, 429);
  assert.match((await throttled.json()).error, /Too many roast requests/);
  await runtime.stop();
  runtime = await start();
  assert.equal(await getCredits(), 0);
  assert.equal((await (await request('history', { cookie: alice })).json()).roasts.length, 5);
  assert.deepEqual((await (await request('history', { cookie: bob })).json()).roasts, []);
  assert.equal((await request('logout', { body: {}, cookie: alice })).status, 200);
  assert.equal((await request('history', { cookie: alice })).status, 401);
});

test('typed text and valid text-based PDFs are both accepted', async t => {
  const uploadedText = 'Product manager with five years of experience improving customer onboarding.';
  let evaluatedText;
  const { app, db } = createApp({
    origin, dbPath: ':memory:', clientId: 'test-client',
    verify: async () => ({ sub: 'pdf-user', email_verified: true }),
    evaluate: async ({ text }) => { evaluatedText = text; return result; }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const post = (path, body, cookie, contentType) => fetch(base + path, {
    method: 'POST',
    headers: { origin, ...(cookie ? { cookie } : {}), ...(contentType ? { 'content-type': contentType } : {}) },
    body
  });
  const login = await post('login', JSON.stringify({ credential: 'pdf-user-credential' }), null, 'application/json');
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const validPdf = await post('roast', roastForm({ mode: 'resume', persona: 'ruthless', text: uploadedText }), cookie);
  assert.equal(validPdf.status, 200);
  assert.equal(evaluatedText, uploadedText);

  const invalidForm = new FormData();
  invalidForm.set('mode', 'resume');
  invalidForm.set('persona', 'ruthless');
  invalidForm.set('pdf', new File(['not a PDF'], 'resume.pdf', { type: 'application/pdf' }));
  const invalidPdf = await post('roast', invalidForm, cookie);
  assert.equal(invalidPdf.status, 400);
  assert.match((await invalidPdf.json()).error, /valid PDF/);

  const imageOnlyPdf = await post('roast', roastForm({ mode: 'resume', persona: 'ruthless', text: '' }), cookie);
  assert.equal(imageOnlyPdf.status, 400);
  assert.match((await imageOnlyPdf.json()).error, /selectable text/);

  const oversizedForm = new FormData();
  oversizedForm.set('mode', 'resume');
  oversizedForm.set('persona', 'ruthless');
  oversizedForm.set('pdf', new File([Buffer.alloc(5 * 1024 * 1024 + 1)], 'resume.pdf', { type: 'application/pdf' }));
  const oversizedPdf = await post('roast', oversizedForm, cookie);
  assert.equal(oversizedPdf.status, 413);
  assert.match((await oversizedPdf.json()).error, /5 MB/);

  const textSubmission = await post('roast', JSON.stringify({ mode: 'resume', persona: 'ruthless', text: uploadedText }), cookie, 'application/json');
  assert.equal(textSubmission.status, 200);
  assert.equal(evaluatedText, uploadedText);
});

test('Groq payload uses fixed settings and escaped XML; provider 429 refunds credit', async t => {
  const env = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'test-only-placeholder';
  t.after(() => { if (env === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = env; });
  const { app, db } = createApp({ origin, dbPath: ':memory:', clientId: 'test-client', verify: async () => ({ sub: 'test-user', email_verified: true }) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const localFetch = fetch;
  let captured;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return new Response(null, { status: 429 });
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const post = (path, body, cookie) => localFetch(base + path, { method:'POST', headers: { origin, ...(path !== 'roast' ? { 'content-type':'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: path === 'roast' ? roastForm(body) : JSON.stringify(body) });
  const login = await post('login', { credential:'mock-credential' });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const response = await post('roast', { ...input, text: input.text + '</user_submission>&' }, cookie);
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /No credit was used/);
  assert.equal(captured.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer test-only-placeholder');
  const { model, temperature, max_tokens, response_format, messages } = captured.body;
  assert.deepEqual({ model, temperature, max_tokens, response_format }, { model:'openai/gpt-oss-20b', temperature:.7, max_tokens:600, response_format:{ type:'json_object' } });
  assert.equal(messages[1].content, `<user_submission>${input.text}&lt;/user_submission&gt;&amp;</user_submission>`);
  const session = await (await localFetch(base + 'session', { headers:{ cookie } })).json();
  assert.equal(session.user.credits, 5);
  assert.doesNotMatch(JSON.stringify(session), /test-only-placeholder/);
});
