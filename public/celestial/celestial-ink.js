/* Shared visual POC. BRB uses the owner's Retro-BH ray tracer and grain treatment. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const libraryBase = typeof document !== 'undefined' && document.currentScript ? new URL('.', document.currentScript.src) : null;
  const clamp = x => Math.max(0, Math.min(1, x));
  function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function spherePoints(count, seed) {
    const rand = random(seed);
    return Array.from({length: count}, () => { const y = rand()*2-1, a = rand()*TAU, r = Math.sqrt(1-y*y); return {x:r*Math.cos(a), y, z:r*Math.sin(a), grain:rand()}; });
  }
  function frameDelta(now,clock,fps){
    const interval=1000/fps;
    if(clock.next===undefined){clock.next=now;clock.last=now;}
    if(now+.25<clock.next)return null;
    const delta=Math.min((now-clock.last)/1000,.1);clock.last=now;
    clock.next+=interval;if(clock.next<now-.25)clock.next=now+interval;
    return delta;
  }
  const rgb = color => [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const detail = {classic:[1,1],fine:[.82,1.2],coarse:[1.65,.46],news:[1.35,.68],photo:[.92,1.25],technical:[.95,.86],line:[.82,.28]};
  class Scene {
    constructor(canvas, options = {}) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d', {alpha:false});
      this.options = {scene:'starting', fps:30, seed:173, motion:true, assetBase:libraryBase, ...options};
      this.frames=0;
      this.design={print:'classic',density:1,grain:1,speed:1};
      this.setPalette('#090c0b','#d9dac0','#a0a58e');
      this.points = spherePoints(32000, this.options.seed);
      this.audio={level:0,swell:0,accent:0};this.audioPhase=0;
      this.maps = {}; this.assetErrors = [];this.mapLoading=new Set();
      this.loadMaps(this.options.scene);
      const rand = random(this.options.seed);
      this.stars = Array.from({length:150}, () => [rand(),rand(),rand()]);
      this.belt=Array.from({length:420},()=>[408+rand()*57,rand()*TAU,rand()]);
      this.time = 0; this.last = null; this.running = false;
      this.resize = () => { const b = canvas.getBoundingClientRect(); this.w = Math.max(1, Math.round(b.width)); this.h = Math.max(1, Math.round(b.height)); const d = Math.min(root.devicePixelRatio || 1, 1.5); canvas.width = Math.round(this.w*d); canvas.height = Math.round(this.h*d); this.ctx.setTransform(d,0,0,d,0,0); this.solarLayout=root.CelestialSolar.layout(this.w,this.h,root.CelestialOrbits); this.goodbyeLayout=root.CelestialSolar.goodbyeLayout(this.w,this.h); this.paperLayer=null; if(this.options.scene==='brb') this.traceBlackHole(); this.render(); };
      this.observer = new ResizeObserver(this.resize); this.observer.observe(canvas); this.resize();
      this.tick = now => {
        if (!this.running) return;
        const delta=frameDelta(now,this.clock,this.options.fps);
        if(delta!==null && !document.hidden){
          this.time+=delta*this.design.speed;
          this.updateAudio(delta);
          this.render();
        }
        this.raf=requestAnimationFrame(this.tick);
      };
      if(this.options.motion)this.start();
    }
    setPalette(bg,ink,muted) {
      this.bg=bg;this.ink=ink;this.muted=muted;
      this.paperRGB=rgb(bg);this.inkRGB=rgb(ink);
      this.paperLayer=null;
    }
    configure(name,design,palette,motion) {
      const [,bg,ink,muted]=palette;
      const changed=this.bg!==bg||this.ink!==ink||this.muted!==muted;
      if(changed)this.setPalette(bg,ink,muted);
      const redraw=changed||JSON.stringify(design)!==JSON.stringify(this.design);
      this.design=design;
      this.options.fps=design.quality==='eco'?15:design.quality==='cinema'?60:30;
      const [size,amount]=detail[design.print];
      this.dotScale=size*design.grain;
      this.coverage=amount*(design.quality==='eco'?.65:1);
      if(design.reaction==='off'||!motion)this.audio={level:0,swell:0,accent:0};
      if(name!==this.options.scene)this.setScene(name);
      else if(redraw||motion!==this.options.motion)this.render();
      this.options.motion=motion;
      if(motion)this.start();else if(this.running)this.pause();
    }
    loadMaps(scene){
      const names=scene==='starting'?['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']:scene==='goodbye'?['earth','moon']:scene==='lunar'?['moon']:scene==='saturn'?['saturn']:[];
      for(const name of names){
        if(this.mapLoading.has(name))continue;this.mapLoading.add(name);
        const image=new Image();
        image.onload=()=>{
          if(this.destroyed)return;
          const surface=document.createElement('canvas');surface.width=1024;surface.height=512;
          const ctx=surface.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,1024,512);
          const rgba=ctx.getImageData(0,0,1024,512).data,values=new Float32Array(1024*512);
          for(let i=0;i<values.length;i++)values[i]=name==='earth'?root.CelestialSolar.earthAlbedo(rgba[i*4],rgba[i*4+1],rgba[i*4+2]):(.2126*rgba[i*4]+.7152*rgba[i*4+1]+.0722*rgba[i*4+2])/255;
          this.maps[name]=values;this.render();
        };
        image.onerror=()=>{if(!this.destroyed){this.assetErrors.push(name);this.render();}};
        image.src=new URL('assets/'+(name==='venus'?'venus_atmosphere':name)+'.jpg',this.options.assetBase).href;
      }
    }
    setAudioSource(source){this.audioSource=source;}
    updateAudio(dt){
      if(this.audioSource && this.design.reaction!=='off'){const a=this.audioSource.step(dt,performance.now()/1000);this.audio={level:clamp(a.level),swell:clamp(a.swell),accent:clamp(a.accent)};}
      this.audioPhase+=dt*this.audio.swell*.5;
    }
    setScene(scene) {
      if(this.options.scene==='brb' && scene!=='brb'){
        this.worker?.terminate();this.worker=null;this.traceKey=null;
        this.map=this.grainFrame=null;
        this.traceError=false;
      }
      this.options.scene=scene;this.loadMaps(scene);
      if(scene==='brb')this.traceBlackHole();
      this.render();
    }
    start() { if (this.running) return; this.running=true; this.clock={}; this.raf=requestAnimationFrame(this.tick); }
    pause() { this.running=false; cancelAnimationFrame(this.raf); }
    destroy() { this.destroyed=true;this.pause(); this.observer.disconnect(); if(this.worker) this.worker.terminate(); }
    traceBlackHole() {
      if(!this.w || !this.h) return;
      const ratio=Math.min(1,Math.sqrt(180000/(this.w*this.h)));
      const width=Math.max(1,Math.round(this.w*ratio)),height=Math.max(1,Math.round(this.h*ratio));
      const key=width+'x'+height;
      const layer=this.grainFrame;
      if(layer && (layer.w!==this.canvas.width || layer.h!==this.canvas.height || layer.ratio!==this.canvas.width/this.w)){
        layer.resize(this.w,this.h,this.ctx.createImageData(this.canvas.width,this.canvas.height));
      }
      if(this.traceKey===key)return;
      this.traceKey=key;
      if(!this.worker) {
        this.worker=new Worker(new URL('blackhole/raytracer-worker.js',this.options.assetBase));
        this.worker.onmessage=({data})=>{
          if(this.destroyed||data.id!==this.traceJob)return;
          this.map=data;
          this.prepareGrain();
          this.render();
        };
        this.worker.onerror=()=>{this.traceError=true;this.render();};
      }
      this.worker.postMessage({id:this.traceJob=(this.traceJob||0)+1,width,height,inclination:75*Math.PI/180,curved:true});
    }
    dot(x,y,alpha,size=1) {
      const c=this.ctx, mode=this.design.print;
      size*=this.dotScale||1;
      if(mode==='news'){x=Math.round(x/2)*2;y=Math.round(y/2)*2;}
      c.globalAlpha=clamp(alpha);
      if(mode==='fine')c.fillRect(x,y,size*.84,size*1.65);
      else if(mode==='line')c.fillRect(x,y,size*2,.7);
      else c.fillRect(x,y,size,size);
    }
    outline(x,y,r,opacity=.5){
      const c=this.ctx;
      c.globalAlpha=opacity;c.strokeStyle=this.muted;c.lineWidth=1;
      c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();c.globalAlpha=1;
    }
    sphere(cx,cy,r,kind,phase=0,lightDirection={x:-.65,y:-.24,z:.7},tilt=0,spinAngle=null,basis=null) {
      const c=this.ctx, angle=spinAngle??(phase+this.time*.035), co=Math.cos(angle), si=Math.sin(angle);
      const length=Math.hypot(lightDirection.x,lightDirection.y,lightDirection.z),lx=lightDirection.x/length,ly=lightDirection.y/length,lz=lightDirection.z/length;
      const ct=Math.cos(tilt),st=Math.sin(tilt),map=this.maps[kind];
      c.globalAlpha=1; c.fillStyle=this.bg; c.beginPath(); c.arc(cx,cy,r+1,0,TAU); c.fill(); c.fillStyle=this.ink;
      const enhanced=this.design.enhanced, earth=enhanced&&kind==='earth', lunar=this.options.scene==='lunar';
      const count=r>220?128000:r>170?72000:32000;
      if(!this.pointBanks)this.pointBanks={32000:this.points};
      if(!this.pointBanks[count])this.pointBanks[count]=spherePoints(count,this.options.seed);
      const bank=this.pointBanks[count], end=Math.min(count,Math.round(count*(this.coverage||1)));
      for (let index=0;index<end;index++) {
        const p=bank[index];
        const xr=p.x*co-p.z*si,zr=p.x*si+p.z*co;
        const x=basis?basis[0].x*xr+basis[1].x*p.y+basis[2].x*zr:xr*ct-p.y*st;
        const y=basis?basis[0].y*xr+basis[1].y*p.y+basis[2].y*zr:xr*st+p.y*ct;
        const z=basis?basis[0].z*xr+basis[1].z*p.y+basis[2].z*zr:zr;if(z<0)continue;
        let light=clamp(x*lx+y*ly+z*lz),texture=.48;
        if(map) {
          // North at image top; longitude is sampled in body space before rotation.
          const u=((Math.atan2(p.x,p.z)/TAU+.5)%1+1)%1,v=clamp(.5+Math.asin(p.y)/Math.PI);
          const lum=map[Math.min(511,Math.floor(v*512))*1024+Math.floor(u*1024)];
          texture=kind==='earth' ? lum : clamp(.18+lum*1.15);
        }
        if(kind==='jupiter')texture=root.CelestialSolar.jupiterAlbedo(Math.atan2(p.x,p.z),Math.asin(p.y),texture,this.audio.swell,this.audioPhase);
        if(kind==='earth'&&texture<.25){
          const wave=.5+.5*Math.sin(Math.atan2(p.x,p.z)*12+p.y*18-this.time*.8);
          texture+=this.audio.level*(.10+.10*wave)+this.audio.accent*.035;
        }
        if(earth){
          if(texture<.25){
            const highlight=clamp(1-((x+.32)**2+(y+.11)**2)*9);
            texture+=.07+.28*highlight*highlight;
          }else{
            if(this.design.cities && !light && r>60 && p.grain>.964)this.dot(cx+x*r,cy+y*r,.55,1.15);
            texture=Math.min(1,texture*1.18);light=.055+.945*Math.sqrt(light);
          }
        }
        if(kind==='moon'){
          texture*=(enhanced?.83:1)*(1+this.audio.swell*.10);
          if(lunar)light*=.08+.92*clamp((Math.hypot(x-.95*Math.sin(this.time*.09),y+.42)-.83)*6);
        }
        if(this.design.print==='line' && z>.13)texture*=.62;
        const tone=clamp(light*texture),coverage=clamp((tone*.91-p.grain+.08)/.16);
        const opacity=coverage*coverage*(3-2*coverage)*(.35+tone*.6)*Math.sqrt(clamp(tone/.08));
        if(opacity>.001)this.dot(cx+x*r,cy+y*r,opacity,r>110?1.25:1);
      }
      if(earth&&r>45){
        for(let i=0;i<1800;i++){
          const a=i*2.39996, edge=r*(1+.018*(i%29)/29);
          this.dot(cx+edge*Math.cos(a),cy+edge*Math.sin(a),.25*clamp(.22-.78*Math.cos(a)-.4*Math.sin(a)),1);
        }
      }
      if(['line','technical'].includes(this.design.print))this.outline(cx,cy,r);
      c.globalAlpha=1;
    }
    orbit(cx,cy,rx,ry) { const c=this.ctx; c.strokeStyle=this.muted; c.globalAlpha=.23; c.lineWidth=.7; c.setLineDash([1,5]); c.beginPath(); c.ellipse(cx,cy,rx,ry,-.14,0,TAU); c.stroke(); c.setLineDash([]); c.globalAlpha=1; }
    sun(cx,cy,r) {
      const c=this.ctx,spots=root.CelestialSolar.sunspots(this.time,this.options.seed);
      c.globalAlpha=1;c.fillStyle=this.bg;c.beginPath();c.arc(cx,cy,r+1,0,TAU);c.fill();c.fillStyle=this.ink;
      if(this.design.enhanced||this.options.scene==='eclipse'){
        for(let i=0;i<1400;i++){
          const a=i*2.399963,d=(i%107)/107,edge=r*(1+.22*d*d*(1+.22*Math.cos(7*a)));
          this.dot(cx+edge*Math.cos(a),cy+edge*Math.sin(a),.36*(1-d),1+(i%3)*.16);
        }
      }
      if(['technical','line'].includes(this.design.print))this.outline(cx,cy,r);
      const extent=Math.ceil(r);
      for(let py=-extent;py<=extent;py++)for(let px=-extent;px<=extent;px++){
        const x=px/r,y=py/r,d=x*x+y*y;if(d>1)continue;
        const z=Math.sqrt(1-d),surface=root.CelestialSolar.photosphere(x,y,z,this.time,this.options.seed);
        const {bx,bz,grain}=surface;
        let tone=surface.tone;
        if(this.design.enhanced)tone=clamp(tone*(1+.24*z));
        if(this.design.print==='line' && z>.15 && py%4)continue;
        for(const spot of spots){
          const distance=2*(1-(bx*spot.x+y*spot.y+bz*spot.z)),rr=spot.radius*spot.radius*(1+this.audio.swell*.16);
          if(distance<rr*6.25){
            const q=Math.sqrt(Math.max(0,distance))/spot.radius;
            const u=clamp((1.2-q)/.5),v=clamp((2.5-q)/1.6);
            const darkness=.4*u*u*(3-2*u)+.51*v*v*(3-2*v);
            tone*=1-Math.min(.98,darkness*(1+this.audio.accent*.10))*spot.strength;
          }
        }
        const opacity=root.CelestialSolar.grainOpacity(grain,clamp(tone*(1+this.audio.level*.12+this.audio.swell*.07)));
        if(opacity>.002)this.dot(cx+px,cy+py,opacity,1);
      }
      c.globalAlpha=1;
    }
    aurora(cx,cy,r,basis){
      const energy=this.audio.swell*.6+this.audio.accent*.4;if(energy<.001)return;
      this.ctx.fillStyle=this.ink;
      for(const pole of [-1,1])for(let ribbon=0;ribbon<3;ribbon++)for(let i=0;i<160;i++){
        const lon=i/160*TAU+this.audioPhase,lat=pole*(1.18+ribbon*.035+.035*Math.sin(lon*5+this.time*.3));
        const p={x:Math.cos(lat)*Math.sin(lon),y:-Math.sin(lat),z:Math.cos(lat)*Math.cos(lon)};
        const x=basis[0].x*p.x+basis[1].x*p.y+basis[2].x*p.z,y=basis[0].y*p.x+basis[1].y*p.y+basis[2].y*p.z,z=basis[0].z*p.x+basis[1].z*p.y+basis[2].z*p.z;
        if(z>0)this.dot(cx+x*r*1.025,cy+y*r*1.025,energy*(.13+.1*Math.sin(lon*3)**2),1.3);
      }
      this.ctx.globalAlpha=1;
    }
    saturnRing(planet,front) {
      const c=this.ctx,S=root.CelestialSolar,segments=144,step=Math.PI/segments;
      const start=front?0:Math.PI,illumination=S.ringIllumination(planet.light),ringScale=S.ringBreathingScale(this.audio,this.time);
      c.globalAlpha=1;
      for(let band=0;band<12;band++){
        const inner=1.32+band*.06,outer=inner+.06;
        if(inner>=1.74&&inner<1.82)continue; // Cassini-style division.
        const density=.55+.14*Math.sin(band*1.8);
        for(let j=0;j<segments;j++){
          const a=start+j*step,b=a+step,mid=S.ringPoint((a+b)/2,(inner+outer)*ringScale/2);
          const wave=.5+.5*Math.sin((a+b)*4-this.time*.8+band*.55);
          const shade=density*illumination*S.ringShadow(mid,planet.light)*(1+this.audio.level*.24+this.audio.accent*.16*wave);
          c.fillStyle=this.ink;c.globalAlpha=clamp(shade);
          c.beginPath();
          [S.ringPoint(a,inner),S.ringPoint(b,inner),S.ringPoint(b,outer),S.ringPoint(a,outer)].forEach((p,k)=>{
            const x=planet.x+p.x*planet.r*ringScale,y=planet.y+p.y*planet.r*ringScale;
            if(k===0)c.moveTo(x,y);else c.lineTo(x,y);
          });
          c.closePath();c.fill();
        }
      }
      const energy=this.audio.level*.7+this.audio.accent*.3;
      if(energy>.001){
        c.fillStyle=this.ink;
        for(let i=0;i<96;i++){
          const angle=(i/96*TAU+this.audioPhase*.12)%TAU;if((Math.sin(angle)>=0)!==front)continue;
          const radius=1.34+((i*.61803398875)%1)*.68;if(radius>1.74&&radius<1.82)continue;
          const p=S.ringPoint(angle,radius*ringScale),shade=S.ringShadow(p,planet.light);
          this.dot(planet.x+p.x*planet.r,planet.y+p.y*planet.r,energy*.25*shade*illumination,1.05);
        }
      }
      c.globalAlpha=1;
    }
    solar() {
      const O=root.CelestialOrbits,c=this.ctx,L=this.solarLayout;
      const {cx,cy,scale:s}=L, audio=this.audio;
      if(this.design.reaction==='focus')this.audio={level:0,accent:0,swell:0};
      // Each ellipse keeps its true e and inclination. Separate AU scales keep inner planets legible.
      const radii=root.CelestialSolar.orbitRadii,sizes=root.CelestialSolar.bodyRadii;
      c.fillStyle=this.muted;
      for(const [r,a,g] of this.belt){const angle=a+this.time*.008+this.audioPhase*.02,q=L.project({x:Math.cos(angle)*r,y:Math.sin(angle)*r,z:0});this.dot(cx+q.x*s,cy+q.y*s,(.025+this.audio.level*.18+this.audio.accent*.08)*(.4+g*.6),g>.8?1.2:.8);}
      const planets=O.planets.map((p,i)=>{
        const scale=radii[i]*s/p.a;
        c.strokeStyle=this.muted;c.globalAlpha=this.design.enhanced?.43:.3;c.lineWidth=this.design.print==='technical'?1.4:.85;c.setLineDash([1,4]);c.beginPath();
        L.paths[i].forEach((q,j)=>{const x=cx+q.x*s,y=cy+q.y*s;if(j===0)c.moveTo(x,y);else c.lineTo(x,y);});c.stroke();c.setLineDash([]);c.globalAlpha=1;
        const q=L.project(root.CelestialSolar.displayPosition(O,i,this.time*12));
        return {x:cx+q.x*scale,y:cy+q.y*scale,z:q.z,r:sizes[i]*s,i,name:p.name,light:O.sunDirection(q)};
      });
      const draw=p=>{
        if(this.formation < (p.i+1)/10)return;
        if(p.name==='saturn')this.saturnRing(p,false);
        this.sphere(p.x,p.y,Math.max(3,p.r),p.name,p.name==='jupiter'?root.CelestialSolar.jupiterStorm.openingPhase:p.i,p.light,([.03,3.09,.409,.44,.055,.466,1.706,.494][p.i]));
        if(p.name==='saturn')this.saturnRing(p,true);
      };
      planets.filter(p=>p.z<0).sort((a,b)=>a.z-b.z).forEach(draw);
      const quiet=this.audio;
      this.audio=audio;this.sun(cx,cy,110*s);this.audio=quiet;
      planets.filter(p=>p.z>=0).sort((a,b)=>a.z-b.z).forEach(draw);
      this.audio=audio;
    }
    prepareGrain() {
      const frame=this.ctx.createImageData(this.canvas.width,this.canvas.height);
      this.grainFrame=new root.BlackHoleInk.GrainFrame(this.map,this.w,this.h,frame,this.options.seed);
      this.blackHoleTime=this.time;
    }
    blackhole() {
      const layer=this.grainFrame;
      if(!layer)return;
      // frameDelta already bounds stall recovery before applying the chosen speed.
      const dt=Math.max(0,this.time-this.blackHoleTime);
      this.blackHoleTime=this.time;
      layer.palette(this.paperRGB,this.inkRGB);
      this.ctx.putImageData(layer.draw(dt,this.audio,this.design,this.coverage,this.dotScale),0,0);
    }
    vignette(name) {
      const c=this.ctx, x=this.w/2,y=this.h*.42,r=this.h*.19,t=this.time;
      const light={x:-.65,y:-.24,z:.7};
      if(name==='saturn'){
        const planet={x,y,r:r*.86,light};
        this.saturnRing(planet,false);
        this.sphere(x,y,planet.r,'saturn',0,light,-.45);
        this.saturnRing(planet,true);
      }else if(name==='lunar')this.sphere(x,y,r,'moon',0,{x:0,y:0,z:1});
      else if(name==='binary'){
        const dx=r*1.55*Math.cos(t*.18),dy=r*.45*Math.sin(t*.18);
        this.sun(x+dx,y+dy,r*.58);this.sun(x-dx,y-dy,r*.34);
      }else if(name==='eclipse'){
        this.sun(x,y,r*.86);
        c.fillStyle=this.bg;c.beginPath();c.arc(x+r*.09*Math.sin(t*.1),y,r*.85,0,TAU);c.fill();
      }else{
        const distant=name==='voyager';
        c.fillStyle=this.ink;
        for(let i=0;i<(distant?2200:10000);i++){
          const p=this.points[i],a=p.grain*8+t*.018+(i%2)*Math.PI;
          const radius=p.grain*r*(distant?2:3.5);
          this.dot(x+Math.cos(a)*radius+p.x*r*.6,y+Math.sin(a)*radius*.37+p.z*r*.32,
            (.12+.5*p.grain)*(1+this.audio.level*.3),1.2);
        }
        if(distant){
          for(let i=1;i<=4;i++)this.orbit(x,y,r*i*.65,r*i*.18);
          this.sun(x,y,r*.21);
          for(let i=1;i<=4;i++){
            const a=t*.075/i+i*4,dx=r*i*.65*Math.cos(a),dy=r*i*.18*Math.sin(a);
            this.sphere(x+dx*.99+dy*.14,y+dy*.99-dx*.14,r*i*.022,'planet',0,light);
          }
        }
      }
    }
    paper(){
      if(!this.paperLayer){
        const tile=document.createElement('canvas');tile.width=tile.height=256;
        const c=tile.getContext('2d'),rand=random(this.options.seed);
        c.fillStyle=this.ink;
        for(let i=0;i<7200;i++){
          c.globalAlpha=rand()*.085;c.fillRect(rand()*256,rand()*256,1+rand(),1);
        }
        this.paperLayer=this.ctx.createPattern(tile,'repeat');
      }
      this.ctx.fillStyle=this.paperLayer;this.ctx.fillRect(0,0,this.w,this.h);
    }
    render() {
      const c=this.ctx,w=this.w,h=this.h; if(!w||!h)return;
      this.frames++;
      if(this.options.scene==='brb' && this.grainFrame){
        this.blackhole();
        if(this.design.paper||this.design.print==='photo')this.paper();
        return;
      }
      c.globalAlpha=1;c.fillStyle=this.bg;c.fillRect(0,0,w,h);c.fillStyle=this.muted;
      const active=this.design.reaction!=='focus';
      for(const [x,y,g] of this.stars)this.dot(x*w,y*h,(.06+g*.18)*(this.starOpacity??1)*(active?1+this.audio.level*.35+this.audio.accent*.5*g:1),g>.95?1.5:.8);
      if(this.design.enhanced&&this.options.scene==='starting'){
        c.save();c.translate(w*.05,h*.015);c.scale(.9,.9);
      }
      if(this.options.scene==='starting')this.solar();
      else if(this.options.scene==='brb'){c.globalAlpha=1;return;}
      else if(this.options.scene!=='goodbye')this.vignette(this.options.scene);
      else {
        const sunlight={x:-.65,y:-.24,z:.7},L=this.goodbyeLayout,moon=root.CelestialSolar.earthMoon(this.time,Math.PI/4,L.elevation);
        const drawMoon=()=>this.sphere(L.cx+moon.x*L.orbitScale,L.cy+moon.y*L.orbitScale,L.moonRadius,'moon',0,sunlight,0,0,moon.moonBasis);
        if(moon.z<0)drawMoon();
        this.sphere(L.cx,L.cy,L.earthRadius,'earth',.8,sunlight,0,null,moon.earthBasis);
        this.aurora(L.cx,L.cy,L.earthRadius,moon.earthBasis);
        if(moon.z>=0)drawMoon();
      }

      if(this.design.enhanced&&this.options.scene==='starting')c.restore();
      c.globalAlpha=1;
      if(this.design.paper||this.design.print==='photo')this.paper();
    }
  }
  root.CelestialInk={Scene,random,spherePoints,frameDelta};
  if(typeof module!=='undefined')module.exports={random,spherePoints,frameDelta};
})(typeof window!=='undefined'?window:globalThis);
