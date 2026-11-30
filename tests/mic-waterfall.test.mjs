import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildRidge} from '../public/js/mic-waterfall.mjs';

const {Meter} = createRequire(import.meta.url)('../public/celestial/audio-reactive.js');
const input = (name, channels) => ({inputName: name, inputLevelsMul: channels});

test('waterfall catches a single loud sample faster than the artwork without changing artwork smoothing', () => {
  const meter = new Meter({source: 'Mic', strength: 1});
  meter.ingest([input('Mic', [[.12, .56]])], 0);
  const {level} = meter.step(.05, 0);
  const burst = meter.waterfallStep(.05, 0);
  assert.ok(level < .2);
  assert.ok(burst.rms > level * 2);
  assert.ok(burst.peak > .8 && burst.transient > .6);
  assert.equal(burst.balance, 0);
  assert.ok(buildRidge(burst, 0).some(point => point > .35));
  for (let i = 1; i <= 16; i++) {
    meter.ingest([input('Mic', [[0, 0]]), input('Other', [[1, 1]])], i * .05);
    meter.waterfallStep(.05, i * .05);
  }
  assert.equal(buildRidge(meter.waterfallStep(.05, .85), 0), null);
  meter.silence();
  assert.deepEqual(meter.waterfallStep(.05, 1), {rms: 0, peak: 0, transient: 0, balance: 0});
});

test('ridge geometry changes with phase, transients and stereo balance', () => {
  const base = {rms: .3, peak: .5, transient: .04, balance: 0};
  const calm = buildRidge(base, 0);
  assert.notDeepEqual(calm, buildRidge(base, .28));
  const snap = buildRidge({...base, transient: .55}, 0);
  assert.ok(snap.some((point, col) => point - calm[col] > .25));
  const weightedCenter = row => row.reduce((sum, value, col) => sum + value * col, 0) /
    row.reduce((sum, value) => sum + value, 0);
  assert.ok(weightedCenter(buildRidge({...base, balance: .8}, 0)) >
    weightedCenter(buildRidge({...base, balance: -.8}, 0)) + 5);
  const meter = new Meter({strength: 1});
  meter.ingest([input('Weak', [[.03, .04], [.01, .02]]), input('Strong', [[.025, .08], [.21, .34]])], 0);
  assert.ok(meter.waterfallStep(.05, 0).balance > .25);
});
