import {SCENES, validateConfig} from './config-schema.mjs';
import {timerReading, formatDuration} from './timers.mjs';
import {MicWaterfall} from './mic-waterfall.mjs';
const $ = id => document.getElementById(id), root = $('scene-root');
const meter = new MicWaterfall($('mic-waterfall'));
const desktop = new MicWaterfall($('desktop-waterfall'), 'DESKTOP AUDIO');
const waterfalls = [meter, desktop];
const caption = $('captions'), timerRail = $('module-rail'), waves = $('audio-waterfalls');
let preview = false, clockFormatter, dateFormatter;
let state = null, name = 'starting', offset = 0, reportQueued = false, lastAudio = -Infinity;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function setAudio(value) {
  const enabled = state?.config.audio.enabled && state.config.scenes[name].reactToAudio && !reduced.matches;
  const amount = key => { const n = value?.[key]; return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; };
  for (const key of ['level', 'swell', 'accent']) root.style.setProperty('--obs-' + key, enabled ? amount(key).toFixed(3) : '0');
  lastAudio = value && enabled ? performance.now() : -Infinity;
}
const resetAudio = () => setAudio(null);
function fit() { const scale = Math.min(innerWidth / 1920, innerHeight / 1080); root.style.transform = 'translate(-50%,-50%) scale(' + scale + ')'; report(); }
function assign(id, widget) { $(id).hidden = !widget.enabled; $(id).textContent = widget.text; }
function apply(payload) {
  if (!SCENES.includes(payload.scene)) return;
  const config = validateConfig(payload.state.config);
  preview = !!payload.preview;
  if (preview && payload.demo) config.audio.enabled = true;
  const previous = state?.config.audio;
  const endpointChanged = previous && (previous.url !== config.audio.url || name !== payload.scene);
  state = {...payload.state, config}; name = payload.scene; offset = Number.isFinite(payload.clockOffset) ? payload.clockOffset : 0;
  const s = config.scenes[name], l = s.layout, d = s.design;
  const {locale,timeZone,hour12} = config.time;
  clockFormatter = s.clock.enabled && new Intl.DateTimeFormat(locale, {timeZone,hour12,hour:'2-digit',minute:'2-digit',...(s.clock.showSeconds?{second:'2-digit'}:{})});
  dateFormatter = s.date.enabled && new Intl.DateTimeFormat(locale, {timeZone,dateStyle:s.date.format==='long'?'long':'short'});
  const dock = (el, below) => {
    const target = below ? caption : root;
    if (el.parentElement !== target) target.append(el);
  };
  dock(timerRail, d.timer === 'caption'); dock(waves, d.placement === 'caption');
  if (timerRail.parentElement===caption && waves.parentElement===caption && timerRail.previousElementSibling===waves) caption.append(waves);
  timerRail.hidden = !s.timer.enabled;
  waves.hidden = !config.audio.enabled || !(s.micWaterfall || s.desktopWaterfall);
  waves.dataset.placement = d.placement;
  waves.style.setProperty('--wave-size', d.waveSize);
  for (const waterfall of waterfalls) waterfall.design = d;
  root.dataset.scene = name; root.dataset.theme = s.theme; root.dataset.captionAnchor = l.preset;
  root.dataset.audioMotion = String(s.reactToAudio && config.audio.enabled);
  if (root.dataset.audioMotion !== 'true') resetAudio();
  const right = l.preset.endsWith('right'), center = l.preset === 'lower-center', upper = l.preset.startsWith('upper');
  const x = (center ? 960 : right ? 1805 : 115) + l.offsetX, y = (upper ? 130 : 950) + l.offsetY;
  $('basic-style').textContent = ':root{--ink:' + config.appearance.ink + ';--muted:' + config.appearance.muted + ';--title-size:' + l.titleSize + 'px;--title-width:' + l.titleWidth + 'px;--caption-x:' + x + 'px;--caption-y:' + y + 'px;--caption-transform:translate(' + (center ? '-50%' : right ? '-100%' : '0') + ',' + (upper ? '0' : '-100%') + ');--align:' + (center ? 'center' : right ? 'right' : 'left') + ';}';
  $('global-style').textContent = config.customCss; $('custom-style').textContent = s.customCss;
  $('scene-mark').hidden = !s.title.enabled || !s.title.text.trim() || !['transit', 'ephemeris', 'contact-sheet', 'atlas', 'observatory'].includes(s.theme);
  assign('scene-title', s.title); assign('scene-subtitle', s.subtitle); assign('scene-next-stream', s.nextStream); assign('scene-announcement', s.announcement); assign('scene-social', s.social);
  $('scene-timer').hidden = !s.timer.enabled; $('timer-label').textContent = s.timer.label; $('timer-label').hidden = !s.timer.label;
  $('scene-clock').hidden = !s.clock.enabled; $('scene-date').hidden = !s.date.enabled;
  updateWaterfall(meter, s.micWaterfall && config.audio.enabled, endpointChanged || previous?.source !== config.audio.source);
  updateWaterfall(desktop, s.desktopWaterfall && config.audio.enabled, endpointChanged || previous?.desktopSource !== config.audio.desktopSource);
  tick(); fit(); document.fonts.ready.then(report);
}
function updateWaterfall(waterfall, enabled, inputChanged) {
  waterfall.canvas.hidden = !enabled;
  if (!enabled || inputChanged) waterfall.reset(reduced.matches);
  else waterfall.draw(reduced.matches);
}
function tick() {
  if (!state) return;
  const localNow = performance.now();
  if (lastAudio !== -Infinity && localNow - lastAudio > 600) resetAudio();
  for (const waterfall of waterfalls) if (waterfall.lastSample !== -Infinity && localNow - waterfall.lastSample > 600) waterfall.reset(reduced.matches);
  const now = Date.now() + offset, s = state.config.scenes[name];
  if (s.timer.enabled) { const reading = timerReading(state.timers[name], now); $('timer-value').textContent = reading.complete ? s.timer.completeText : formatDuration(s.timer.mode === 'elapsed' ? reading.elapsed : reading.remaining); }
  if (s.clock.enabled) $('scene-clock').textContent = clockFormatter.format(now);
  if (s.date.enabled) $('scene-date').textContent = dateFormatter.format(now);
  report();
}
function report() {
  if (!preview || !state || reportQueued) return; reportQueued = true;
  requestAnimationFrame(() => {
    reportQueued = false; const bounds = root.getBoundingClientRect(), scale = bounds.width / 1920, issues = [], rectangles = [];
    if(scale<=0){parent.postMessage({type:'layout-report',scene:name,issues:['Overlay has zero size; check custom CSS.'],rectangles},location.origin);return;}
    for (const el of root.querySelectorAll('.module')) {
      if (el.hidden || (el.tagName !== 'CANVAS' && !el.textContent.trim())) continue;
      const style=getComputedStyle(el);
      if(el.getClientRects().length===0||style.visibility==='hidden'||style.opacity==='0'){issues.push(el.id+' is enabled but hidden by custom CSS.');continue;}
      const r = el.getBoundingClientRect(), x = (r.left - bounds.left) / scale, y = (r.top - bounds.top) / scale, width = r.width / scale, height = r.height / scale;
      if (x < 48 || y < 48 || x + width > 1872 || y + height > 1032) issues.push(el.id + ' extends beyond the recommended 48 px safe margin.');
      if (el.scrollWidth > el.clientWidth + 1) issues.push(el.id + ' overflows its width by ' + (el.scrollWidth - el.clientWidth) + ' px.');
      if (el.id === 'scene-title' && height > parseFloat(getComputedStyle(el).lineHeight) * 3 + 1) issues.push('Title uses more than three lines; increase width or adjust the font.');
      rectangles.push({id: el.id, x, y, width, height});
    }
    const captionRects = rectangles.filter(r => ['scene-title', 'scene-subtitle', 'scene-announcement', 'scene-next-stream', 'scene-social'].includes(r.id));
    for(let i=0;i<rectangles.length;i++)for(let j=i+1;j<rectangles.length;j++){const a=rectangles[i],b=rectangles[j];if(a.x<b.x+b.width-1&&a.x+a.width>b.x+1&&a.y<b.y+b.height-1&&a.y+a.height>b.y+1)issues.push(a.id+' overlaps '+b.id+'. Adjust the layout or custom CSS.');}
    if (captionRects.some(r => r.y < (name === 'brb' ? 750 : 730) && r.y > 300)) issues.push('Caption enters the artwork area; check it against the moving objects.');
    const boundsCaption = caption.getBoundingClientRect();
    const handle = {x:(boundsCaption.left-bounds.left)/scale,y:(boundsCaption.top-bounds.top)/scale,width:boundsCaption.width/scale,height:boundsCaption.height/scale};
    parent.postMessage({type:'layout-report',scene:name,issues:[...new Set(issues)],rectangles,handle},location.origin);
  });
}
const message = event => {
  if (event.source !== parent || event.origin !== location.origin) return;
  if (event.data?.type === 'render-audio') {
    setAudio(event.data.value);
    updateMeterSample(meter, event.data.meterFeatures);
    updateMeterSample(desktop, event.data.desktopFeatures);
  }
  if (event.data?.type === 'render-state') { try { apply(event.data); } catch {} }
};
function updateMeterSample(waterfall, features) {
  if (waterfall.canvas.hidden) return;
  if (features) waterfall.push(features, reduced.matches);
  else if (waterfall.lastSample !== -Infinity) waterfall.reset(reduced.matches);
}
const changeMotion = () => { resetAudio(); for (const waterfall of waterfalls) waterfall.draw(reduced.matches); };
reduced.addEventListener('change', changeMotion);
addEventListener('message', message); addEventListener('resize', fit); fit();
const timer = setInterval(tick, 250);
addEventListener('pagehide', () => { clearInterval(timer); for (const waterfall of waterfalls) waterfall.destroy(); reduced.removeEventListener('change', changeMotion); removeEventListener('message', message); removeEventListener('resize', fit); }, {once: true});
