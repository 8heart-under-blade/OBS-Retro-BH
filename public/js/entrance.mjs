// A source entrance, never an OBS scene-switch command. One short-lived cover
// covers both the artwork and the sandboxed type, then leaves the DOM.
export function entrance(viewport, mode, paper, ink, progress) {
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 540;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  viewport.append(canvas);
  const pen = canvas.getContext('2d');
  const duration = mode === 'home' ? 12000 : mode === 'formation' ? 4400 : 2400;
  let frame, start;
  function stop() { cancelAnimationFrame(frame); canvas.remove(); }
  function draw(now) {
    start ??= now;
    const t = Math.min(1, (now - start) / duration), f = t*t*(3-2*t);
    pen.clearRect(0, 0, 960, 540);
    pen.fillStyle = paper;
    if (mode === 'dust' || mode === 'dissolve') {
      // Fixed thresholds keep individual flecks from blinking between frames.
      for (let i=0; i<14400; i++) {
        const x = (i%160)*6, y = Math.floor(i/160)*6;
        const threshold = ((Math.imul(i, 2654435761) ^ Math.imul(i*i, 73856093)) >>> 0) / 4294967296;
        const distance = threshold - f;
        if (distance > 0) pen.fillRect(x,y,6,6);
        if (mode === 'dust' && distance > 0 && distance < .08) {
          pen.fillStyle = ink; pen.fillRect(x, y-distance*450, 1, 1); pen.fillStyle = paper;
        }
      }
    } else if (mode === 'eclipse') {
      pen.beginPath(); pen.arc(480+f*1060,270,552,0,2*Math.PI); pen.fill();
    } else if (mode === 'sweep') {
      pen.beginPath(); pen.moveTo(480,270); pen.arc(480,270,560,2*Math.PI*f,2*Math.PI); pen.fill();
    } else {
      pen.globalAlpha = 1-Math.min(1, f*(mode==='home'?16:1));
      pen.fillRect(0,0,960,540); pen.globalAlpha = 1;
    }
    progress(f);
    if (t === 1) stop(); else frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return stop;
}
