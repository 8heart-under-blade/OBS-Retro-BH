import {SCENES, defaultConfig, validateConfig, normalizeTimeZone} from './config-schema.mjs';
import {timerReading, formatDuration} from './timers.mjs';
import {liveConnection, LocalAPI} from './live.mjs';
import {setupWorkspace} from './workspace.mjs';
const $ = id => document.getElementById(id), api = new LocalAPI(), preview = $('scene-preview');
let selected = 'starting', latest = null, draft = null, baseConfig = null, baseRevision = 0;
let dirty = false, saving = false, conflict = false, sent = '', valid = false, clockOffset = 0;
let previewMotion = true, audioInfo = null;
const serialize = value => JSON.stringify(value), clone = value => structuredClone(value);
const pathFor = path => path.replace('scenes.$.', 'scenes.' + selected + '.');
function get(path) { return pathFor(path).split('.').reduce((value, key) => value?.[key], draft); }
function set(path, value) { const keys = pathFor(path).split('.'); let target = draft; for (const key of keys.slice(0, -1)) target = target[key]; target[keys.at(-1)] = value; }
function message(text) { $('message').textContent = text; }
const workspace=setupWorkspace(
  () => ({draft,selected,baseConfig}),
  (config,record=true,source) => {draft=config;hydrate();edited(source,record);},
  postPreview
);
function hydrate() {
  if (!draft) return;
  for (const el of document.querySelectorAll('[data-path]')) { const value = get(el.dataset.path); if (el.type === 'checkbox') el.checked = value; else el.value = value; }
  $('css-editor').value = $('css-scope').value === 'global' ? draft.customCss : draft.scenes[selected].customCss;
}
function check() {
  try { validateConfig(draft); valid = true; }
  catch (error) { valid = false; message(error.message); }
  return valid;
}
function postPreview() {
  if (!draft || !valid) return;
  preview.contentWindow?.postMessage({type:'preview-config',config:workspace.comparing ? null : draft,
    motion:previewMotion,demo:!workspace.comparing && $('demo').checked},location.origin);
}
function timerStatus() {
  if (!latest) return;
  const timer = latest.timers[selected], r = timerReading(timer, Date.now() + clockOffset);
  $('timer-status').textContent = timer.status[0].toUpperCase() + timer.status.slice(1) + ' · ' + formatDuration(timer.mode === 'elapsed' ? r.elapsed : r.remaining);
  for (const button of document.querySelectorAll('[data-timer]')) button.disabled = dirty || saving || (button.dataset.timer === 'pause' && timer.status !== 'running') || (button.dataset.timer === 'resume' && timer.status !== 'paused');
}
function audioInputHint() {
  const hint = $('audio-input-hint');
  hint.textContent = '';
  if (!draft?.audio.enabled || audioInfo?.status !== 'LIVE OBS AUDIO' || latest?.config.audio.url !== draft.audio.url) return;
  const scene = draft.scenes[selected];
  const names = new Set([...audioInfo.sources, ...(audioInfo.sourceUuids || [])]);
  const inputs = [[scene.micWaterfall, draft.audio.source], [scene.desktopWaterfall, draft.audio.desktopSource.trim() || 'Desktop Audio']];
  const missing = [...new Set(inputs.filter(([enabled, name]) => enabled && name && !names.has(name)).map(([, name]) => name))];
  if (missing.length) hint.textContent = 'Not in the current OBS meters: ' + missing.join(', ') + '. Check the active OBS mixer and select the exact input name.';
}
function status() {
  workspace.refresh();
  $('save').disabled = !dirty || saving || conflict || !valid;
  $('load-defaults').disabled = !draft || saving;
  $('save').textContent = saving ? 'Saving…' : 'Save to OBS';
  $('audio-connect').disabled = dirty || saving || !draft?.audio.enabled;
  $('save-state').textContent = conflict ? 'Changed in another window — reload saved settings' : saving ? 'Saving to OBS…' : dirty ? 'Unsaved changes · preview only' : latest ? 'All changes saved' : 'Loading settings…';
  $('revision-label').textContent = latest ? 'Revision ' + latest.revision + ' · configuration shared across OBS outputs' : '';
  audioInputHint(); timerStatus();
}
function receive(state) {
  state = {...state, config: validateConfig(state.config)};
  const replaced = latest && latest.instanceId !== state.instanceId;
  if (replaced && dirty) conflict = true;
  latest = state; clockOffset = state.serverNow - Date.now();
  if (!draft || !dirty) {
    if (!draft || serialize(baseConfig)!==serialize(state.config)) workspace.reset(state.config);
    draft = clone(state.config); baseConfig = clone(state.config); baseRevision = state.revision; conflict = false; hydrate(); }
  else if (replaced || conflict) conflict = true;
  else if (serialize(state.config) === serialize(baseConfig)) baseRevision = state.revision;
  else if (saving && serialize(state.config) === sent) { baseConfig = clone(state.config); baseRevision = state.revision; conflict = false; }
  else conflict = true;
  check(); postPreview(); status();
}
function edited(source,record=true) {
  if(record)workspace.record(draft,source);
  dirty = serialize(draft) !== serialize(baseConfig); message(''); check(); status(); postPreview();
}
function choose(name) {
  if (!SCENES.includes(name)) return; selected = name;
  for (const button of document.querySelectorAll('[data-scene]')) button.setAttribute('aria-current', button.dataset.scene === name);
  $('scene-name').textContent = {starting: 'Starting', brb: 'Intermission', goodbye: 'Goodbye'}[name];
  const url = location.origin + '/scene/' + name; $('obs-url').value = url; $('open-output').href = url;
  if (new URL(preview.src || location.href, location.href).pathname !== '/scene/' + name) preview.src = '/scene/' + name + '?preview=1';
  hydrate(); workspace.refresh(); audioInputHint(); timerStatus();
}
async function save() {
  if (!draft || !dirty || saving || conflict || !check()) return;
  draft=validateConfig(draft);hydrate();
  const previousSave = serialize(baseConfig);
  saving = true; sent = serialize(draft); status();
  try {
    const response = await api.request('/api/config', {instanceId:latest.instanceId, revision: baseRevision, config: JSON.parse(sent)}, 'PUT');
    if (response.instanceId!==latest.instanceId || response.revision<latest.revision) return;
    receive(response);
    if (serialize(draft) === sent) { dirty = false; draft = clone(response.config); hydrate(); }
    baseConfig = clone(response.config); baseRevision = response.revision; conflict = false;
    message(dirty ? 'Earlier edits saved. Your newer edits are still in preview.' : 'Saved. Connected OBS outputs updated without restarting the artwork.');
    try { localStorage.setItem('retro-bh.previous.v1', previousSave); }
    catch { message('Saved to OBS. Browser storage unavailable for the previous-save backup.'); }
  } catch (error) { if (error.status === 409) conflict = true; message(error.message); }
  finally { saving = false; sent = ''; status(); }
}
for (const el of document.querySelectorAll('[data-path]')) el.addEventListener('input', () => {
  if (!draft) return;
  set(el.dataset.path, el.type === 'checkbox' ? el.checked : ['number', 'range'].includes(el.type) ? el.valueAsNumber : el.value); edited(el);
});
document.querySelector('[data-path="time.timeZone"]').addEventListener('change',event=>{
  if(!draft)return;
  try{const zone=normalizeTimeZone(event.target.value);event.target.value=zone;draft.time.timeZone=zone;edited();}
  catch(error){message(error.message);}
});
for (const button of document.querySelectorAll('[data-scene]')) button.onclick = () => choose(button.dataset.scene);
$('css-scope').onchange = () => hydrate();
$('css-editor').oninput = () => { if (!draft) return; if ($('css-scope').value === 'global') draft.customCss = $('css-editor').value; else draft.scenes[selected].customCss = $('css-editor').value; edited($('css-editor')); };
$('css-example').onclick = () => {
  $('css-editor').value += '\n/* Example: larger title, smaller timer */\n#scene-title { font-size: 72px; letter-spacing: .01em; }\n#timer-value { font-size: 48px; }\n'; $('css-editor').dispatchEvent(new Event('input'));
};
$('copy-css-guide').onclick = async () => {
  const brief = 'Create CSS only for a 1920x1080 OBS text overlay. Theme: restrained 1970s astronomy print, ivory ink stipple, no HUD/neon/panels. Preserve readable titles and wrap long text. Hooks: .scene-root[data-scene="starting"] (or brb/goodbye), #captions, #scene-title, #scene-subtitle, #scene-timer, #timer-label, #timer-value, #scene-clock, #scene-date, #scene-announcement, #scene-social, #scene-next-stream, #audio-waterfalls, #mic-waterfall, #desktop-waterfall. Variables on :root: --ink, --muted, --title-size, --title-width, --module-size, --font-title, --font-body, --caption-x, --caption-y, --align. Bundled fonts: Jost (100–900) and Spectral (400). Style only the text overlay. No HTML/JS or external URLs/imports. User-selected modules must not be silently hidden. Artwork and controls are in separate documents. Provide a complete CSS stylesheet.';
  try { await navigator.clipboard.writeText(brief); message('AI styling brief copied.'); } catch { message('Clipboard unavailable. The hooks are listed below and in docs/CSS-STYLING.md.'); }
};
$('save').onclick = save;
$('revert').onclick = async () => {
  if (dirty && !confirm('Discard unsaved changes and load the saved configuration?')) return;
  try { const response = await fetch('/api/state'); if (!response.ok) throw new Error('Cannot reload settings'); const state = await response.json(); dirty = false; conflict = false; workspace.reset(state.config); receive(state); message('Loaded the saved configuration.'); } catch (error) { message(error.message); }
};
$('load-defaults').onclick = () => {
  if (!draft || saving) return;
  if (!confirm('Load default settings for ALL scenes, custom CSS, clocks and audio into the preview? Unsaved edits will be replaced. Live OBS outputs stay unchanged until you Save.')) return;
  draft = defaultConfig(); hydrate(); edited();
  message(dirty ? 'Defaults loaded into preview. Save to apply them to all OBS outputs.' : 'Defaults loaded. Saved settings already match the defaults.');
};
$('reset-scene').onclick = () => { if (!draft) return; if (!confirm('Reset this scene in the preview? Save to apply it to OBS.')) return; draft.scenes[selected] = defaultConfig().scenes[selected]; hydrate(); edited(); };
$('show-guides').onchange = () => { $('safe-guide').hidden = !$('show-guides').checked; };
$('preview-motion').onclick = () => { previewMotion = !previewMotion; $('preview-motion').textContent = previewMotion ? 'Pause preview' : 'Resume preview'; postPreview(); };
$('preview-motion').textContent = previewMotion ? 'Pause preview' : 'Resume preview';
$('copy-url').onclick = async () => { try { await navigator.clipboard.writeText($('obs-url').value); message('OBS URL copied. Unsaved settings remain in preview only.'); } catch { $('obs-url').select(); message('URL selected; copy it manually.'); } };
$('export-config').onclick = () => {
  if (!draft || !check()) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2) + '\n'], {type: 'application/json'}));
  const a = document.createElement('a'); a.href = url; a.download = 'obs-retro-bh-settings.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import-config').onclick = () => $('import-file').click();
$('import-file').onchange = async () => {
  const file = $('import-file').files[0]; if (!file) return;
  try { if (file.size > 262144) throw new Error('Import exceeds 256 KB'); const config = validateConfig(JSON.parse(await file.text())); if (dirty && !confirm('Replace unsaved edits with this imported configuration?')) return; draft = config; hydrate(); edited(); message('Imported into preview. Save to apply to OBS.'); }
  catch (error) { message('Import rejected: ' + error.message); } finally { $('import-file').value = ''; }
};
for (const button of document.querySelectorAll('[data-timer]')) button.onclick = async () => {
  if (dirty || !latest) { message('Save your settings before using timer controls.'); return; }
  try {
    const result = await api.request('/api/timers/' + selected + '/' + button.dataset.timer, {revision:baseRevision,instanceId:latest.instanceId});
    if (result.instanceId===latest.instanceId && result.revision>=latest.revision) receive(result);
  }
  catch (error) { message(error.message); }
};
$('audio-connect').onclick = async () => {
  if (dirty) { message('Save the audio settings before reconnecting.'); return; }
  const password = $('audio-password').value; $('audio-password').value = '';
  try { await api.request('/api/audio/connect', {password,instanceId:latest.instanceId}); message('OBS connection requested. The password is session-only.'); } catch (error) { message(error.message); }
};
preview.addEventListener('load', postPreview);
function readiness({errors, fps}) {
  $('preview-rate').textContent = fps === null ? 'Still' : fps + ' fps · preview';
  if (!draft || !latest) return;
  const s=draft.scenes[selected], t=latest.timers[selected];
  const checks = [
    [$('connection-state').dataset.state !== 'online', $('connection-state').textContent],
    [dirty || conflict, $('save-state').textContent],
    [errors.length>0, errors.join('; ') || 'No renderer errors reported'],
    [!!$('demo').checked, $('demo').checked ? 'Simulated audio in preview only' : 'Simulation off']
  ];
  if(draft.audio.enabled) {
    checks.push([audioInfo?.status!=='LIVE OBS AUDIO', audioInfo?.status||'Connecting audio']);
    if($('audio-input-hint').textContent)checks.push([true,$('audio-input-hint').textContent]);
  } else checks.push([s.micWaterfall||s.desktopWaterfall||s.reactToAudio,'OBS audio disabled']);
  if (s.timer.enabled) checks.push([t.status!=='running','Saved timer: '+(timerReading(t,Date.now()+clockOffset).complete?'finished':t.status)]);
  const key=serialize(checks);
  const list=$('checklist');if(list.dataset.key===key)return;
  list.dataset.key=key;
  list.replaceChildren(...checks.map(([issue,text])=>{
    const li=document.createElement('li');li.dataset.issue=issue;li.textContent=(issue?'!  ':'·  ')+text;return li;
  }));
}
const layout = event => {
  if (event.source !== preview.contentWindow || event.origin !== location.origin || event.data?.scene !== selected) return;
  if(event.data.type==='render-health'){readiness(event.data);if(event.data.errors?.length)message('Renderer: '+event.data.errors.join('; '));return;}
  if(event.data.type!=='layout-report')return;
  workspace.position(event.data.handle);
  const issues = Array.isArray(event.data.issues) ? event.data.issues : [];
  const key=serialize(issues);
  if ($('layout-warnings').dataset.issues===key) return;
  $('layout-warnings').dataset.issues=key;
  $('layout-warnings').replaceChildren(...(issues.length ? issues : ['Within the measured text safe area. Check moving objects before going live.']).map(text => { const li = document.createElement('li'); li.textContent = text; return li; }));
  document.querySelector('.warnings').dataset.warning = !!issues.length;
};
addEventListener('message', layout);
const keyboard = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); } };
addEventListener('keydown', keyboard);
const leave = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }; addEventListener('beforeunload', leave);
const connection = liveConnection({onState: receive, onAudio: audio => { $('audio-level').value = audio.level; }, onAudioInfo: info => {
  audioInfo = info; $('audio-status').textContent = info.status; audioInputHint();
  $('audio-inputs').replaceChildren(...info.sources.map(name => { const option = document.createElement('option'); option.value = name; return option; }));
}, onStatus: status => { $('connection-state').textContent = {online: 'Local server connected', offline: 'Reconnecting to local server…', invalid: 'Invalid state received'}[status]; $('connection-state').dataset.state = status; }});
const timer = setInterval(timerStatus, 500);
choose(selected); status();
addEventListener('pagehide', () => { clearInterval(timer); connection.close(); removeEventListener('message', layout); removeEventListener('keydown', keyboard); removeEventListener('beforeunload', leave); }, {once: true});
