import {SCENES, validateConfig} from './config-schema.mjs';
import {applyEdition, applyPalette, editions, options, palettes, ranges, themes} from './design.mjs';
const $ = id => document.getElementById(id);
const clone = value => structuredClone(value);
const limit = (v,n) => Math.max(-n,Math.min(n,Math.round(v)));
function button(container,label,action) {
  const el = document.createElement('button');
  el.type = 'button'; el.textContent = label; el.onclick = action;
  container.append(el); return el;
}

// Static, seeded miniatures keep the scene list independent of the live render loops.
function miniature(canvas,art,palette) {
  const key = art + palette;
  if (canvas.dataset.key === key) return;
  canvas.dataset.key = key;
  const [,bg,ink] = palettes[palette], c = canvas.getContext('2d');
  let seed = 371;
  const rand = () => (seed = Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  c.setLineDash([]); c.lineWidth=1;
  c.globalAlpha=1; c.fillStyle=bg; c.fillRect(0,0,336,156); c.fillStyle=c.strokeStyle=ink;
  function ball(x,y,r,full=false) {
    c.globalAlpha=1;c.fillStyle=bg;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();c.fillStyle=ink;
    for(let i=0;i<r*r*4;i++) {
      const a=rand()*2-1,b=rand()*2-1;
      if(a*a+b*b>1) continue;
      c.globalAlpha=rand()*(full?1:Math.max(0,.41-a*.8-b*.5));
      c.fillRect(x+a*r,y+b*r,1.6,1.6);
    }
  }
  for(let i=0;i<190;i++){c.globalAlpha=rand()*.45;c.fillRect(rand()*336,rand()*156,1.25,1.25);}
  if(art==='brb'||art==='deep') {
    for(let i=0;i<13000;i++) {
      const a=rand()*Math.PI*2, r=rand()**2, x=(48+r*106)*Math.cos(a);
      const y=art==='deep' ? Math.sin(a+r*3)*r*58 : Math.sin(a)*(a>Math.PI?52+r*14:14+r*12);
      c.globalAlpha=rand()*(1-r)*(.57-x/240);
      c.fillRect(168+x,87+y+(rand()-.5)*(14+r*10),1.7,1.7);
    }
  } else if(art==='starting'||art==='voyager') {
    c.setLineDash([2,6]);c.globalAlpha=.34;
    for(let i=1;i<=6;i++){c.beginPath();c.ellipse(168,78,30+20*i,16+i*7,-.17,0,Math.PI*2);c.stroke();}
    ball(168,78,26,true);ball(78,101,10);ball(254,45,12);ball(138,32,5,true);
  } else if(art==='saturn') {
    ball(168,78,41);c.globalAlpha=.7;c.lineWidth=6;c.beginPath();c.ellipse(168,78,103,19,-.32,0,Math.PI*2);c.stroke();
  } else if(art==='binary') {ball(112,75,36,true);ball(222,80,23,true);}
  else if(art==='lunar'||art==='eclipse') {
    ball(168,78,52,true);c.globalAlpha=1;c.fillStyle=bg;c.beginPath();c.arc(art==='lunar'?193:171,78,49,0,Math.PI*2);c.fill();
  } else {ball(131,78,53);ball(267,62,15);}
}

function library(get,replace) {
  const dialog = $('presets'), list = $('preset-list'), status = $('library-status');
  const key='retro-bh.editions.v1';
  $('restore-backup').onclick=()=>guarded(()=>{
    replace(validateConfig(JSON.parse(localStorage.getItem('retro-bh.previous.v1'))));
    dialog.close();
  });
  const read = () => JSON.parse(localStorage.getItem(key) || '[]');
  const persist = items => { localStorage.setItem(key,JSON.stringify(items)); render(); };
  function guarded(fn) {
    try { status.textContent=''; fn(); }
    catch (error) { status.textContent='Preset unavailable: '+error.message; }
  }
  function render() {
    $('restore-backup').hidden=!localStorage.getItem('retro-bh.previous.v1');
    list.replaceChildren();
    for(const {name,config} of read()) {
      const row=document.createElement('div'); row.className='saved-row'; list.append(row);
      button(row,name,()=>guarded(()=>{replace(validateConfig(config));dialog.close();}));
      button(row,'Rename',()=>guarded(()=>{
        const next=prompt('New preset name',name)?.trim(); if(!next)return;
        const items=read(); if(next.length>48||items.some(e=>e.name===next))throw Error('Choose a unique name (48 characters maximum).');
        items.find(e=>e.name===name).name=next;persist(items);
      }));
      button(row,'Delete',()=>guarded(()=>{if(confirm('Delete '+name+'?'))persist(read().filter(e=>e.name!==name));}));
    }
  }
  for(const id of Object.keys(editions))button($('editions'),themes[id],()=>{
    const config=clone(get().draft);applyEdition(config,id);replace(config);dialog.close();
  });
  $('library').onclick=()=>{if(!get().draft)return;dialog.showModal();guarded(render);};
  $('save-preset').onsubmit=event=>{
    event.preventDefault();guarded(()=>{
      const field=event.target.querySelector('input'),name=field.value.trim();
      if(!name)throw Error('Enter a name.');
      const items=read();
      if(items.some(e=>e.name===name)&&!confirm('Replace '+name+'?'))return;
      persist([...items.filter(e=>e.name!==name),{name,config:validateConfig(get().draft)}]);field.value='';
    });
  };
}

export function setupWorkspace(get, replace, post) {
  const preview=$('scene-preview'), handle=$('drag-caption');
  const undo=[],redo=[];
  let previous, group, lastEdit=0, comparing=false, drag;
  function historyButtons(){ $('undo').disabled=!undo.length; $('redo').disabled=!redo.length; }
  function reset(value){previous=clone(value);undo.length=redo.length=0;group=null;comparing=false;historyButtons();}
  function record(value,source) {
    const now=performance.now();
    if(previous && (!source||source!==group||now-lastEdit>650)) {
      undo.push(previous); if(undo.length>50)undo.shift();
    }
    previous=clone(value);group=source;lastEdit=now;redo.length=0;comparing=false;historyButtons();
  }
  function travel(from,to) {
    if(!from.length)return;
    to.push(previous);previous=from.pop();group=null;comparing=false;
    replace(clone(previous),false);historyButtons();
  }
  $('undo').onclick=()=>travel(undo,redo);$('redo').onclick=()=>travel(redo,undo);
  const change=fn=>{
    const {draft,selected}=get(); if(!draft)return;
    const config=clone(draft);fn(config,config.scenes[selected]);replace(config);
  };
  for (const el of document.querySelectorAll('[data-path]')) {
    const key=el.dataset.path.split('.').at(-1);
    const choices=key==='theme'?themes:options[key];
    if(choices)for(const [value,title] of Object.entries(choices))el.add(new Option(title,value));
    if(el.type==='range') {
      if(ranges[key]) [el.min,el.max,el.step]=[...ranges[key],.05];
      el.before(document.createElement('output'));
    }
  }
  for(const [id,title] of Object.entries(themes)) {
    const el=button($('type-samples'),title,()=>change((_,s)=>{s.theme=id;}));el.dataset.theme=id;
  }
  for(const [id,[title,bg,ink,muted]] of Object.entries(palettes)) {
    const el=button($('swatches'),title,()=>change(config=>applyPalette(config,id)));el.dataset.palette=id;
    const sample=document.createElement('i');sample.style.background=`linear-gradient(112deg,${bg} 57%,${muted} 57% 75%,${ink} 75%)`;el.prepend(sample);
  }
  $('copy-layout').onclick=()=>change((config,s)=>{
    for(const other of Object.values(config.scenes)){
      other.layout=clone(s.layout);other.theme=s.theme;other.design.timer=s.design.timer;
    }
  });
  library(get,replace);
  const tabs=[...document.querySelectorAll('[data-tab]')];
  tabs.forEach((tab,index)=>{
    tab.onclick=()=>{
      for(const el of tabs){
        const active=tab===el; el.setAttribute('aria-selected',active);el.tabIndex=active?0:-1;
        $('panel-'+el.dataset.tab).hidden=!active;
      }
      document.querySelector('.inspector').scrollTop=0;
    };
    tab.onkeydown=event=>{
      const next={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-3,ArrowDown:index+3,Home:0,End:tabs.length-1}[event.key];
      if(next===undefined)return;
      event.preventDefault();const target=tabs[(next+tabs.length)%tabs.length];target.click();target.focus();
    };
  });
  tabs[0].click();
  $('zoom').onchange=()=>{$('zoom-layer').style.transform='scale('+$('zoom').value+')';};
  $('fullscreen').onclick=async()=>{
    try { if(document.fullscreenElement)await document.exitFullscreen();else await $('stage').requestFullscreen(); }
    catch { $('message').textContent='Fullscreen is unavailable in this browser.'; }
  };
  $('compare').onclick=()=>{comparing=!comparing;refresh();post();};
  $('replay').onclick=()=>preview.contentWindow.postMessage({type:'replay'},location.origin);
  $('demo').onchange=()=>{comparing=false;refresh();post();};
  $('move-mode').onchange=()=>{comparing=false;refresh();post();};
  function move(x,y,source) {
    const {draft,selected}=get(), copy=clone(draft), layout=copy.scenes[selected].layout;
    layout.offsetX=limit(x,1728);layout.offsetY=limit(y,972);replace(copy,true,source);
  }
  handle.onpointerdown=event=>{
    const {draft,selected}=get();
    const {offsetX,offsetY}=draft.scenes[selected].layout;
    drag={x:event.clientX,y:event.clientY,offsetX,offsetY};handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove=event=>{
    if(!drag)return;
    const scale=1920/preview.getBoundingClientRect().width;
    const snap=n=>Math.abs(n)<9&&!event.altKey?0:n;
    move(snap(drag.offsetX+(event.clientX-drag.x)*scale),snap(drag.offsetY+(event.clientY-drag.y)*scale),drag);
  };
  handle.onlostpointercapture=()=>{drag=null;};
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!delta)return;event.preventDefault();
    const {draft,selected}=get(),l=draft.scenes[selected].layout,step=event.shiftKey?10:1;
    move(l.offsetX+delta[0]*step,l.offsetY+delta[1]*step,handle);
  };
  function position(box) {
    if(!box)return;
    Object.assign(handle.style,{left:box.x/19.2+'%',top:box.y/10.8+'%',width:box.width/19.2+'%',height:box.height/10.8+'%'});
  }
  function refresh() {
    const {draft,selected,baseConfig}=get();if(!draft)return;
    const scene=draft.scenes[selected];
    for(const el of document.querySelectorAll('[data-theme]'))el.setAttribute('aria-pressed',el.dataset.theme===scene.theme);
    for(const el of document.querySelectorAll('[data-palette]'))el.setAttribute('aria-pressed',el.dataset.palette===draft.appearance.palette);
    for(const el of document.querySelectorAll('input[type=range]'))el.previousElementSibling.value=Math.round(el.value*100)+'%';
    for(const name of SCENES){
      const link=document.querySelector('[data-scene="'+name+'"]');
      const art=draft.scenes[name].design.artwork;
      const subject=art==='auto'?name:art;
      miniature(link.querySelector('canvas'),subject,draft.appearance.palette);
      link.querySelector('i').hidden=JSON.stringify(draft.scenes[name])===JSON.stringify(baseConfig?.scenes[name]);
      if(name===selected){
        $('subject').textContent=options.artwork[subject];
        $('black-hole-options').hidden=subject!=='brb';
        document.querySelector('[data-path="scenes.$.design.reaction"]').disabled =
          subject==='brb' && scene.design.blackHoleScientific;
      }
    }
    $('compare').setAttribute('aria-pressed',comparing);
    $('compare').textContent=comparing?'Show draft':'Compare';
    $('view-badge').hidden=!comparing&&!$('demo').checked;
    $('view-badge').textContent=comparing?'Saved output':'Simulated sound';
    handle.hidden=comparing||!$('move-mode').checked;
    $('replay').disabled=scene.design.intro==='none';
  }
  return {refresh,record,reset,position,get comparing(){return comparing;}};
}
