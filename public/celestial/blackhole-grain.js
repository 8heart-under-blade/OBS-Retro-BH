/* Display-resolution stippling and visual tracer advection over the original ray map. */
(function(root){
'use strict';
const clamp=x=>Math.max(0,Math.min(1,x));
function random(seed){return()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
// One playback clock for every image of the same circular orbit.
const orbitalRate = r => 1.4 / (r * Math.sqrt(r));
function interpolate(map,x,y,field,order){
  const fx=Math.max(0,Math.min(map.width-1,x)),fy=Math.max(0,Math.min(map.height-1,y));
  const ix=Math.floor(fx),iy=Math.floor(fy),dx=fx-ix,dy=fy-iy;
  let flux=0,radius=0,cos=0,sin=0,weight=0;
  for(let j=0;j<2;j++)for(let k=0;k<2;k++){
    const i=Math.min(map.height-1,iy+j)*map.width+Math.min(map.width-1,ix+k),w=(k?dx:1-dx)*(j?dy:1-dy);
    if(map.order && map.order[i]!==order)continue;
    flux+=map.flux[i]*w;
    if(map.radius[i]>0){
      radius+=map.radius[i]*w;
      cos+=(field ? field.cos[i] : Math.cos(map.azimuth[i]))*w;
      sin+=(field ? field.sin[i] : Math.sin(map.azimuth[i]))*w;
      weight+=w;
    }
  }
  return {flux,radius:weight?radius/weight:0,azimuth:Math.atan2(sin,cos),weight};
}
function sampleGrid(map,width,height){
  return [Math.max(1,Math.ceil(width/map.width/1.7)),Math.max(1,Math.ceil(height/map.height/1.7))];
}
function samples(map,width,height,seed=173,visibleOnly=false,field){
  const impactScale=Math.min(map.width/52,map.height/38);
  const rand=random(seed),out=[],[nx,ny]=sampleGrid(map,width,height);
  for(let row=0;row<map.height;row++)for(let col=0;col<map.width;col++){
    const i=row*map.width+col;if(map.radius[i]<=0)continue;
    const order=map.order?.[i]??0;
    for(let j=0;j<ny;j++)for(let k=0;k<nx;k++){
      const x=col-.5+(k+rand())/nx,y=row-.5+(j+rand())/ny,hit=interpolate(map,x,y,field,order);
      if(hit.flux<=0||hit.radius<=0)continue;
      const u=(x+.5)/map.width,v=(y+.5)/map.height,grain=rand(),life=5+rand()*3;
      const seedTone=tone(hit.flux,hit.radius,hit.azimuth,0);
      const age=life*(.2+rand()*.6);
      // Consume the same random sequence even when omitting a point. Base
      // coverage is immutable, so zero-coverage grains can never light up.
      const size=1.45+rand()*.35,baseOpacity=opacity(grain,seedTone);
      if(visibleOnly && !baseOpacity)continue;
      const impact=Math.hypot((u-.49)*map.width,(v-.52)*map.height)/impactScale;
      const emphasis=(size>1.76?1.32:.99)+clamp(1-Math.abs(impact-Math.sqrt(27))/.16)*.36;
      out.push({x:u,y:v,seedX:u,seedY:v,flux:hit.flux,radius:hit.radius,azimuth:hit.azimuth,weight:hit.weight,
        grain,size,age,life,seedTone,baseOpacity,luminance:1,
        order,seedRadius:hit.radius,omega:orbitalRate(hit.radius),density0:1,density1:1,
        selection:(u*7919)%1,emphasis,stationary:undefined,retiring:false,
        centerAge:age,seedTx:0,seedTy:0,
        elapsed:0,span:0,x0:u,y0:v,light0:1,light1:1,recycled:false});
    }
  }
  return out;
}
// Synthetic / older maps lack the ray derivative. Invert their local
// (radius, azimuth) Jacobian only where the stencil stays on one image.
function sampledTangents(map){
  const w=map.width,h=map.height;
  const tx=new Float32Array(w*h),ty=new Float32Array(w*h);
  const angle=d=>Math.atan2(Math.sin(d),Math.cos(d));
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,r=map.radius[i];if(!r)continue;
    if([i-1,i+1,i-w,i+w].some(n=>!map.radius[n] || map.order?.[n]!==map.order?.[i] ||
      Math.abs(map.radius[n]-r)>r*.22 || Math.abs(angle(map.azimuth[n]-map.azimuth[i]))>.65))continue;
    const rx=(map.radius[i+1]-map.radius[i-1])/2,ry=(map.radius[i+w]-map.radius[i-w])/2;
    const ax=angle(map.azimuth[i+1]-map.azimuth[i-1])/2,ay=angle(map.azimuth[i+w]-map.azimuth[i-w])/2;
    const det=rx*ay-ry*ax;
    if(Math.abs(det)<1e-7)continue;
    tx[i]=-ry/(w*det);ty[i]=rx/(h*det);
  }
  return {tx,ty};
}
function flowField(map){
  const {tx,ty}=map.tangentX && map.tangentY ? {tx:map.tangentX,ty:map.tangentY} : sampledTangents(map);
  const cos=new Float64Array(map.azimuth.length),sin=new Float64Array(map.azimuth.length);
  for(let i=0;i<cos.length;i++){
    cos[i]=Math.cos(map.azimuth[i]);sin[i]=Math.sin(map.azimuth[i]);
  }
  return {tx,ty,cos,sin};
}
function tangent(map,field,x,y,order){
  if(x<0||x>=1||y<0||y>=1)return null;
  const w=map.width,h=map.height,px=x*w,py=y*h;
  const nearest=Math.floor(py)*w+Math.floor(px);
  if(!map.radius[nearest] || (map.order && map.order[nearest]!==order))return null;
  const fx=Math.max(0,px-.5),fy=Math.max(0,py-.5);
  const ix=Math.floor(fx),iy=Math.floor(fy),dx=fx-ix,dy=fy-iy;
  let tx=0,ty=0,weight=0;
  for(let j=0;j<2;j++)for(let k=0;k<2;k++){
    const i=Math.min(h-1,iy+j)*w+Math.min(w-1,ix+k);
    if(!map.radius[i] || (map.order && map.order[i]!==order))continue;
    const a=(k?dx:1-dx)*(j?dy:1-dy);
    tx+=field.tx[i]*a;ty+=field.ty[i]*a;weight+=a;
  }
  // Normalize partial footprints rather than slowing down at an image edge.
  return weight>0 ? {x:tx/weight,y:ty/weight} : null;
}
function initializeOrbit(p,map,field){
  const v=tangent(map,field,p.seedX,p.seedY,p.order);
  p.stationary=!v || (!v.x&&!v.y);
  if(p.stationary)return;
  p.seedTx=v.x;p.seedTy=v.y;
  // Bound the angular span of a visible trail, never its orbital speed.
  // Thin, strongly magnified images need shorter trails. Keeping the seed
  // near the middle avoids sweeping the entire population to one side.
  const angularSpan=p.order===0 ? .14 : .085;
  const scale=1/Math.hypot(1,6.5*p.omega/angularSpan);
  p.life*=scale;p.age*=scale;p.centerAge=p.age;
}
function advance(p,map,field,dt){
  if(dt<=0 || p.stationary)return;
  if(p.stationary===undefined)initializeOrbit(p,map,field);
  if(p.stationary)return;
  p.age+=dt;
  if(p.age>=p.life){
    p.age%=p.life;p.retiring=false;p.luminance=1;
    p.x=p.seedX;p.y=p.seedY;
  }
  if(p.retiring)return;
  // Evaluate the short arc from its seed each time (midpoint integration),
  // rather than accumulating interpolation errors near the critical curve.
  const a=(p.age-p.centerAge)*p.omega;
  const mid=tangent(map,field,p.seedX+p.seedTx*a*.5,p.seedY+p.seedTy*a*.5,p.order);
  if(mid){
    const x=p.seedX+mid.x*a,y=p.seedY+mid.y*a;
    const i=Math.floor(y*map.height)*map.width+Math.floor(x*map.width);
    if(x>=0 && x<1 && y>=0 && y<1 && map.radius[i] && (!map.order || map.order[i]===p.order)){
      const hit=interpolate(map,x*map.width-.5,y*map.height-.5,field,p.order);
      if(hit.radius && Math.abs(hit.radius-p.seedRadius)<=Math.max(.5,p.seedRadius*.06)){
        p.x=x;p.y=y;p.flux=hit.flux;p.radius=hit.radius;p.azimuth=hit.azimuth;
        const target=Math.min(1.4,Math.sqrt(tone(hit.flux,hit.radius,hit.azimuth,0)/Math.max(.001,p.seedTone)));
        p.luminance+=(target-p.luminance)*(1-Math.exp(-dt/.45));
        return;
      }
    }
  }
  // Occluded or unresolved: never borrow a tangent from another image.
  if(a<0){
    p.centerAge=p.age; // upstream arc unavailable; start here on this image
  }else{
    p.retiring=true;p.age=Math.max(p.age,p.life*.78);
  }
}
function envelope(p){
  if(p.stationary)return 1;
  const fade=p.life*.22,a=clamp(p.age/fade),b=clamp((p.life-p.age)/fade);
  return a*a*(3-2*a)*b*b*(3-2*b);
}
function displayX(x){const d=x-.49,t=clamp((Math.abs(d)-.085)/.20);return .49+d*(1+.18*t*t*(3-2*t));}
function tone(flux,radius,azimuth,time){
  const phase=time===0 ? azimuth : azimuth-time*orbitalRate(radius);
  return 1-Math.exp(-flux*(.88+.08*Math.sin(phase*9+radius*2.4)+.04*Math.sin(phase*17-radius*3.1))*2.8);
}
function opacity(grain,t){const a=clamp((t*.92-grain+.055)/.11);return a*a*(3-2*a)*(.55+.45*t)*Math.sqrt(t);}
// A monochrome frame only needs one coverage channel. Composite all grains
// there, then apply the two inks once instead of drawing a canvas per grain.
const falloff=Float32Array.from({length:1025},(_,i)=>{
  const r=Math.sqrt(i/1024);
  return r<.74 ? 1-.4*r/.74 : .6*(1-r)/.26;
});
function stamp(mask,w,h,x,y,rx,ry,alpha){
  // Evaluate at pixel centers so slow, subpixel motion doesn't snap to a grid.
  const left=Math.max(0,Math.ceil(x-rx-.5)), right=Math.min(w-1,Math.floor(x+rx-.5));
  const top=Math.max(0,Math.ceil(y-ry-.5)), bottom=Math.min(h-1,Math.floor(y+ry-.5));
  const sx=1024/(rx*rx),sy=1024/(ry*ry);
  for(let row=top;row<=bottom;row++){
    const dy=row+.5-y, yy=dy*dy*sy;
    let i=row*w+left;
    for(let col=left;col<=right;col++,i++){
      const dx=col+.5-x,d=yy+dx*dx*sx;
      if(d<1024)mask[i]+=(255-mask[i])*alpha*falloff[d|0]+.5;
    }
  }
}
function square(mask,w,h,x,y,size,alpha){
  const right=Math.min(w,x+size),bottom=Math.min(h,y+size);
  for(let row=Math.max(0,Math.floor(y));row<bottom;row++){
    const dy=Math.min(row+1,bottom)-Math.max(row,y);
    for(let col=Math.max(0,Math.floor(x));col<right;col++){
      const dx=Math.min(col+1,right)-Math.max(col,x),i=row*w+col;
      mask[i]+=(255-mask[i])*alpha*dx*dy+.5;
    }
  }
}
function background(map,w,h,scientific){
  // Expand each ray column using the same optional artistic stretch as
  // the tracers. Only the faint, static base is cached, never moving grain.
  const base=new Uint8Array(w*h), tones=new Float32Array(map.flux.length);
  for(let i=0;i<tones.length;i++){
    if(map.radius[i]>0)tones[i]=tone(map.flux[i],map.radius[i],map.azimuth[i],0)*255*.025;
  }
  for(let col=0;col<map.width;col++){
    const left=col/map.width,right=(col+1)/map.width;
    const x0=Math.max(0,Math.round((scientific?left:displayX(left))*w));
    const x1=Math.min(w,Math.round((scientific?right:displayX(right))*w));
    if(x1<=x0)continue;
    for(let row=0;row<h;row++){
      const fy=Math.max(0,(row+.5)*map.height/h-.5),y=Math.floor(fy);
      const a=tones[y*map.width+col],b=tones[Math.min(y+1,map.height-1)*map.width+col];
      const value=Math.round(a+(b-a)*(fy-y));
      for(let x=x0;x<x1;x++)base[row*w+x]=value;
    }
  }
  return base;
}
// The flow field is static. Integrate short segments ahead in simulation
// time, staggering their boundaries so only a fraction are due each frame.
// Interpolate every displayed frame, including when audio changes the rate.
const segmentSeconds=1/6;
// A low-contrast pattern in disk coordinates, not screen coordinates.
// Neighboring radii shear at different rates. Crossfade winding phases to
// avoid indefinitely fine stripes or a discontinuity on long streams.
function density(p,time){
  const age=time%48,f=age/48,blend=f*f*(3-2*f);
  const phase=7*(p.azimuth-p.omega*age)+p.seedRadius*1.7;
  return 1+.075*((1-blend)*Math.sin(phase)+blend*Math.sin(phase+7*p.omega*48));
}
function nextSegment(p,map,field,span,endTime){
  p.span=span;
  p.x0=p.x;p.y0=p.y;
  p.light0=p.luminance*envelope(p);
  p.density0=p.density1;
  p.recycled=!p.stationary && p.age+span>=p.life;
  advance(p,map,field,span);
  p.light1=p.luminance*envelope(p);
  p.density1=density(p,endTime);
}
class GrainFrame {
  constructor(map,width,height,image,seed){
    this.map=map;this.field=flowField(map);
    this.seed=seed;this.time=0;this.scientific=false;
    this.colors=new Uint32Array(256);
    this.resize(width,height,image);
  }
  resize(width,height,image){
    // The worker may reuse the same normalized map for multiple display sizes.
    // Keep existing trajectories unless the number of grains per ray changes.
    const [nx,ny]=sampleGrid(this.map,width,height);
    if(nx!==this.nx || ny!==this.ny){
      this.nx=nx;this.ny=ny;
      this.points=samples(this.map,width,height,this.seed,true,this.field);
      for(let i=0;i<this.points.length;i++){
        const p=this.points[i],span=segmentSeconds*(1+(i%256))/256;
        initializeOrbit(p,this.map,this.field);
        p.density1=density(p,this.time);
        nextSegment(p,this.map,this.field,span,this.time+span);
      }
    }
    this.image=image;
    this.w=image.width;this.h=image.height;
    this.ratio=image.width/width;
    this.pixels=new Uint32Array(image.data.buffer,image.data.byteOffset,image.data.length/4);
    this.base=background(this.map,this.w,this.h,this.scientific);
    this.mask=new Uint8Array(this.base.length);
  }
  palette(paper,ink){
    if(this.paper===paper && this.ink===ink)return;
    this.paper=paper;this.ink=ink;
    const rgba=new Uint8ClampedArray(this.colors.buffer);
    for(let i=0;i<256;i++){
      for(let k=0;k<3;k++)rgba[i*4+k]=paper[k]+i*(ink[k]-paper[k])/255;
      rgba[i*4+3]=255;
    }
  }
  draw(dt,audio,design,amount=1,scale=1){
    const scientific=!!design.blackHoleScientific;
    if(this.scientific!==scientific){
      this.scientific=scientific;
      this.base=background(this.map,this.w,this.h,scientific);
    }
    const {mask,base,pixels,colors,w,h,ratio}=this;
    const brightness=scientific?1:1+audio.level*.20+audio.accent*.12;
    const step=scientific?dt:dt*(1+audio.swell*.25);
    this.time+=step;
    const line=design.print==='line',news=design.print==='news';
    const rx=scale*ratio*.85*(line?3:1),ry=scale*ratio*.85*(design.print==='fine'?1.55:1);
    mask.set(base);
    for(const p of this.points){
      if(amount<1 && p.selection>amount)continue;
      p.elapsed+=step;
      while(p.elapsed>=p.span){
        p.elapsed-=p.span;
        nextSegment(p,this.map,this.field,segmentSeconds,this.time-p.elapsed+segmentSeconds);
      }
      let t=p.elapsed/p.span;
      let light=p.light0+(p.light1-p.light0)*t;
      if(p.recycled){
        // Never interpolate across a reset: fade out, jump while dark, fade in.
        light=t<.5?p.light0*(1-2*t):p.light1*(2*t-1);
        t=t<.5?0:1;
      }
      if(!scientific)light*=p.density0+(p.density1-p.density0)*t;
      const value=p.baseOpacity*light*brightness;
      if(value<.0001)continue;
      let alpha=Math.min(1,value)*.68;
      const u=p.x0+(p.x-p.x0)*t,v=p.y0+(p.y-p.y0)*t;
      if(!scientific && design.enhanced)alpha=clamp(alpha*clamp(Math.min(u,1-u)*10)*p.emphasis);
      const x=(scientific?u:displayX(u))*w,y=v*h;
      if(news){
        const grid=2*ratio;
        square(mask,w,h,Math.round((x-rx*p.size)/grid)*grid,Math.round((y-ry*p.size)/grid)*grid,rx*p.size*1.44,alpha);
      }else stamp(mask,w,h,x,y,rx*p.size,line?ratio*.5:ry*p.size,alpha);
    }
    for(let i=0;i<pixels.length;i++)pixels[i]=colors[mask[i]];
    return this.image;
  }
}
const api={GrainFrame,orbitalRate,samples,tone,opacity,flowField,advance,envelope,displayX};root.BlackHoleInk=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
