import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig, validateConfig, ConfigError} from '../public/js/config-schema.mjs';
import {options, editions, applyEdition, applyPalette, palettes, ranges} from '../public/js/design.mjs';
import {liveConnection} from '../public/js/live.mjs';

test('legacy projects retain their ink overrides, meter labels and original composition', () => {
  const config = defaultConfig();
  delete config.appearance.palette;
  config.appearance.ink = '#ccbb99';
  for (const scene of Object.values(config.scenes)) delete scene.design;
  const restored = validateConfig(config);
  assert.equal(restored.appearance.palette, 'ivory');
  assert.equal(restored.appearance.ink, '#ccbb99');
  assert.equal(restored.scenes.starting.design.enhanced, false);
  assert.equal(restored.scenes.brb.design.labels, true);
  assert.equal(restored.scenes.goodbye.design.intro, 'none');
  assert.equal(config.scenes.goodbye.design, undefined);
  assert.deepEqual(validateConfig(restored), restored);
});

test('editions and palettes round-trip without replacing scene content, timer or CSS', () => {
  const config = defaultConfig();
  const s = config.scenes.brb;
  s.title.text = 'Coffee break'; s.timer.durationSeconds = 80; s.customCss = 'h1 { margin:0 }';
  for (const id of Object.keys(editions)) {
    applyEdition(config, id);
    const saved = validateConfig(JSON.parse(JSON.stringify(config))).scenes.brb;
    assert.equal(saved.title.text, 'Coffee break');
    assert.equal(saved.timer.durationSeconds, 80);
    assert.equal(saved.customCss, s.customCss);
    assert.equal(saved.theme, id);
  }
  for (const [id,[,,ink,muted]] of Object.entries(palettes)) {
    applyPalette(config,id);
    assert.deepEqual(validateConfig(config).appearance,{palette:id,ink,muted});
  }
});

test('artwork controls reject unrecognized modes, invalid ranges and unexpected fields', () => {
  for (const [key, choices] of Object.entries(options)) {
    const config = defaultConfig();
    for (const value of Object.keys(choices)) {
      config.scenes.brb.design[key] = value;
      assert.equal(validateConfig(config).scenes.brb.design[key],value);
    }
    config.scenes.brb.design[key] = 'invalid';
    assert.throws(()=>validateConfig(config),ConfigError);
  }
  for (const [key,[min,max]] of Object.entries(ranges)) {
    const config = defaultConfig();
    for (const value of [min-.1,max+.1,NaN,'1']) {
      config.scenes.starting.design[key] = value;
      assert.throws(()=>validateConfig(config),ConfigError);
    }
  }
  for (const extra of [{labels:'no'}, {password:'test'}, {paper:1}]) {
    const config = defaultConfig(); config.scenes.starting.design = extra;
    assert.throws(()=>validateConfig(config),ConfigError);
  }
});

test('reconnect accepts an older restored state, ignoring a late initial fetch and stale same-server events', async t => {
  const oldFetch=globalThis.fetch, oldEvents=globalThis.EventSource;
  let source, finish;
  globalThis.EventSource = class extends EventTarget { constructor(){super();source=this;} close(){} };
  globalThis.fetch = () => new Promise(resolve=>{finish=resolve;});
  t.after(()=>{globalThis.fetch=oldFetch;if(oldEvents)globalThis.EventSource=oldEvents;else delete globalThis.EventSource;});
  const seen=[];
  const connection=liveConnection({onState:state=>seen.push(state.revision)});
  t.after(()=>connection.close());
  const deliver=(instanceId,revision)=>source.dispatchEvent(new MessageEvent('state',{data:JSON.stringify({instanceId,revision})}));
  deliver('before',9);deliver('before',8);source.onerror();source.onopen();deliver('after',0);
  finish({ok:true,json:async()=>({instanceId:'before',revision:10})});
  await new Promise(resolve=>setImmediate(resolve));
  deliver('after',1);
  assert.deepEqual(seen,[9,0,1]);
});
