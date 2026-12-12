import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {GrainFrame, samples} = require('../public/celestial/blackhole-grain.js');
const reference = require('../scratch/poc/blackhole-grain.js');

// Small, curved disk with a bright side, a faint side and an empty shadow.
function disk() {
  const width = 64, height = 36;
  const flux = new Float32Array(width*height), radius = flux.slice(), azimuth = flux.slice();
  for (let i=0; i<flux.length; i++) {
    const x = i%width-32, y = (Math.floor(i/width)-18)*2;
    const r = Math.hypot(x,y);
    if (r<6 || r>28) continue;
    radius[i] = 6+r*.25;
    flux[i] = x<0 ? .8 : .015;
    azimuth[i] = Math.atan2(-y,x);
  }
  return {width,height,flux,radius,azimuth};
}
function image(width,height) {
  return {width,height,data:new Uint8ClampedArray(4*width*height)};
}
function frame() {
  const layer = new GrainFrame(disk(),128,72,image(128,72),173);
  layer.palette([9,12,11],[217,218,192]);
  return layer;
}
const audio = {level:0,swell:0,accent:0};
const design = {enhanced:true,print:'classic'};

test('black hole culls only permanently invisible grains without changing the seeded pattern', () => {
  const map = disk(), all = reference.samples(map,128,72);
  const visible = samples(map,128,72,173,true);
  const signature = p => [p.seedX,p.seedY,p.size,p.life,p.baseOpacity];
  assert.ok(visible.length>0 && visible.length<all.length);
  assert.deepEqual(visible.map(signature),all.filter(p=>p.baseOpacity>0).map(signature));
});

test('subpixel animation redraws every frame, reuses storage and freezes exactly while paused', () => {
  const layer = frame(), buffers = [layer.image,layer.pixels,layer.mask,layer.base];
  const draw = dt => layer.draw(dt,audio,design).data.slice();
  let previous = draw(0);
  for (let i=0; i<12; i++) {
    const next = draw(1/60);
    assert.notDeepEqual(next,previous);
    assert.deepEqual(draw(0),next);
    previous = next;
  }
  for (const [i,b] of [layer.image,layer.pixels,layer.mask,layer.base].entries()) assert.equal(b,buffers[i]);
  assert.notDeepEqual(layer.draw(0,{...audio,level:1,accent:1},design).data,previous);
});

test('30 and 60 fps follow the same flow through multiple lifetimes and audio speed changes', () => {
  const a=frame(), b=frame();
  for (let i=0; i<510; i++) {
    const input = {...audio,swell:i<270 ? .8 : 0};
    a.draw(1/30,input,design);
    b.draw(1/60,input,design); b.draw(1/60,input,design);
  }
  let differences=0;
  for(let i=0;i<a.mask.length;i++) if(Math.abs(a.mask[i]-b.mask[i])>1) differences++;
  assert.ok(differences < a.mask.length*.001, `${differences} pixels drifted`);
  assert.ok(a.points.every(p=>Number.isFinite(p.x) && Number.isFinite(p.light1)));
});

test('palette and pixel ratio changes preserve trajectories, with all print modes opaque', () => {
  const layer = frame();
  layer.draw(1/30,audio,design);
  const points=layer.points, positions=points.map(p=>[p.x,p.y,p.elapsed]);
  layer.resize(128,72,image(192,108));
  assert.equal(layer.points,points);
  layer.palette([232,226,210],[41,43,37]);
  for(const print of ['classic','fine','coarse','news','photo','technical','line']) {
    const {data}=layer.draw(0,audio,{...design,print},.65,1.3);
    assert.deepEqual([...data.slice(0,4)],[232,226,210,255]);
    assert.ok(data.some((value,i)=>i%4===0 && value<180));
    assert.ok(data.every((value,i)=>i%4!==3 || value===255));
  }
  assert.deepEqual(points.map(p=>[p.x,p.y,p.elapsed]),positions);
});
