// Collections set the illustration inks; overlay inks can be customized independently.
export const palettes = {
  ivory: ['Original Ivory', '#090c0b', '#d9dac0', '#a0a58e'],
  lunar: ['Lunar Silver', '#090b10', '#e0e4ea', '#929eae'],
  atlas: ['Antique Atlas', '#14100d', '#e5d3ae', '#ac9271'],
  observatory: ['Observatory', '#071010', '#c5dbd0', '#799e93'],
  mars: ['Martian Dust', '#110c0a', '#e1b49b', '#a97861'],
  blueprint: ['Blueprint', '#091322', '#d5e1ee', '#829bb8'],
  paper: ['Paper Edition', '#e8e2d2', '#292b25', '#696b5b']
};
export const themes = {
  meridian: 'Meridian', atlas: 'Atlas', observatory: 'Observatory', eclipse: 'Eclipse',
  folio: 'Folio', plate: 'Plate', transit: 'Transit', ephemeris: 'Ephemeris', 'contact-sheet': 'Contact Sheet'
};
export const options = {
  artwork: {auto:'Scene original', starting:'Solar system', brb:'Black hole', goodbye:'Earth & Moon',
    lunar:'Lunar eclipse', saturn:'Saturn', binary:'Binary stars', deep:'Deep space', eclipse:'Solar eclipse', voyager:'Voyager'},
  print: {classic:'Original stipple', fine:'Fine engraving', coarse:'Coarse stipple', news:'Vintage newspaper', photo:'Photographic grain', technical:'Technical diagram', line:'Minimal linework'},
  quality: {eco:'Eco · 15 fps', balanced:'Balanced · 30 fps', cinema:'Cinematic · 60 fps', static:'Static artwork'},
  intro: {none:'None', eclipse:'Eclipse', dissolve:'Ink dissolve', sweep:'Orbital sweep', exposure:'Exposure', dust:'Stardust', formation:'Formation', home:'Homecoming · settle to still'},
  timer: {corner:'Lower right', caption:'Below caption'},
  wave: {waterfall:'Waterfall', topo:'Topographic', trace:'Seismograph', orbit:'Orbital', dust:'Dust field', interference:'Interference'},
  placement: {stack:'Stacked', horizontal:'Side by side', caption:'Below caption'},
  reaction: {all:'Entire illustration', focus:'Main subject', off:'No artwork reaction'}
};
export const ranges = {density:[.25,1.5], perspective:[0,1], speed:[.1,2], micGain:[0,2], desktopGain:[0,2], grain:[.5,1.8], waveSize:[.5,1.5]};
export function defaultDesign() {
  return {artwork:'auto', print:'classic', quality:'balanced', intro:'none', timer:'corner',
    wave:'waterfall', placement:'stack', reaction:'all', density:1, perspective:1, speed:1,
    micGain:1, desktopGain:1, grain:1, waveSize:1, labels:false, enhanced:true, cities:false, paper:false, blackHoleScientific:false};
}
export const editions = {
  meridian: {palette:'ivory', theme:'meridian', print:'fine', titleSize:68, timer:'caption'},
  atlas: {palette:'atlas', theme:'atlas', print:'news', titleSize:74, timer:'caption'},
  observatory: {palette:'observatory', theme:'observatory', print:'technical', titleSize:64, timer:'corner'}
};
export function applyPalette(config, key) {
  const [, , ink, muted] = palettes[key];
  Object.assign(config.appearance, {palette:key, ink, muted});
}
export function applyEdition(config, key) {
  const e = editions[key];
  applyPalette(config, e.palette);
  for (const [name, scene] of Object.entries(config.scenes)) {
    scene.theme = e.theme;
    Object.assign(scene.layout, {titleSize:e.titleSize, preset:name==='brb' ? 'lower-left' : 'lower-center', offsetX:0, offsetY:0});
    Object.assign(scene.design, {print:e.print, timer:e.timer, enhanced:true, paper:key==='atlas', reaction:'focus'});
  }
}
