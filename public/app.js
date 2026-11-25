const $ = (selector) => document.querySelector(selector);
const submission = $('#submission');
const pdfFile = $('#pdf-file');
const names = { ruthless: 'Ruthless', recruiter: 'Exhausted Recruiter', mentor: 'Hyper-Supportive Mentor' };
const samples = {
  resume: 'Alex Morgan — Marketing Associate\n\nResults-driven team player with a passion for innovation. Helped manage social media campaigns and collaborated with cross-functional stakeholders to optimize engagement. Responsible for weekly reporting and assisted with launching a new email newsletter. Excellent communication skills and a self-starter mindset.',
  pitch: 'Meet SyncSpace, the revolutionary AI-powered productivity platform for everyone. We’re disrupting collaboration with an all-in-one solution that leverages synergies and unlocks team potential. Our total addressable market is every knowledge worker on earth. We have an MVP and are raising $2M to scale quickly.'
};
const examples = {
  resume: { score: 42, flags: ['Results-driven', 'Team player', 'No measurable outcomes'], verdict: 'This résumé says you optimize engagement but never tells me whether engagement noticed. “Results-driven” is doing a lot of driving for a document that refuses to show its mileage.', actions: ['Rewrite one campaign bullet with a baseline, a timeframe, and the actual change in engagement.', 'Name the piece of the newsletter launch you personally owned.', 'Replace “excellent communication skills” with one example of a decision your reporting helped make.'] },
  pitch: { score: 31, flags: ['Revolutionary', 'All-in-one', 'Undefined customer'], verdict: '“Everyone” isn’t a customer segment; it’s a sign you haven’t picked one. And until I see repeat usage, $2M to scale is just a very expensive way to find out what people want.', actions: ['Name one buyer and describe the task they currently pay to solve.', 'Show how many pilot users came back in week four.', 'Tie the $2M raise to a milestone with a date and a measurable target.'] }
};
let mode = 'resume', judge = 'ruthless', session = {}, pending = false, activeRequest, readyGoogle;
const formNote = $('#form-note');
const maxPdfBytes = 5 * 1024 * 1024;
const updateCounter = () => { $('#counter').textContent = `${submission.value.length.toLocaleString('en-US')} / 3,000`; };
const updatePdfName = () => { $('#pdf-name').textContent = pdfFile.files[0] ? `${pdfFile.files[0].name} · ${(pdfFile.files[0].size / 1024 / 1024).toFixed(1)} MB` : ''; };
const run = $('#run');
const stripControls = text => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
let cooldownUntil = 0, cooldownTimer;
function updateRun() {
  const seconds = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
  run.disabled = pending || seconds > 0;
  run.querySelector('span').textContent = pending ? 'Roasting…' : seconds ? `Try again in ${seconds}s` : `Roast my ${mode}`;
  clearTimeout(cooldownTimer);
  if (seconds) cooldownTimer = setTimeout(updateRun, 200);
}
submission.addEventListener('input', () => {
  const clean = stripControls(submission.value);
  if (clean !== submission.value) {
    const start = stripControls(submission.value.slice(0, submission.selectionStart)).length;
    const end = stripControls(submission.value.slice(0, submission.selectionEnd)).length;
    submission.value = clean;
    submission.setSelectionRange(start, end);
  }
  updateCounter(); formNote.textContent = '';
});
pdfFile.addEventListener('change', () => { updatePdfName(); formNote.textContent = ''; });
const setPressed = (selector, key, value) => document.querySelectorAll(selector).forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset[key] === value)));
document.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
  if (mode === btn.dataset.mode) return;
  mode = btn.dataset.mode;
  setPressed('[data-mode]', 'mode', mode);
  document.querySelectorAll('[data-nav-mode]').forEach(item => item.setAttribute('aria-current', String(item.dataset.navMode === mode)));
  $('#input-label').textContent = `Your ${mode}`;
  submission.placeholder = `Type or paste your ${mode} here…`;
  updateRun();
  formNote.textContent = '';
}));
document.querySelectorAll('[data-judge]').forEach(btn => btn.addEventListener('click', () => { judge = btn.dataset.judge; setPressed('[data-judge]', 'judge', judge); }));
$('#sample').addEventListener('click', () => {
  submission.value = samples[mode];
  pdfFile.value = '';
  updateCounter(); updatePdfName();
  formNote.textContent = '';
  submission.focus();
});
const state = (name, label) => {
  ['empty', 'loading', 'result'].forEach(id => { $(`#${id}`).hidden = id !== name; });
  const status = $('#result-status');
  status.lastChild.nodeValue = ` ${label}`;
  status.classList.toggle('active', name !== 'empty');
};
function node(tag, text, cls) { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; }
function showResult(item, example = false) {
  const { score, flags, verdict, actions } = item.result;
  const scoreName = item.mode === 'pitch' ? 'Funding Score' : 'Survivability Score';
  const area = $('#result');
  const header = node('p', `${example ? 'Example verdict · ' : ''}${names[item.persona]}`, 'result-meta');
  const line = node('div', null, 'score-line'); line.append(node('h3', scoreName), node('strong', `${score}%`));
  const track = node('div', null, 'track'), fill = node('div', null, 'fill');
  track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', scoreName); track.setAttribute('aria-valuenow', score); track.append(fill);
  const badges = node('div', null, 'badges');
  (flags.length ? flags : ['None detected']).forEach(flag => badges.append(node('span', flag, 'badge')));
  const list = node('ol'); actions.forEach(action => list.append(node('li', action)));
  const copy = node('button', null, 'quiet');
  const svgNS = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNS, 'svg');
  const use = document.createElementNS(svgNS, 'use');
  icon.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#copy');
  icon.append(use);
  copy.append(icon, node('span', 'Copy Roast to Clipboard'));
  copy.addEventListener('click', async () => {
    const text = `🔥 ${example ? 'Example roast from' : 'Roasted by'} resr | ${names[item.persona]}\n${scoreName}: ${score}%\n\nRed flags: ${flags.join(', ') || 'None detected'}\n\nThe verdict: ${verdict}\n\nNext draft:\n${actions.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;
    const label = copy.querySelector('span');
    try { await navigator.clipboard.writeText(text); label.textContent = 'Copied to clipboard'; }
    catch { const popup = node('dialog'); const heading = node('h2', 'Copy your roast'); const field = node('textarea'); field.value = text; field.readOnly = true; field.setAttribute('aria-label', 'Roast to copy'); const close = node('button', 'Done', 'quiet'); close.onclick = () => popup.close(); popup.addEventListener('close', () => popup.remove()); popup.append(heading, field, close); document.body.append(popup); popup.showModal(); field.select(); }
  });
  area.replaceChildren(header, line, track, node('h3', 'Red Flags & Buzzwords'), badges, node('h3', 'The Verdict'), node('p', verdict, 'verdict'), node('h3', 'For your next draft'), list, copy);
  state('result', example ? 'Example verdict' : 'Roast complete');
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${score}%`; }));
}
$('#example').addEventListener('click', () => showResult({ mode, persona: 'ruthless', result: examples[mode] }, true));
async function api(path, body, signal) {
  const formData = body instanceof FormData;
  const response = await fetch(`/api/${path}`, { cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', ...(formData ? {} : { headers: { 'Content-Type': 'application/json' } }), body: formData ? body : JSON.stringify(body) }), signal });
  const data = await response.json();
  if (!response.ok) { const err = new Error(data.error || 'Something went wrong. Try again.'); err.status = response.status; throw err; }
  return data;
}
function showSession(data) {
  session = data;
  const user = session.user;
  for (const id of ['history', 'credits', 'account']) $(`#${id}`).hidden = !user;
  $('#auth span').textContent = user ? 'Sign out' : 'Sign In';
  $('#user-name').textContent = user?.name || '';
  $('#avatar').hidden = !user?.avatar;
  if (user?.avatar) $('#avatar').src = user.avatar; else $('#avatar').removeAttribute('src');
  $('#credits').textContent = user ? `${user.credits} / ${user.dailyLimit} credits` : '';
}
const sessionLoaded = api('session').then(showSession).catch(() => {});
const signDialog = $('#sign-dialog');
async function openSignIn() {
  if (!signDialog.open) signDialog.showModal();
  $('#sign-message').textContent = 'Sign in to run a roast and save it to your history. You get five roasts a day.';
  $('#sign-error').textContent = '';
  await sessionLoaded;
  if (!session.googleClientId) {
    $('#sign-message').textContent = session.preview ? 'Google sign-in isn’t connected in this preview. You can still view an example verdict.' : 'Google sign-in isn’t configured on this server yet.';
    return;
  }
  try {
    if (!readyGoogle) readyGoogle = new Promise((resolve, reject) => {
      const script = node('script'); script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
      const timer = setTimeout(() => { script.remove(); reject(new Error()); }, 12000);
      script.onload = () => { clearTimeout(timer); resolve(); }; script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error()); }; document.head.append(script);
    }).catch(err => { readyGoogle = null; throw err; });
    await readyGoogle;
    window.google.accounts.id.initialize({ client_id: session.googleClientId, callback: async ({ credential }) => {
      try { showSession(await api('login', { credential })); signDialog.close(); }
      catch (err) { $('#sign-error').textContent = err.message; }
    } });
    $('#google-button').replaceChildren();
    window.google.accounts.id.renderButton($('#google-button'), { theme: 'outline', size: 'large', text: 'signin_with' });
  } catch { $('#sign-error').textContent = 'Couldn’t load Google sign-in. Close this window and try again.'; }
}
$('#auth').addEventListener('click', async () => {
  if (!session.user) return openSignIn();
  try { const data = await api('logout', {}); activeRequest?.abort(); showSession(data); $('#result').replaceChildren(); $('#history-list').replaceChildren(); $('#history-dialog').close(); state('empty', 'Awaiting input'); }
  catch (err) { formNote.textContent = err.message; }
});
$('#roast-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending || Date.now() < cooldownUntil) return;
  await sessionLoaded;
  if (pending || Date.now() < cooldownUntil) return;
  if (!session.user) return openSignIn();
  const text = stripControls(submission.value).trim();
  const file = pdfFile.files[0];
  if (Boolean(text) === Boolean(file)) { formNote.textContent = file ? 'Use the text box or a PDF, not both.' : 'Enter text or upload a PDF to continue.'; return; }
  if (text && (text.length < 40 || text.length > 3000)) { formNote.textContent = 'Enter 40–3,000 characters so the judge has enough to work with.'; return; }
  if (file && !(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) { formNote.textContent = 'Only PDF files are supported.'; return; }
  if (file && file.size > maxPdfBytes) { formNote.textContent = 'PDF files must be 5 MB or smaller.'; return; }
  let body;
  if (file) {
    body = new FormData();
    body.set('mode', mode);
    body.set('persona', judge);
    body.set('pdf', file);
  } else body = { mode, persona: judge, text };
  pending = true; cooldownUntil = Date.now() + 10000; activeRequest = new AbortController(); updateRun(); formNote.textContent = '';
  state('loading', 'In the hot seat');
  try {
    const data = await api('roast', body, activeRequest.signal);
    showSession({ ...session, user: { ...session.user, credits: data.credits } });
    showResult(data.roast);
    if (matchMedia('(max-width: 760px)').matches) $('.results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  } catch (err) {
    if (err.name !== 'AbortError') { if (err.status === 401) { showSession({ ...session, user: null }); openSignIn(); } formNote.textContent = err.message; state('empty', 'Awaiting input'); }
  } finally { pending = false; activeRequest = null; updateRun(); }
});
$('#history').addEventListener('click', async () => {
  const dialog = $('#history-dialog'), list = $('#history-list');
  dialog.showModal(); list.textContent = 'Loading your roasts…';
  try {
    const { roasts } = await api('history');
    if (!dialog.open || !session.user) return;
    list.replaceChildren();
    if (!roasts.length) list.textContent = 'No past roasts yet. Your first verdict will show up here.';
    roasts.forEach(item => {
      const btn = node('button', null, 'history-item');
      const modeText = node('strong', item.mode === 'pitch' ? 'Pitch' : 'Resume', 'history-mode');
      const created = new Date(item.createdAt);
      const date = created.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
      const time = created.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const meta = node('small', null, 'history-meta');
      meta.append(
        node('span', names[item.persona], 'history-judge'),
        node('span', `${date} · ${time}`, 'history-date')
      );
      const score = node('span', `${item.result.score}%`, 'history-score');
      btn.append(modeText, meta, score);
      btn.addEventListener('click', () => { showResult(item); dialog.close(); $('.results').scrollIntoView({ block: 'nearest' }); });
      list.append(btn);
    });
  } catch (err) { list.textContent = err.message; }
});
document.querySelectorAll('dialog .close').forEach(btn => btn.addEventListener('click', () => btn.closest('dialog').close()));

// Landing page links select a mode, show an example, or open sign-in.
document.querySelectorAll('[data-nav-mode]').forEach(item => item.addEventListener('click', () => $(`[data-mode="${item.dataset.navMode}"]`).click()));
$('#nav-sample').addEventListener('click', () => $('#example').click());
$('.launch').addEventListener('click', event => { event.preventDefault(); submission.focus(); });
const launch = new URLSearchParams(location.search);
if (launch.get('mode') === 'pitch') $('[data-mode="pitch"]').click();
if (launch.get('sample') === '1') $('#example').click();
if (launch.get('signin') === '1') sessionLoaded.then(() => { if (!session.user) openSignIn(); });
