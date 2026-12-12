import {SCENES, validateConfig} from './config-schema.mjs';
import {palettes} from './design.mjs';
import {entrance} from './entrance.mjs';
import {initialTimer} from './timers.mjs';
import {liveConnection, RemoteAudio} from './live.mjs';
const segment = location.pathname.split('/').pop(), params = new URLSearchParams(location.search);
const name = SCENES.includes(segment) ? segment : SCENES.includes(params.get('scene')) ? params.get('scene') : 'starting';
const preview = parent !== window && params.has('preview');
const viewport = document.querySelector('#viewport'), overlay = document.querySelector('#overlay');
function fit() {
  const width = Math.min(innerWidth, innerHeight * 16 / 9);
  viewport.style.width = width + 'px'; viewport.style.height = width * 9 / 16 + 'px';
}
fit(); addEventListener('resize', fit);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let scene;
const audio = new RemoteAudio();
let saved, draft, offset = 0, overlayReady = false, previewMotion = true;
let lastIntro, cancelIntro, settled = false, volume = 1, demo = false;
const current = () => draft || saved?.config;
const moving = () => previewMotion && !reduced.matches && !settled;
function sendOverlayAudio(value = null) {
  if (!overlayReady || !current()) return;
  const config = current(), settings = config.scenes[name];
  const enabled = (config.audio.enabled || demo) && previewMotion && !settled;
  const gain = (v, n) => v && ({...v, rms:v.rms*n*volume, peak:v.peak*n*volume, transient:v.transient*n*volume});
  overlay.contentWindow.postMessage({type:'render-audio',
    value: enabled && settings.reactToAudio && moving() ? value : null,
    meterFeatures: enabled && settings.micWaterfall ? gain(value?.waterfall, settings.design.micGain) : null,
    desktopFeatures: enabled && settings.desktopWaterfall ? gain(value?.desktopWaterfall, settings.design.desktopGain) : null
  }, location.origin);
}
function sample(v) {
  const config = current();
  if (!config || !previewMotion || settled) return;
  const s = config.scenes[name];
  const value = { ...v, level:v.level*volume, accent:v.accent*volume, swell:v.swell*volume };
  audio.ingest(config.audio.enabled || demo ? value : {});
  if (s.reactToAudio || s.micWaterfall || s.desktopWaterfall) sendOverlayAudio(value);
}
function artwork(replay = false) {
  const config = current(); if (!config) return;
  const design = config.scenes[name].design, palette = palettes[config.appearance.palette];
  const art = design.artwork === 'auto' ? name : design.artwork;
  if (!scene) {
    scene = new CelestialInk.Scene(document.querySelector('#artwork'), {scene:art, motion:false});
    scene.setAudioSource(audio);
  }
  const intro = design.intro;
  const start = replay || lastIntro === undefined || (preview && lastIntro !== intro);
  const stop = lastIntro!==intro || scene.options.scene!==art;
  if (start || stop || !previewMotion || reduced.matches) {
    cancelIntro?.(); settled = false; volume = 1;
    scene.formation = 1; scene.starOpacity = 1; overlay.style.opacity = '1';
  }
  lastIntro = intro;
  const motion = moving() && design.quality !== 'static';
  scene.configure(art, design, palette, motion);
  if (!motion && (start || stop)) scene.render();
  if (start && moving() && intro !== 'none') {
    cancelIntro = entrance(viewport, intro, palette[1], palette[2], f => {
      if (intro === 'formation' || intro === 'home') {
        overlay.style.opacity = String(Math.max(0, Math.min(1, (f-.38)*3)));
        if (intro === 'formation') scene.formation = Math.min(1,f*1.5);
        else { volume = 1-f; scene.starOpacity = 1-f*.85; }
        if (!motion) scene.render();
        if (intro === 'home' && f === 1) {
          settled = true; scene.configure(art, current().scenes[name].design, palettes[current().appearance.palette], false);
          sendOverlayAudio();
        }
      }
    });
  }
}
function post() {
  if (!saved || !overlayReady) return;
  const timers = {...saved.timers};
  if (draft && (draft.scenes[name].timer.mode !== saved.config.scenes[name].timer.mode || draft.scenes[name].timer.durationSeconds !== saved.config.scenes[name].timer.durationSeconds)) timers[name] = initialTimer(draft.scenes[name].timer);
  overlay.contentWindow.postMessage({type:'render-state',scene:name,preview,demo,state:{...saved,config:current(),timers},clockOffset:offset},location.origin);
  artwork();
}
const connection = liveConnection({
  onState(state) { saved = state; offset = state.serverNow - Date.now(); post(); },
  onAudio(value) { if (!demo) sample(value); },
  onStatus(status) { if (status !== 'online') sendOverlayAudio(); }
});
overlay.addEventListener('load', () => { overlayReady = true; post(); });
let simulation;
function message(event) {
  if (!preview || event.origin !== location.origin) return;
  const data = event.data;
  if (event.source === overlay.contentWindow && data?.type === 'layout-report') {
    parent.postMessage({...data,scene:name},location.origin);
  } else if (event.source === parent && data?.type === 'preview-config') {
    try { draft = data.config ? validateConfig(data.config) : null; } catch { return; }
    previewMotion = data.motion !== false;
    if (demo !== !!data.demo) {
      demo = !!data.demo; clearInterval(simulation); sendOverlayAudio();
      if (demo) simulation = setInterval(() => {
        const t = performance.now()/1000, beat = (.5+.5*Math.sin(t*5))**4;
        const level = (.2+.65*beat)*current().audio.strength;
        sample({level, swell:level*.6, accent:beat, waterfall:{rms:level,peak:level,transient:beat*.45},
          desktopWaterfall:{rms:.38,peak:.6,transient:.21,balance:Math.sin(t)}});
      },50);
    }
    post(); if (!previewMotion) sendOverlayAudio();
  } else if (event.source === parent && data?.type === 'replay') artwork(true);
}
addEventListener('message', message);
if (overlay.contentDocument?.readyState === 'complete') { overlayReady = true; post(); }
const motion = () => { artwork(); sendOverlayAudio(); };
reduced.addEventListener('change', motion);
let sampleTime=performance.now(), frames=0;
const health = preview && setInterval(() => {
  if(!scene)return;
  const now=performance.now();
  const fps=scene.running ? Math.round((scene.frames-frames)*1000/(now-sampleTime)) : null;
  frames=scene.frames;sampleTime=now;
  const errors = [...scene.assetErrors.map(name=>'Map unavailable: '+name), ...(scene.traceError?['Black-hole worker unavailable']:[])];
  parent.postMessage({type:'render-health', scene:name, errors, fps},location.origin);
},1000);
addEventListener('pagehide', () => {
  clearInterval(health); clearInterval(simulation); cancelIntro?.(); connection.close(); scene?.destroy();
  removeEventListener('resize',fit); removeEventListener('message',message); reduced.removeEventListener('change',motion);
},{once:true});
