import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {defaultConfig, validateConfig, ConfigError} from '../public/js/config-schema.mjs';
const require=createRequire(import.meta.url);
const physics=require('../public/celestial/blackhole/physics.js');
const grain=require('../public/celestial/blackhole-grain.js');
const width=566, height=318, inclination=75*Math.PI/180;
const scale=Math.min(width/52,height/38);
const trace=(x,y)=>physics.traceRay((x-.49)*width/scale,(.52-y)*height/scale,inclination);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Exercise the production worker, including the screen Y convention, order
// buffer, and transfer list. Only the scheduler is replaced for this test.
function traceMap(){
  const source=readFileSync(new URL('../public/celestial/blackhole/raytracer-worker.js',import.meta.url),'utf8');
  let map;
  const self={postMessage(value,buffers){map=structuredClone(value,{transfer:buffers});}};
  runInNewContext(source,{self,BlackHolePhysics:physics,importScripts(){},setTimeout:fn=>fn()});
  self.onmessage({data:{width,height,inclination,curved:true,id:1}});
  return map;
}
const map=traceMap();
const pixel=(x,y)=>Math.floor(y*height)*width+Math.floor(x*width);
const frame=()=>new grain.GrainFrame(map,1920,1080,{width:1920,height:1080,data:new Uint8ClampedArray(1920*1080*4)},173);

// The independent oracle uses only the *values* of radius and azimuth from
// nearby rays. No production velocity, tangent or screen-direction assumptions.
function along(x,y,dx,dy,order){
  const e=1e-5;
  const a=trace(x-e*dx,y-e*dy),b=trace(x+e*dx,y+e*dy);
  if(a?.order!==order || b?.order!==order)return null;
  return {r:(a.radius+b.radius)/2,dr:(b.radius-a.radius)/(2*e),da:angle(b.azimuth-a.azimuth)/(2*e)};
}

test('projected orbital tangents hold radius fixed and increase azimuth on every resolved image order',()=>{
  const counts=new Map();
  for(let i=0;i<map.order.length;i++){
    const order=map.order[i];
    if(order<0){assert.equal(map.radius[i],0);continue;}
    if(order===0 && i%37)continue;
    const x=(i%width+.5)/width,y=(Math.floor(i/width)+.5)/height;
    const rate=along(x,y,map.tangentX[i],map.tangentY[i],order);
    if(!rate)continue;
    assert.ok(Math.abs(rate.da-1)<1e-4,`image ${order}, ray ${i}: dα=${rate.da}`);
    assert.ok(Math.abs(rate.dr)<.002,`image ${order}, ray ${i}: dr=${rate.dr}`);
    counts.set(order,(counts.get(order)||0)+1);
  }
  assert.ok(counts.get(0)>900 && counts.get(1)>2000 && counts.get(2)>0);
});

test('actual 1080p grain segments follow the same orbital law on the direct disk and lensed underside',()=>{
  const layer=frame();
  const ratios=[[],[]];
  for(const p of layer.points){
    if(p.order>1 || (p.order===0 && p.selection>.06))continue;
    const x=(p.x+p.x0)/2,y=(p.y+p.y0)/2;
    if(p.order===1 && y<.66)continue; // identify the region under audit, not its direction
    const rate=along(x,y,(p.x-p.x0)/p.span,(p.y-p.y0)/p.span,p.order);
    if(!rate || p.retiring)continue;
    const ratio=rate.da*rate.r**1.5/1.4;
    assert.ok(ratio>0,`reversed image ${p.order} at ${x},${y}`);
    ratios[p.order].push(ratio);
  }
  for(const rates of ratios){
    assert.ok(rates.length>3000);
    rates.sort((a,b)=>a-b);
    assert.ok(Math.abs(rates[Math.floor(rates.length/2)]-1)<.005);
    assert.ok(rates.filter(v=>Math.abs(v-1)<.05).length>rates.length*.95);
  }
  // A height threshold would also misclassify some outer direct rays.
  assert.ok(layer.points.some(p=>p.order===0 && p.seedY>.66 && p.x>p.x0));
  assert.ok(layer.points.some(p=>p.order===1 && p.seedY<.66 && p.x<p.x0));
});

test('grains never switch images when crossing a seam or recycling',()=>{
  const field=grain.flowField(map);
  const points=grain.samples(map,1920,1080,173,true,field).filter(p=>p.order>0 || p.selection<.01);
  for(let step=0;step<120;step++)for(const p of points){
    grain.advance(p,map,field,1/6);
    assert.equal(map.order[pixel(p.x,p.y)],p.order);
    assert.ok(Number.isFinite(p.luminance) && p.age>=0 && p.age<p.life);
  }
  assert.ok(points.some(p=>p.order===2));
});

test('scientific display is opt-in, uses the raw projection and ignores OBS amplitude and tempo',()=>{
  const config=defaultConfig(),design=config.scenes.brb.design;
  delete design.blackHoleScientific;
  assert.equal(validateConfig(config).scenes.brb.design.blackHoleScientific,false);
  design.blackHoleScientific='yes';assert.throws(()=>validateConfig(config),ConfigError);
  design.blackHoleScientific=true;
  assert.equal(validateConfig(config).scenes.brb.design.blackHoleScientific,true);
  const layer=frame(),silent={level:0,accent:0,swell:0},loud={level:1,accent:1,swell:1};
  layer.palette([9,12,11],[217,218,192]);
  const artistic=layer.base;
  const start=layer.draw(0,silent,design).data.slice();
  assert.notEqual(layer.base,artistic);
  const col=Math.floor(.25*width),row=Math.floor(.55*height);
  const i=row*width+col;
  const projected=Math.floor((row+.5)*1080/height)*1920+Math.floor((col+.5)*1920/width);
  const expected=grain.tone(map.flux[i],map.radius[i],map.azimuth[i],0)*255*.025;
  assert.ok(expected>1 && Math.abs(layer.base[projected]-expected)<1);
  assert.deepEqual(layer.draw(0,loud,design).data,start);
  layer.draw(1/30,loud,design);assert.equal(layer.time,1/30);
  const points=layer.points;
  design.blackHoleScientific=false;
  layer.draw(1/30,loud,design);
  assert.equal(layer.points,points);assert.deepEqual(layer.base,artistic);
  assert.ok(layer.time>2/30);
});
