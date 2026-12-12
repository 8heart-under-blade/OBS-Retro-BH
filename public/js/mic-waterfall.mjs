/*
 * The ridge profile below adapts buildWaterfallInputProfile from main.js in
 * OBS3DPlanetStartingPage (963cddad75bff8a78d172606b096e86c42ec5b3c).
 * https://github.com/8heart-under-blade/OBS3DPlanetStartingPage
 *
 * MIT License
 * Copyright (c) 2026 8heart-under-blade
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const HISTORY_MS = 2000;
const ROWS = 40;
const COLUMNS = 44;
const TAU = Math.PI * 2;
const unit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

export function buildRidge({rms, peak, transient, balance}, time) {
  const energy = unit(unit(rms) * .75 + unit(peak) * .45);
  const snap = unit(unit(transient) * 1.8);
  if (energy < .014 && snap < .035) return null;
  const pan = Number.isFinite(balance) ? Math.max(-1, Math.min(1, balance)) : 0;
  const focus = pan * .42 + Math.sin(time * .6) * .17;
  const sweep = time * 3.6;
  const ripple = time * 6.4;
  return Float32Array.from({length: COLUMNS}, (_, col) => {
    const x = 2 * col / (COLUMNS - 1) - 1;
    const body = Math.exp(-(((x - focus) / .55) ** 2));
    const mid = .5 + .5 * Math.sin(x * 10 + sweep);
    const fine = (.5 + .5 * Math.sin(x * 27 - ripple)) ** 2.2;
    const sides = Math.exp(-(((Math.abs(x) - .62) / .2) ** 2));
    const taper = Math.min(1, (1 - Math.abs(x)) * 5);
    return unit((body * energy * .85 + mid * energy * .36 + fine * snap * .62 + sides * energy * .15) * taper);
  });
}

const grain = (row, col) => {
  let n = Math.imul(row + 1, 374761393) ^ Math.imul(col + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function dot(path, x, y, radius) {
  path.moveTo(x + radius, y);
  path.arc(x, y, radius, 0, TAU);
}

export class MicWaterfall {
  constructor(canvas, label = 'MIC') {
    this.canvas = canvas;
    this.label = label;
    this.ctx = canvas.getContext('2d');
    this.rows = [];
    this.lastSample = -Infinity;
    this.ground = new Path2D();
    for (let i = 0; i < ROWS; i++) {
      const depth = i / (ROWS - 1), scale = 1 - depth * .23;
      for (let col = 0; col < COLUMNS; col++) {
        const seed = grain(i, col);
        dot(this.ground, 12 + depth * 116 + (col / (COLUMNS - 1) * 242 + seed - .5) * scale,
          146 - depth * 56 + (seed - .5) * 1.3, (.37 + seed * .48) * scale);
      }
    }
    this.frame = null;
    this.animate = now => {
      this.frame = null;
      if (this.canvas.hidden || this.reducedMotion) return;
      this.paint(now);
      this.schedule();
    };
  }

  push(features, reducedMotion) {
    const now = performance.now();
    this.lastSample = now;
    const previous = this.latest;
    const ridge = buildRidge(features, reducedMotion ? 0 : now / 1000);
    this.latest = ridge ? {ridge, time: now, seed: reducedMotion ? 0 : Math.round(now * 10)} : null;
    if (reducedMotion) {
      if (this.latest || previous) this.paint(now);
    } else if (this.latest) {
      this.rows.push(this.latest);
      if (this.rows.length > ROWS + 2) this.rows.shift();
      this.schedule();
    }
  }

  schedule() {
    if (this.frame === null && this.rows.length) this.frame = requestAnimationFrame(this.animate);
  }

  destroy() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  reset(reducedMotion) {
    this.rows.length = 0;
    this.latest = null;
    this.lastSample = -Infinity;
    this.draw(reducedMotion);
  }

  draw(reducedMotion) {
    this.destroy();
    if (this.reducedMotion !== reducedMotion) this.rows.length = 0;
    this.reducedMotion = reducedMotion;
    if (this.canvas.hidden) return;
    this.color = getComputedStyle(this.canvas).color;
    this.paint(performance.now());
    if (!reducedMotion) this.schedule();
  }

  paint(now) {
    const ctx = this.ctx;
    if (!ctx || this.canvas.hidden) return;
    while (this.rows.length && now - this.rows[0].time >= HISTORY_MS) this.rows.shift();
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = this.color;
    ctx.strokeStyle = this.color;
    const {wave, labels, perspective, density} = this.design;
    ctx.globalAlpha = .18;
    if (wave === 'waterfall' && perspective === 1) ctx.fill(this.ground);
    const rows = this.reducedMotion ? (this.latest ? [this.latest] : []) : this.rows;
    const resolution = Math.max(12, Math.round(COLUMNS*density));
    const line = ['trace','topo','interference'].includes(wave);
    for (const {ridge,time,seed} of rows) {
      const depth = this.reducedMotion ? 0 : Math.max(0,now-time)/HISTORY_MS;
      const recession = depth*perspective;
      const scale = 1-recession*.23, fade = (1-depth)**.8;
      ctx.globalAlpha = (line ? .54 : .88)*fade;
      ctx.beginPath();
      for (let step = 0; step < resolution; step++) {
        const u = step/(resolution-1), col = Math.round(u*(COLUMNS-1));
        const center = ridge[col];
        const nearby = (ridge[Math.max(0,col-1)]+ridge[Math.min(COLUMNS-1,col+1)])/2;
        const lift = (center+(nearby-center)*depth*.25)*fade;
        const speck = grain(seed,step);
        const x = 12+recession*116+(u*242+speck-.5)*scale;
        const y = 146-recession*56-lift*115*scale+(speck-.5)*1.8;
        if (wave === 'topo') {
          if (step === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        } else if (wave === 'orbit') {
          const a = u*Math.PI*2, r = 22+recession*37+lift*18;
          dot(ctx,170+Math.cos(a)*r*1.9,80+Math.sin(a)*r,.7+speck*.5);
        } else if (wave === 'trace' || wave === 'interference') {
          const phase = u*32+seed*.001;
          const h = wave === 'trace' ? Math.sin(phase) : Math.sin(phase)*Math.cos(phase*.39);
          const yy = 82+lift*64*h-recession*14;
          if (step === 0) ctx.moveTo(10,yy); else ctx.lineTo(10+u*320,yy);
        } else if (wave === 'dust') {
          if (lift > .025) dot(ctx,16+u*304,80+(speck-.5)*lift*145,.65+lift);
        } else if (lift >= .025) dot(ctx,x,y,(.58+speck*.52+lift*.75)*scale);
      }
      if (line) ctx.stroke(); else ctx.fill();
    }
    if (!labels) return;
    ctx.globalAlpha = .82;
    ctx.font = '12px monospace';
    ctx.fillText(this.label + (this.reducedMotion ? ' / LEVEL' : ' / LEVEL HISTORY'), 12, 168);
    ctx.globalAlpha = 1;
  }
}
